import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "horror", "data", "strategy-lab-rc");
const niche = String(process.env.STRATEGY_NICHE || "campuran VS pilihan hidup, analisis kehidupan, dan POV kehidupan sehari-hari").trim();
const requestedEditorialMode = String(process.env.RC_EDITORIAL_MODE || "auto").toLowerCase();
if (!["auto", "comparison", "life_analysis", "life_pov"].includes(requestedEditorialMode)) throw new Error("RC_EDITORIAL_MODE harus auto, comparison, life_analysis, atau life_pov.");
const days = Number(process.env.STRATEGY_DAYS || 30);
const queries = String(process.env.STRATEGY_QUERIES || "kontrak rumah vs KPR,beli mobil vs beli rumah,resign vs bertahan kerja,utang atau menabung,menikah atau mapan dulu,dilema sandwich generation,analisis masalah keluarga,POV kehidupan sehari-hari")
  .split(",").map(x => x.trim()).filter(Boolean).slice(0, 8);

// Mode manual menang. Dalam auto, arah editorial (niche) menjadi sinyal utama.
// Kata kunci dipakai jika niche tidak menyebut format secara spesifik.
const detectEditorialSignals = value => {
  const text = String(value || "").toLowerCase();
  return {
    comparison: /\\b(vs|versus|perbandingan|perbandingkan|dibandingkan|pilih mana|lebih baik)\\b/.test(text),
    analysis: /\\b(analisis|analysis|bedah|membedah|mengapa|kenapa|dampak|risiko|menganalisis)\\b/.test(text),
    pov: /\\b(pov|sudut pandang|bayangkan kamu|ketika kamu|seandainya kamu|cerita kehidupan)\\b/.test(text)
  };
};
const selectDetectedMode = signals => {
  const active = Object.entries(signals).filter(([, enabled]) => enabled).map(([key]) => key);
  return active.length !== 1 ? "auto" : ({ comparison: "comparison", analysis: "life_analysis", pov: "life_pov" })[active[0]];
};
const nicheSignals = detectEditorialSignals(niche);
const querySignals = detectEditorialSignals(queries.join(" "));
const detectedFromNiche = selectDetectedMode(nicheSignals);
const detectedFromQueries = selectDetectedMode(querySignals);
const editorialMode = requestedEditorialMode !== "auto"
  ? requestedEditorialMode
  : detectedFromNiche !== "auto" ? detectedFromNiche : detectedFromQueries;
console.log("[strategy-lab] Mode editorial:", editorialMode, "| diminta:", requestedEditorialMode);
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

  await walk(path.join(ROOT, "horror", "data", "strategy-lab-rc"));
  await walk(path.join(ROOT, "horror", "data", "long-video-rc"));
  return entries.slice(-250);
}

const productionHistory = await collectProductionHistory();
console.log("[strategy-lab] Riwayat tema produksi ditemukan:", productionHistory.length);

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
const prompt = `Anda adalah YouTube strategist untuk channel Indonesia Ruang Cerita Indonesia yang membahas kegalauan dan keputusan kehidupan sehari-hari.
ARAH CHANNEL WAJIB: kehidupan nyata yang dekat dengan penonton Indonesia: rumah dan tempat tinggal, KPR vs ngontrak, beli mobil vs beli rumah, keuangan keluarga, utang dan tabungan, pekerjaan dan karier, resign atau bertahan, pernikahan, hubungan, menjadi orang tua, sandwich generation, biaya hidup, pendidikan, merawat orang tua, dan pilihan sulit saat dewasa. Jangan kembali ke horor, monster, urban legend, pertarungan karakter fiksi, atau misteri supernatural.
MODE EDITORIAL: ${editorialMode}.
- comparison: lima ide berupa perbandingan dua pilihan hidup nyata. Bandingkan dengan kriteria setara dan simpulkan berdasarkan kondisi orang yang berbeda, bukan pemenang mutlak.
- life_analysis: lima ide analisis masalah kehidupan, finansial, keluarga, karier, relasi, dan dampak keputusan. Berikan sudut pandang seimbang, sebab-akibat, risiko, dan pilihan praktis.
- life_pov: lima ide storytelling POV orang kedua yang menempatkan penonton dalam dilema sehari-hari. Penonton menjadi pusat pengalaman; gunakan situasi realistis dan keputusan yang punya konsekuensi.
- auto: buat tepat 5 ide campuran yang mencakup minimal satu comparison, satu life_analysis, dan satu life_pov. Pilih ide dengan daya tarik kuat dan relevansi nyata untuk penonton Indonesia.
Jangan membuat klaim finansial/hukum/medis seolah nasihat profesional. Angka biaya, cicilan, bunga, pajak, gaji, atau simulasi harus punya sumber atau dinyatakan sebagai contoh asumsi yang transparan. Jangan mengarang data, survei, kutipan, atau pengalaman pribadi. Hindari menghakimi pilihan hidup penonton; jelaskan kondisi kapan tiap pilihan masuk akal.

Analisis data video YouTube dan RIWAYAT PRODUKSI CHANNEL yang terlampir. Riwayat produksi adalah sumber utama untuk mencegah pengulangan tema; data video YouTube dipakai untuk membaca tren. Data video berisi video yang ditemukan lewat kata kunci niche dan statistik publik; ini bukan keseluruhan YouTube. ViewsPerDay adalah views dibagi umur video dalam hari, bukan kecepatan real-time. Jangan mengklaim data retention, CTR, traffic source, atau metrik yang tidak tersedia.
Buat laporan Bahasa Indonesia dengan JSON valid. Bandingkan tema, konflik, pesan, premis, dan sudut pandang dengan riwayat produksi; jangan mengulang ide lama dengan judul berbeda. Urutkan tepat 5 ide dari prioritas tertinggi; ide pertama diproduksi otomatis:
{
 "executiveSummary":"...",
 "dataLimitations":["..."],
 "winningPatterns":{"themes":["..."],"titlePatterns":["..."],"thumbnailPatterns":["..."],"emotionalTriggers":["..."],"formatObservations":["..."]},
 "topVideoAnalysis":[{"videoId":"ID dari data","whyItMayWork":"...","titleMechanic":"...","thumbnailHypothesis":"...","caveat":"..."}],
 "ideas":[{"id":"idea-01","editorialType":"comparison atau life_analysis atau life_pov","workingTitle":"...","premise":"...","uniqueAngle":"...","openingHook":"...","storyBeats":["..."],"comparisonCriteria":["..."],"analysisFramework":["..."],"povScenario":"...","sourceBasis":"...","factCheckNotes":["..."],"titleOptions":["...","...","...","...","..."],"thumbnailConcept":"...","thumbnailText":"maksimal 4 kata","emotionalTrigger":"...","whyItFits":"...","sourceVideoIds":["ID dari data"]}],
 "calendar30Days":[{"day":1,"format":"long atau shorts","topic":"...","workingTitle":"...","oneLineDescription":"..."}],
 "nextActions":["..."]
}
ATURAN WAJIB:
- Tepat 5 ide orisinal dan seluruhnya membahas pilihan atau dilema kehidupan nyata.
- Setiap editorialType harus comparison, life_analysis, atau life_pov.
- comparison: bandingkan dua pilihan nyata dengan kriteria sama (biaya awal, biaya bulanan, risiko, fleksibilitas, dampak jangka panjang bila relevan); jangan mengarang angka.
- life_analysis: sertakan tesis, sebab-akibat, beberapa sudut pandang, risiko, dan langkah praktis yang tidak menggurui.
- life_pov: gunakan POV orang kedua, dilema realistis, pilihan, konsekuensi, dan refleksi.
- Mode auto wajib mencakup minimal satu ide dari setiap tipe comparison, life_analysis, dan life_pov.
- Jika mode tertentu dipilih, kelima ide harus sesuai mode tersebut.
- Kalender 30 hari berisi 8-12 konten realistis.
- Judul dan thumbnail saling melengkapi, bukan mengulang kalimat.
- Hindari tema horor, monster, urban legend, supernatural, dan battle karakter.
- Setiap sourceVideoIds wajib berisi videoId valid dari data. Jika bukti lemah, tulis caveat.
- Jangan mengarang metrik, survei, atau klaim viral.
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
for (const idea of report.ideas) {
  if (!["comparison", "life_analysis", "life_pov"].includes(idea.editorialType)) throw new Error("Setiap ide harus memiliki editorialType comparison, life_analysis, atau life_pov.");
  if (editorialMode !== "auto" && idea.editorialType !== editorialMode) throw new Error("Ide tidak sesuai RC_EDITORIAL_MODE.");
}
if (editorialMode === "auto") {
  const types = new Set(report.ideas.map(idea => idea.editorialType));
  for (const requiredType of ["comparison", "life_analysis", "life_pov"]) { if (!types.has(requiredType)) throw new Error("Mode auto wajib menghasilkan tipe " + requiredType + "."); }
}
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
  niche, requestedEditorialMode, editorialMode, days, queries, dateKey,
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
