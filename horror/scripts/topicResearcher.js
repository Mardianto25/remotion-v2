import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const DATA = path.join(ROOT, "data");
const CANDIDATE_DIR = path.join(DATA, "topic-research", "candidates");
const CONFIG_PATH = path.join(ROOT, "config", "ai-topic-researcher.json");
const config = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8"));
const now = new Date();
const dateKey = new Intl.DateTimeFormat("en-CA", {
  timeZone: config.timezone || "Asia/Jakarta",
  year: "numeric", month: "2-digit", day: "2-digit"
}).format(now).replaceAll("-", "");
const candidateFile = path.join(CANDIDATE_DIR, dateKey + ".json");

function decodeXml(value = "") {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").trim();
}
function parseGoogleTrends(xml) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((match, index) => {
    const block = match[1];
    const field = tag => decodeXml(block.match(new RegExp("<" + tag + "[^>]*>([\\s\\S]*?)<\/" + tag + ">", "i"))?.[1] || "");
    const link = field("link");
    return {
      id: "GT-" + String(index + 1).padStart(2, "0"),
      title: field("title"),
      traffic: field("ht:approx_traffic"),
      link,
      publishedAt: field("pubDate"),
      source: "Google Trends Indonesia"
    };
  }).filter(item => item.title);
  return items;
}
function normalize(value) {
  return String(value || "").toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}
function similarity(a, b) {
  const left = new Set(normalize(a).split(" ").filter(Boolean));
  const right = new Set(normalize(b).split(" ").filter(Boolean));
  if (!left.size || !right.size) return 0;
  const intersection = [...left].filter(word => right.has(word)).length;
  return intersection / (left.size + right.size - intersection);
}
async function getYoutubeSignals() {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    console.warn("[topic] YOUTUBE_API_KEY tidak tersedia; riset dilanjutkan dengan Google Trends saja.");
    return [];
  }
  const publishedAfter = new Date(Date.now() - Number(config.youtubeSearchWindowDays || 30) * 86400000).toISOString();
  const params = new URLSearchParams({
    part: "snippet", type: "video", order: "viewCount", maxResults: "25",
    q: "misteri|horor|kisah nyata|legenda indonesia|tempat angker",
    regionCode: config.regionCode || "ID", relevanceLanguage: config.language || "id",
    publishedAfter, key: apiKey
  });
  const response = await fetch("https://www.googleapis.com/youtube/v3/search?" + params, {
    signal: AbortSignal.timeout(20000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("YouTube Data API gagal HTTP " + response.status + ": " + (body.error?.message || "unknown error"));
  return (body.items || []).map((item, index) => ({
    id: "YT-" + String(index + 1).padStart(2, "0"),
    title: item.snippet?.title || "",
    channelTitle: item.snippet?.channelTitle || "",
    publishedAt: item.snippet?.publishedAt || "",
    videoUrl: item.id?.videoId ? "https://www.youtube.com/watch?v=" + item.id.videoId : "",
    source: "YouTube Data API search.list"
  })).filter(item => item.title);
}
async function getTrends() {
  const response = await fetch("https://trends.google.com/trending/rss?geo=ID", {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; RC-TopicResearcher/1.0)" },
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error("Google Trends RSS gagal HTTP " + response.status);
  const items = parseGoogleTrends(await response.text());
  if (items.length < Number(config.minimumTrendSources || 3)) {
    throw new Error("Sumber Google Trends tidak cukup: ditemukan " + items.length + " item.");
  }
  return items.slice(0, 30);
}
function extractGeminiText(payload) {
  return (payload?.candidates?.[0]?.content?.parts || []).map(part => part.text || "").join("\n").trim();
}
function parseJson(raw) {
  const cleaned = String(raw || "").replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(cleaned); } catch {
    const start = cleaned.indexOf("{"), end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("AI tidak mengembalikan JSON kandidat yang valid.");
    return JSON.parse(cleaned.slice(start, end + 1));
  }
}
async function generateCandidates(trends, youtube, previousTitles) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY wajib tersedia untuk menyusun 5 kandidat dari sinyal tren.");
  const sourceContext = JSON.stringify({ trends, youtube, previousTitles }, null, 2);
  const prompt = [
    "Anda adalah editor riset tren YouTube untuk channel Indonesia Ruang Cerita Indonesia (RC), niche horror, misteri, kisah nyata terverifikasi, legenda dan sejarah lokal.",
    "Buat tepat 5 ide serial Shorts baru yang berpotensi menarik berdasarkan sinyal sumber di bawah. Ini adalah rekomendasi editorial, bukan jaminan viral.",
    "Prioritaskan tren Indonesia yang relevan. Bila tren umum tidak relevan dengan niche, gunakan video YouTube yang sedang banyak ditonton sebagai sinyal minat, lalu buat angle orisinal yang masih terkait. Jangan mengarang kasus nyata atau menyebut rumor sebagai fakta.",
    "Setiap kandidat harus punya judul serial Indonesia, genre (horror atau mystery atau history), konsep season yang siap diberikan ke generator Season Plan, alasan relevansi tren, trendScore integer 0-100, trendEvidenceIds dan youtubeEvidenceIds yang hanya boleh memakai ID yang benar-benar ada di data sumber. Minimal satu evidence ID yang valid per kandidat.",
    "Jangan gunakan ulang atau sekadar parafrase judul/konsep yang ada pada previousTitles. Hindari topik duplikat di dalam batch. Jangan menyalin judul video kompetitor.",
    "Trend score adalah estimasi editorial dari kekuatan dan relevansi sinyal, bukan metrik views atau probabilitas viral. Jangan mengklaim angka views/traffic jika tidak tersedia.",
    "Keluarkan JSON saja dengan bentuk {\"candidates\":[{\"title\":\"...\",\"genre\":\"mystery\",\"concept\":\"...\",\"rationale\":\"...\",\"trendScore\":80,\"trendEvidenceIds\":[\"GT-01\"],\"youtubeEvidenceIds\":[\"YT-01\"],\"factualityNotes\":\"...\"}]}",
    "Sumber riset (jangan gunakan informasi di luar data ini untuk mengklaim tren):",
    sourceContext
  ].join("\n\n");
  const models = (process.env.GEMINI_MODELS || "gemini-3.8-flash,gemini-3.5-flash").split(",").map(x => x.trim()).filter(Boolean);
  let lastError;
  for (const model of models) {
    try {
      const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(apiKey), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.4, responseMimeType: "application/json" }
        }),
        signal: AbortSignal.timeout(90000)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error("Gemini " + model + " HTTP " + response.status + ": " + (payload.error?.message || "unknown error"));
      const parsed = parseJson(extractGeminiText(payload));
      if (!Array.isArray(parsed.candidates) || parsed.candidates.length !== 5) throw new Error("AI harus menghasilkan tepat 5 kandidat.");
      return parsed.candidates;
    } catch (error) {
      lastError = error;
      console.warn("[topic] Model " + model + " gagal: " + error.message);
    }
  }
  throw lastError || new Error("Semua model Gemini gagal.");
}
async function loadPreviousTitles() {
  const titles = [];
  const seasonsDir = path.join(DATA, "seasons");
  for (const entry of await fs.readdir(seasonsDir, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory()) continue;
    try {
      const bible = JSON.parse(await fs.readFile(path.join(seasonsDir, entry.name, "series-bible.json"), "utf8"));
      if (bible.seriesTitle) titles.push(bible.seriesTitle);
      if (bible.logline) titles.push(bible.logline);
    } catch {}
  }
  for (const entry of await fs.readdir(CANDIDATE_DIR, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    try {
      const batch = JSON.parse(await fs.readFile(path.join(CANDIDATE_DIR, entry.name), "utf8"));
      for (const candidate of batch.candidates || []) titles.push(candidate.title, candidate.concept);
    } catch {}
  }
  return [...new Set(titles.filter(Boolean))];
}

if (await fs.stat(candidateFile).then(() => true).catch(() => false)) {
  const existingBatch = JSON.parse(await fs.readFile(candidateFile, "utf8"));
  if (existingBatch.status === "pending_approval") {
    throw new Error("Batch " + dateKey + " masih menunggu approval. Tidak akan ditimpa oleh riset ulang.");
  }
}

console.log("[topic] Riset RC harian untuk " + dateKey + "...");
const [trends, youtube, previousTitles] = await Promise.all([
  getTrends(),
  getYoutubeSignals(),
  loadPreviousTitles()
]);
console.log("[topic] Sinyal: " + trends.length + " Google Trends; " + youtube.length + " video YouTube; " + previousTitles.length + " judul/konsep historis.");
const generated = await generateCandidates(trends, youtube, previousTitles);
const trendIds = new Set(trends.map(item => item.id));
const youtubeIds = new Set(youtube.map(item => item.id));
const accepted = [];
for (const item of generated) {
  const trendEvidenceIds = [...new Set((item.trendEvidenceIds || []).filter(id => trendIds.has(id)))];
  const youtubeEvidenceIds = [...new Set((item.youtubeEvidenceIds || []).filter(id => youtubeIds.has(id)))];
  if (!trendEvidenceIds.length && !youtubeEvidenceIds.length) throw new Error("Kandidat " + item.title + " tidak memiliki bukti sumber yang valid.");
  const title = String(item.title || "").trim();
  const concept = String(item.concept || "").trim();
  if (!title || !concept) throw new Error("Kandidat kehilangan title atau concept.");
  if (previousTitles.some(old => similarity(title, old) >= 0.55 || similarity(concept, old) >= 0.62)) {
    console.warn("[topic] Kandidat mirip konten lama ditolak: " + title);
    continue;
  }
  if (accepted.some(old => similarity(title, old.title) >= 0.45 || similarity(concept, old.concept) >= 0.55)) {
    console.warn("[topic] Kandidat duplikat dalam batch ditolak: " + title);
    continue;
  }
  accepted.push({
    candidateId: "RC-" + dateKey + "-" + String(accepted.length + 1).padStart(2, "0"),
    title,
    genre: ["horror", "mystery", "history"].includes(String(item.genre).toLowerCase()) ? String(item.genre).toLowerCase() : "mystery",
    concept,
    rationale: String(item.rationale || ""),
    trendScore: Math.max(0, Math.min(100, Math.round(Number(item.trendScore) || 0))),
    trendEvidenceIds,
    youtubeEvidenceIds,
    factualityNotes: String(item.factualityNotes || "Verifikasi fakta wajib dilakukan saat penulisan season."),
    status: "pending_approval"
  });
}
if (accepted.length !== 5) throw new Error("Setelah validasi duplikasi hanya tersisa " + accepted.length + " kandidat. Batch tidak dipublikasikan; jalankan riset ulang setelah memperbaiki kandidat.");
const output = {
  schemaVersion: 1,
  channel: "RC",
  researchDate: dateKey,
  researchedAt: now.toISOString(),
  timezone: config.timezone || "Asia/Jakarta",
  approvalRequired: true,
  status: "pending_approval",
  sources: { googleTrends: trends, youtube },
  candidates: accepted
};
await fs.mkdir(CANDIDATE_DIR, { recursive: true });
await fs.writeFile(candidateFile, JSON.stringify(output, null, 2) + "\n", "utf8");
console.log("[topic] 5 kandidat tersimpan: " + path.relative(ROOT, candidateFile));
for (const item of accepted) console.log(item.candidateId + " | " + item.trendScore + " | " + item.title);
