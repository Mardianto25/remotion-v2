import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { resolveChannel } from "./channel-config.js";

const root = process.cwd();
const horrorRoot = path.join(root, "horror");
const profile = resolveChannel(process.env.TARGET_CHANNEL || "3N");
const dataDir = path.join(root, "data", "viral-shorts", profile.key);
const horrorData = path.join(horrorRoot, "data");
const reportPath = path.join(dataDir, "viral-discovery-report.json");
const queuePath = path.join(dataDir, "production-queue.json");
const historyPath = path.join(dataDir, "viral-history.json");
const outputDir = path.join(horrorData, "viral-shorts", profile.key);
const artifactDir = path.join(horrorData, "viral-shorts-artifact");
const MAX_DAILY = Math.max(1, Math.min(2, Number(process.env.VIRAL_DAILY_PRODUCTION_LIMIT || 2)));

const readJson = async (file, fallback) => {
  try { return JSON.parse(await fs.readFile(file, "utf8")); }
  catch (error) { if (error.code === "ENOENT") return fallback; throw error; }
};
const writeJson = async (file, value) => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value, null, 2) + "\n");
};
function runCommand(command, args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: horrorRoot,
      stdio: ["ignore", "inherit", "pipe"],
      env: { ...process.env, ...env }
    });
    let stderr = "";
    child.stderr.on("data", chunk => {
      const value = chunk.toString();
      stderr += value;
      process.stderr.write(chunk);
    });
    child.on("error", reject);
    child.on("close", code => code === 0
      ? resolve()
      : reject(new Error(command + " gagal (exit " + code + ")" + (stderr.trim() ? ": " + stderr.trim().slice(-3000) : ""))));
  });
}
const runNode = (args, env = {}) => runCommand(process.execPath, args, env);
function safeId(value) {
  return String(value || "candidate").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "candidate";
}
function nextPublishSlots(schedule, count) {
  const slots = Array.isArray(schedule?.slots) && schedule.slots.length
    ? schedule.slots
    : ["12:00", "19:00"];
  const offset = 7 * 60 * 60 * 1000;
  const now = Date.now();
  const localNow = new Date(now + offset);
  const results = [];
  for (let day = 0; day < 15 && results.length < count; day++) {
    const dayBase = Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate() + day);
    for (const slot of slots) {
      const match = /^(\d{1,2}):(\d{2})$/.exec(String(slot));
      if (!match) throw new Error("Slot publikasi tidak valid: " + slot);
      const hour = Number(match[1]), minute = Number(match[2]);
      if (hour > 23 || minute > 59) throw new Error("Slot publikasi di luar rentang: " + slot);
      const publishAt = new Date(dayBase + hour * 3600000 + minute * 60000 - offset);
      if (publishAt.getTime() >= now + 30 * 60 * 1000 && !results.some(x => x.getTime() === publishAt.getTime())) {
        results.push(publishAt);
        if (results.length >= count) break;
      }
    }
  }
  if (results.length < count) throw new Error("Tidak ditemukan slot publikasi yang cukup.");
  return results.sort((a, b) => a - b).slice(0, count);
}
async function collectPreviousTopics(currentIds = new Set()) {
  const topics = new Set();
  const add = value => {
    const text = String(value || "").trim();
    if (text.length > 5) topics.add(text.slice(0, 180));
  };
  const viralHistory = await readJson(historyPath, []);
  for (const item of viralHistory) if (!currentIds.has(item.id)) add(item.topic || item.title);
  for (const id of await fs.readdir(outputDir).catch(() => [])) {
    const story = await readJson(path.join(outputDir, id, "story.json"), null);
    if (story) add(story.title);
  }
  return [...topics].slice(-80);
}
async function archiveProduction(id, candidate, publishAt) {
  const archive = path.join(outputDir, id);
  await fs.mkdir(archive, { recursive: true });
  for (const [source, target] of [
    [path.join(horrorData, "story.json"), "story.json"],
    [path.join(horrorData, "youtube-metadata.json"), "youtube-metadata.json"],
    [path.join(horrorRoot, "out", "indonesian-horror.mp4"), "indonesian-horror.mp4"],
    [path.join(horrorRoot, "out", "shorts-cover.jpg"), "shorts-cover.jpg"],
  ]) {
    try { await fs.copyFile(source, path.join(archive, target)); } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  await writeJson(path.join(archive, "source-candidate.json"), {
    id: candidate.id, title: candidate.title, sourceUrl: candidate.sourceUrl,
    viralScore: candidate.viralScore, views: candidate.views,
    selectedAt: candidate.selectedAt, publishAt: publishAt.toISOString()
  });
}
// O artifact de cada execução contém somente os vídeos produzidos nesta execução.
await fs.rm(artifactDir, { recursive: true, force: true });
await fs.mkdir(artifactDir, { recursive: true });

const report = await readJson(reportPath, null);
if (!report) throw new Error("viral-discovery-report.json belum tersedia. Jalankan discovery terlebih dahulu.");
const selected = Array.isArray(report.selected) ? report.selected : [];
const queue = await readJson(queuePath, []);
const history = await readJson(historyPath, []);
const candidates = selected
  .filter(item => item.productionStatus === "queued" && item.viralScore >= 50)
  .slice(0, MAX_DAILY);
if (!candidates.length) {
  await writeJson(path.join(dataDir, "viral-shorts-production-report.json"), {
    generatedAt: new Date().toISOString(), status: "no_eligible_candidates",
    message: "Tidak ada kandidat baru yang lolos skor minimum dan belum diproses.",
    producedCount: 0, requestedCount: MAX_DAILY, videos: []
  });
  console.log("[viral-shorts] Tidak ada kandidat baru yang memenuhi quality gate. Tidak ada video yang diunggah.");
  process.exit(0);
}
const schedule = await readJson(path.join(horrorData, "shorts-publish-schedule-" + profile.key + ".json"), { slots: ["12:00", "19:00"], source: "fallback" });
const publishSlots = nextPublishSlots(schedule, candidates.length);
const currentIds = new Set(candidates.map(item => item.id));
const previousTopics = await collectPreviousTopics(currentIds);
const videos = [];
const commonEnv = {
  TARGET_CHANNEL: profile.key,
  YOUTUBE_CHANNEL_NAME: profile.channelName,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL || "gemini-3.8-flash",
  GEMINI_FALLBACK_MODELS: process.env.GEMINI_FALLBACK_MODELS || "gemini-3.5-flash,gemini-2.5-flash",
  STORY_GENRE: profile.genre,
  HORROR_VISUAL_STYLE: profile.visualStyle,
  HORROR_STRICT_VISUAL_STYLE: profile.strictVisualStyle,
  EPISODE_UPLOAD_MODE: "new_video",
  YOUTUBE_PUBLICATION_MODE: "manual"
};
for (let index = 0; index < candidates.length; index++) {
  const candidate = candidates[index];
  const publishAt = publishSlots[index];
  const id = "viral-" + safeId(candidate.id || candidate.sourceVideoId || String(index + 1)) + "-" + Date.now().toString(36);
  const topic = [
    "Buat konten original untuk channel " + profile.channelName + " dengan fokus editorial: " + profile.editorialBrief,
    "Inspirasi tren (jangan menyalin judul, naskah, struktur, atau ekspresi video sumber): " + candidate.title,
    "Kembangkan menjadi sudut pandang, konflik, contoh kehidupan, dan penutup yang benar-benar baru sesuai genre channel.",
    "Jangan mengulang tema, konflik, pesan, premis, atau sudut pandang dari konten terdahulu channel ini berikut: " + previousTopics.join(" | "),
    profile.key === "3N" ? "Fokus akurasi nilai Islam; jangan mengarang ayat, hadis, kutipan ulama, atau klaim agama. Jika tidak yakin, gunakan renungan umum tanpa atribusi." : "Untuk cerita misteri, bedakan fakta, legenda, kesaksian, dan dramatisasi. Jangan mengklaim cerita fiksi sebagai kejadian nyata."
  ].join("\n");
  const statePath = path.join("data", "viral-shorts", profile.key, id, "upload-state.json");
  console.log("\n[viral-shorts] Produksi " + (index + 1) + "/" + candidates.length + ": " + candidate.title);
  try {
    const tempDir = path.join(horrorRoot, ".tmp");
    const sourceAudioPath = path.join(tempDir, id + ".mp3");
    const cookiesPath = path.join(tempDir, id + "-youtube-cookies.txt");
    await fs.mkdir(tempDir, { recursive: true });

    const downloadArgs = [
      "--js-runtimes", "node", "-f", "bestaudio/best",
      "-x", "--audio-format", "mp3", "--no-playlist", "--no-warnings"
    ];
    const youtubeCookies = String(process.env.YOUTUBE_COOKIES || "").trim();
    if (youtubeCookies) {
      await fs.writeFile(cookiesPath, youtubeCookies + "\n", { mode: 0o600 });
      downloadArgs.push("--cookies", cookiesPath);
      console.log("[viral-shorts] Menggunakan cookies YouTube dari GitHub Secret (isi cookies tidak ditampilkan).");
    } else {
      console.warn("[viral-shorts] YOUTUBE_COOKIES belum diatur. Mencoba akses publik tanpa login.");
    }

    let sourceAudioReady = false;
    try {
      console.log("[viral-shorts] Mengunduh audio sumber (opsional): " + candidate.sourceUrl);
      await runCommand("yt-dlp", [...downloadArgs, "-f", "bestaudio[ext=m4a]/bestaudio/best", "-o", sourceAudioPath, candidate.sourceUrl]);
      const sourceAudioStat = await fs.stat(sourceAudioPath).catch(() => null);
      if (!sourceAudioStat?.size) throw new Error("Audio sumber kosong atau tidak tersedia.");
      if (sourceAudioStat.size > 20 * 1024 * 1024) throw new Error("Audio sumber melebihi batas 20 MB Gemini.");
      sourceAudioReady = true;
      console.log("[viral-shorts] Audio sumber siap dianalisis (" + (sourceAudioStat.size / 1024 / 1024).toFixed(2) + " MB).");
    } catch (error) {
      console.warn("[viral-shorts] Audio sumber tidak tersedia; lanjut membuat naskah original dari topik riset tanpa audio. Detail: " + String(error.message || error).slice(-1200));
    } finally {
      if (!sourceAudioReady) await fs.rm(sourceAudioPath, { force: true });
      await fs.rm(cookiesPath, { force: true });
    }

    await runNode(["scripts/generate.js"], sourceAudioReady
      ? { ...commonEnv, HORROR_TOPIC: topic, SOURCE_AUDIO_PATH: sourceAudioPath }
      : { ...commonEnv, HORROR_TOPIC: topic, SOURCE_AUDIO_PATH: "" });
    if (sourceAudioReady) await fs.rm(sourceAudioPath, { force: true });

    await runCommand("npx", ["remotion", "render", "remotion/index.jsx", "HorrorVideo", "out/indonesian-horror.mp4", "--codec=h264", "--crf=22"], commonEnv);
    // Simpan video dan seluruh bahan upload sebelum mencoba YouTube API.
    await archiveProduction(id, candidate, publishAt);
    await fs.cp(path.join(outputDir, id), path.join(artifactDir, id), { recursive: true });
    await fs.mkdir(path.dirname(path.join(horrorRoot, statePath)), { recursive: true });
    await runNode(["scripts/uploadEpisode.js"], {
      ...commonEnv,
      EPISODE_UPLOAD_STATE: statePath,
      YOUTUBE_PUBLISH_AT: publishAt.toISOString(),
      YOUTUBE_PUBLICATION_MODE: "manual"
    });
    const uploadState = await readJson(path.join(horrorRoot, statePath), null);
    const item = {
      candidateId: candidate.id, sourceTitle: candidate.title,
      topic, status: "scheduled_verified", videoId: uploadState?.videoId || null,
      url: uploadState?.url || null, publishAt: publishAt.toISOString(),
      archive: path.relative(root, path.join(outputDir, id))
    };
    videos.push(item);
    candidate.productionStatus = "scheduled_verified";
    candidate.producedAt = new Date().toISOString();
    candidate.videoId = item.videoId;
    candidate.videoUrl = item.url;
    candidate.publishAt = item.publishAt;
    const queueItem = queue.find(value => value.id === candidate.id);
    if (queueItem) Object.assign(queueItem, candidate);
    const historyItem = history.find(value => value.id === candidate.id);
    if (historyItem) Object.assign(historyItem, { status: "scheduled_verified", videoId: item.videoId, videoUrl: item.url, publishAt: item.publishAt });
    console.log("[viral-shorts] Terjadwal:", item.url, item.publishAt);
  } catch (error) {
    candidate.productionStatus = "failed";
    candidate.productionError = error.message;
    const queueItem = queue.find(value => value.id === candidate.id);
    if (queueItem) Object.assign(queueItem, candidate);
    videos.push({ candidateId: candidate.id, sourceTitle: candidate.title, status: "failed", error: error.message });
    await writeJson(path.join(dataDir, "production-queue.json"), queue);
    await writeJson(path.join(dataDir, "viral-history.json"), history);
    await writeJson(path.join(dataDir, "viral-shorts-production-report.json"), {
      generatedAt: new Date().toISOString(), status: "partial_or_failed",
      requestedCount: MAX_DAILY, producedCount: videos.filter(x => x.status === "scheduled_verified").length, videos
    });
    throw error;
  }
}
await writeJson(queuePath, queue);
await writeJson(historyPath, history);
await writeJson(path.join(dataDir, "viral-shorts-production-report.json"), {
  generatedAt: new Date().toISOString(), status: videos.length === MAX_DAILY ? "completed" : "partial",
  requestedCount: MAX_DAILY, producedCount: videos.filter(x => x.status === "scheduled_verified").length,
  scheduleSource: schedule.source || "fallback", scheduleConfidence: schedule.confidence || "low",
  videos
});
console.log("[viral-shorts] Production selesai:", videos.length, "video dijadwalkan.");
