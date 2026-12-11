import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "horror", "data", "strategy-lab");
const niche = String(process.env.STRATEGY_NICHE || "cerita kehidupan keluarga Indonesia: ibu, ayah, pasangan, dan pejuang pekerjaan").trim();
const days = Number(process.env.STRATEGY_DAYS || 30);
const queries = String(process.env.STRATEGY_QUERIES || "perjuangan ibu rumah tangga,perjuangan ayah mencari nafkah,masalah rumah tangga Indonesia,pejuang kerja gaji pas-pasan,sandwich generation Indonesia,utang dan kebutuhan keluarga,parenting keluarga Indonesia,kisah inspiratif kehidupan nyata")
  .split(",").map(x => x.trim()).filter(Boolean).slice(0, 8);
const apiKey = process.env.YOUTUBE_API_KEY;
const geminiKey = process.env.GEMINI_API_KEY;
const models = String(process.env.GEMINI_MODELS || "gemini-3.8-flash,gemini-3.5-flash").split(",").map(x => x.trim()).filter(Boolean);

if (!apiKey) throw new Error("GitHub Secret YOUTUBE_API_KEY belum diatur.");
if (!geminiKey) throw new Error("GitHub Secret GEMINI_API_KEY belum diatur.");
if (![14, 30, 60].includes(days)) throw new Error("STRATEGY_DAYS hanya boleh 14, 30, atau 60.");
if (!niche || !queries.length) throw new Error("Niche dan minimal satu query wajib diisi.");

const now = new Date();
const publishedAfter = new Date(now.getTime() - days * 86400000).toISOString();
const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(now).replaceAll("-", "");
const outputDir = path.join(OUT_DIR, dateKey);
const videoMap = new Map();


async function readJson(file) {
  try { return JSON.parse(await fs.readFile(file, "utf8")); }
  catch { return null; }
}

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

async function collectProductionHistory() {
  const entries = [];
  const seen = new Set();
  const add = (entry) => {
    const title = cleanText(entry.title || entry.topic || entry.workingTitle);
    const premise = cleanText(entry.premise || entry.summary || entry.description);
    const angle = cleanText(entry.uniqueAngle || entry.angle);
    if (!title && !premise && !angle) return;
    const key = [title, premise, angle].join("|").toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({
      title: title || "(tanpa judul)",
      premise,
      uniqueAngle: angle,
      genre: cleanText(entry.genre || entry.category),
      source: entry.source || "production-history"
    });
  };

  const walk = async (dir, depth = 0) => {
    if (depth > 4) return;
    let items = [];
    try { items = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const item of items) {
      const file = path.join(dir, item.name);
      if (item.isDirectory()) {
        await walk(file, depth + 1);
        continue;
      }
      if (item.name === "selected-for-production.json") {
        const data = await readJson(file);
        if (data) add({
          title: data.topic || data.idea?.workingTitle || data.idea?.titleOptions?.[0],
          premise: data.idea?.premise,
          uniqueAngle: data.idea?.uniqueAngle,
          genre: data.genre,
          source: "strategy-lab"
        });
      } else if (item.name === "story.json") {
        const data = await readJson(file);
        if (data) add({
          title: data.title,
          premise: data.description || data.narration?.slice(0, 700),
          uniqueAngle: data.finalReveal || data.endingHook,
          genre: data.genre || data.category,
          source: "long-video-story"
        });
      } else if (item.name === "youtube-metadata.json") {
        const data = await readJson(file);
        if (data) add({
          title: data.title || data.videoTitle,
          premise: data.description,
          source: "long-video-metadata"
        });
      }
    }
  };

  await walk(path.join(ROOT, "horror", "data", "strategy-lab"));
  await walk(path.join(ROOT, "horror", "data", "long-video"));
  return entries.slice(-250);
}

const productionHistory = await collectProductionHistory();
console.log("[strategy-lab] Riwayat tema produksi ditemukan:", productionHistory.length);

async function loadLatestPerformance() {
  const dir = path.join(ROOT, "horror", "data", "long-video", "performance");
  let entries = [];
  try { entries = (await fs.readdir(dir, { withFileTypes: true })).filter(x => x.isDirectory()).map(x => x.name).sort().reverse(); } catch {}
  for (const key of entries) {
    const report = await readJson(path.join(dir, key, "channel-performance.json"));
    if (report) return report;
  }
  return null;
}
const channelPerformance = await loadLatestPerformance();
console.log("[strategy-lab] Data performa channel sebelumnya:", channelPerformance ? channelPerformance.period?.endDate : "belum tersedia");

async function youtubeRequest(resource, params) {
  const url = new URL("https://www.googleapis.com/youtube/v3/" + resource);
  for (const [key, value] of Object.entries({ ...params, key: apiKey })) url.searchParams.set(key, String(value));
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("YouTube API " + resource + " HTTP " + response.status + ": " + (body.error?.message || "unknown"));
  return body;
}

console.log("[strategy-lab] Mengumpulkan video niche:", niche, "| periode:", days, "hari");
for (const query of queries) {
  const result = await youtubeRequest("search", {
    part: "snippet", type: "video", order: "viewCount", maxResults: 50,
    q: query, regionCode: "ID", relevanceLanguage: "id", publishedAfter
  });
  for (const item of result.items || []) {
    const id = item.id?.videoId;
    if (id) videoMap.set(id, { videoId: id, title: item.snippet?.title || "", channelTitle: item.snippet?.channelTitle || "", publishedAt: item.snippet?.publishedAt || "", query });
  }
}
if (!videoMap.size) throw new Error("Tidak ditemukan video untuk query/periode tersebut.");

const ids = [...videoMap.keys()];
const videos = [];
for (let i = 0; i < ids.length; i += 50) {
  const result = await youtubeRequest("videos", { part: "snippet,statistics,contentDetails", id: ids.slice(i, i + 50).join(",") });
  for (const item of result.items || []) {
    const base = videoMap.get(item.id) || {};
    const published = new Date(item.snippet?.publishedAt || base.publishedAt || now);
    const ageDays = Math.max(1, (now.getTime() - published.getTime()) / 86400000);
    const stats = item.statistics || {};
    const views = Number(stats.viewCount || 0);
    const likes = Number(stats.likeCount || 0);
    const comments = Number(stats.commentCount || 0);
    videos.push({
      videoId: item.id, title: item.snippet?.title || base.title,
      channelTitle: item.snippet?.channelTitle || base.channelTitle,
      publishedAt: item.snippet?.publishedAt || base.publishedAt,
      duration: item.contentDetails?.duration || null,
      views, likes, comments,
      viewsPerDay: Math.round(views / ageDays),
      engagementRate: views ? Number(((likes + comments) / views * 100).toFixed(2)) : 0,
      url: "https://www.youtube.com/watch?v=" + item.id,
      matchedQuery: base.query || null
    });
  }
}
videos.sort((a, b) => b.viewsPerDay - a.viewsPerDay || b.views - a.views);
const topVideos = videos.slice(0, 40);
if (!topVideos.length) throw new Error("YouTube API tidak mengembalikan statistik video.");

function parseJson(raw) {
  const clean = String(raw || "").replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(clean); } catch {
    const start = clean.indexOf("{"), end = clean.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("Gemini tidak mengembalikan JSON valid.");
    return JSON.parse(clean.slice(start, end + 1));
  }
}
const sourceData = { niche, region: "Indonesia", windowDays: days, collectedAt: now.toISOString(), videos: topVideos };
const audienceLearning = channelPerformance ? {
  period: channelPerformance.period,
  metrics: channelPerformance.metrics,
  topVideos: channelPerformance.topVideos,
  bottomVideos: channelPerformance.bottomVideos,
  dataLimitations: channelPerformance.dataLimitations
} : null;
const prompt = `Anda adalah YouTube strategist untuk channel faceless Indonesia berniche "${niche}".
Analisis data video YouTube, DATA PERFORMA CHANNEL SENDIRI (jika tersedia), dan RIWAYAT PRODUKSI CHANNEL yang terlampir.
Prioritas sumber: (1) performa channel sendiri untuk memahami penonton yang benar-benar datang, (2) tren publik YouTube Indonesia sebagai sinyal permintaan eksternal, (3) riwayat produksi untuk menghindari pengulangan.
Jika data performa channel kosong atau sedikit, nyatakan bahwa profil audiens masih hipotesis. Jangan menyimpulkan demografi, minat personal, atau kepuasan penonton yang tidak tersedia dalam data.
Gunakan views, watch time, averageViewDuration, averageViewPercentage, subscribers gained/lost, impressions, dan CTR hanya jika tersedia. Jangan membandingkan video dengan umur/periode paparan berbeda tanpa caveat. Jangan menyamakan korelasi dengan sebab-akibat.
Identitas channel: Cerita tentang kehidupan, perjuangan, keluarga, cinta, dan pengorbanan. Karena terkadang, kisah yang paling menyentuh adalah kisah yang sebenarnya sedang kita jalani. Ini channel storytelling kehidupan, bukan ceramah atau daftar nasihat. Penonton harus mengalami cerita dan merasakan emosi melalui karakter, dialog, pilihan, konflik, dan konsekuensi; pelajaran harus muncul alami dari kisah, bukan ditempelkan sebagai khotbah penutup. Rancang emosi yang bervariasi dan autentik—humor/kehangatan, kesal atau marah, sedih, haru—sesuai kebutuhan cerita, tanpa memaksakan tragedi atau manipulasi. Target audiens utama adalah ibu-ibu, bapak-bapak, pasangan suami istri, orang tua, pekerja, pencari nafkah, karyawan, pedagang, pekerja informal, dan pencari kerja di Indonesia. Jangan mengasumsikan demografi yang tidak tersedia. Pilar editorial: (1) perjuangan mencari nafkah dan dunia kerja, (2) kehidupan ibu, ayah, dan pengasuhan anak, (3) rumah tangga, pasangan, dan keluarga besar, (4) tekanan ekonomi dan keputusan hidup, (5) ketahanan diri, hubungan antargenerasi, dan hikmah kehidupan dengan nilai Islami yang alami bila relevan. Buat ide yang spesifik, empatik, realistis, tidak menghakimi, dan tidak selalu berakhir tragis.
Buat profil audiens berbasis bukti: kebutuhan/masalah yang tampak dari tema video yang berhasil, sinyal yang belum diketahui, dan hipotesis yang perlu diuji. Pastikan ide relevan bagi ibu, ayah, pasangan, dan pejuang pekerjaan; variasikan protagonis dan jangan hanya membuat cerita dari sudut pandang ibu atau ayah. Buat rekomendasi eksperimen konten berikutnya. Riwayat produksi adalah sumber utama untuk mencegah pengulangan tema; data video YouTube dipakai untuk membaca tren. Data video berisi video yang ditemukan lewat kata kunci niche dan statistik publik; ini bukan keseluruhan YouTube. ViewsPerDay adalah views dibagi umur video dalam hari, bukan kecepatan real-time. Jangan mengklaim data retention, CTR, traffic source, atau apakah video benar-benar faceless karena metrik itu tidak tersedia.
Buat laporan dalam Bahasa Indonesia dengan JSON valid dan struktur. Sebelum menulis ide, bandingkan tema, konflik, pesan utama, premis, dan sudut pandang dengan setiap entri RIWAYAT PRODUKSI. Jangan mengulang ide yang sudah pernah diproduksi meskipun judul, tokoh, atau latarnya berbeda. Jika ada kemiripan substansial, buang dan ganti dengan konsep yang benar-benar berbeda. Riwayat produksi bukan inspirasi untuk didaur ulang. Urutkan tepat 5 ide dari prioritas produksi tertinggi ke terendah; ide pertama adalah pilihan otomatis untuk diproduksi tanpa approval manual:
{
 "executiveSummary":"...",
 "audienceProfile":{"evidenceBasedSignals":["..."],"audienceHypotheses":["..."],"unknowns":["..."],"corePromise":"..."},
 "pillarPerformance":[{"pillar":"perjuangan kerja dan mencari nafkah|kehidupan ibu ayah dan pengasuhan|rumah tangga dan hubungan keluarga|tekanan ekonomi dan keputusan hidup|ketahanan diri dan hikmah kehidupan","evidence":"...","confidence":"high|medium|low","nextExperiment":"..."}],
 "retentionAndPackagingActions":{"hook":["..."],"story":["..."],"titleThumbnail":["..."],"nextVideoBridge":"..."},
 "dataLimitations":["..."],
 "winningPatterns":{"themes":["..."],"titlePatterns":["..."],"thumbnailPatterns":["..."],"emotionalTriggers":["..."],"formatObservations":["..."]},
 "topVideoAnalysis":[{"videoId":"ID dari data","whyItMayWork":"...","titleMechanic":"...","thumbnailHypothesis":"...","caveat":"..."}],
 "ideas":[{"id":"idea-01","workingTitle":"...","premise":"...","uniqueAngle":"...","openingHook":"...","storyBeats":["..."],"titleOptions":["...","...","...","...","..."],"thumbnailConcept":"...","thumbnailText":"maksimal 4 kata","emotionalTrigger":"...","whyItFits":"...","sourceVideoIds":["ID dari data"]}],
 "calendar30Days":[{"day":1,"format":"long atau shorts","topic":"...","workingTitle":"...","oneLineDescription":"..."}],
 "nextActions":["..."]
}
Aturan:
- Tepat 5 ide orisinal, tidak menyalin judul/plot video sumber.
- Kalender 30 hari realistis dengan 2-3 konten per minggu (8-12 entri), hari diisi 1-30.
- Judul-thumbnail harus saling melengkapi, bukan mengulang kalimat yang sama.
- Ide harus cocok untuk channel faceless; jangan menyatakan kompetitor faceless jika tidak ada bukti.
- Setiap sourceVideoIds wajib berisi videoId valid dari data. Jika bukti lemah, tulis caveat.
- Jangan mengarang metrik. Jangan menjanjikan viral atau CTR tertentu.
- Cerita harus terasa seperti drama kehidupan yang menghibur dan menyentuh, bukan ceramah; emosi muncul dari peristiwa, dialog, karakter, dan konsekuensi.
- Setiap ide menyebutkan perjalanan emosi penonton dan pelajaran yang muncul alami dari cerita, bukan nasihat generik.
- Untuk video yang berpotensi kisah nyata, tandai kebutuhan verifikasi fakta.
RIWAYAT PRODUKSI TERDAHULU (WAJIB DIPERIKSA, jangan diulang):
${JSON.stringify(productionHistory)}
DATA RISET YOUTUBE:
${JSON.stringify(sourceData)}`;

let report;
let lastError;
for (const model of models) {
  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(geminiKey), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.35, responseMimeType: "application/json" }
      }),
      signal: AbortSignal.timeout(120000)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(model + " HTTP " + response.status + ": " + (payload.error?.message || "unknown"));
    const raw = (payload.candidates?.[0]?.content?.parts || []).map(x => x.text || "").join("\n");
    report = parseJson(raw);
    break;
  } catch (error) {
    lastError = error;
    console.warn("[strategy-lab] Model gagal:", model, error.message);
  }
}
if (!report) throw lastError || new Error("Semua model Gemini gagal.");
if (!Array.isArray(report.ideas) || report.ideas.length !== 5) throw new Error("Laporan harus memiliki tepat 5 ide.");
if (!Array.isArray(report.calendar30Days) || report.calendar30Days.length < 8 || report.calendar30Days.length > 12) throw new Error("Kalender harus berisi 8-12 konten dalam 30 hari.");

const validIds = new Set(topVideos.map(x => x.videoId));
for (const idea of report.ideas) {
  idea.sourceVideoIds = [...new Set((idea.sourceVideoIds || []).filter(id => validIds.has(id)))];
  if (!idea.sourceVideoIds.length) throw new Error("Ide " + idea.id + " tidak memiliki bukti video valid.");
  idea.titleOptions = (idea.titleOptions || []).slice(0, 5);
}
const result = {
  schemaVersion: 1,
  productionHistoryChecked: true,
  productionHistoryCount: productionHistory.length,
  productionHistory,
  status: "research_completed",
  approvalRequired: false,
  niche, days, queries, dateKey,
  generatedAt: now.toISOString(),
  source: { platform: "YouTube Data API v3", region: "ID", publishedAfter, collectedVideos: videos.length, analyzedTopVideos: topVideos.length },
  sourceVideos: topVideos,
  strategy: report
};
await fs.mkdir(outputDir, { recursive: true });
const outputFile = path.join(outputDir, "research-report.json");
await fs.writeFile(outputFile, JSON.stringify(result, null, 2) + "\n");
console.log("[strategy-lab] Laporan tersimpan:", outputFile);
console.log("[strategy-lab] Riset selesai. Ide prioritas pertama akan otomatis diproduksi oleh workflow autopilot.");
