import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

const root = process.cwd();
const projectRoot = path.join(root, "horror");
const strategyRoot = path.join(projectRoot, "data", "strategy-lab");
const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date()).replaceAll("-", "");
const resumePending = process.env.RESUME_PENDING === "true";
async function readJson(file) { return JSON.parse(await fs.readFile(file, "utf8")); }
async function findResumeCheckpoint() {
  const requestedDate = String(process.env.RESUME_DATE || "").trim();
  const requestedId = String(process.env.RESUME_OUTPUT_ID || "").trim();
  if (requestedDate && !/^\\d{8}$/.test(requestedDate)) throw new Error("RESUME_DATE harus YYYYMMDD.");
  const dates = requestedDate ? [requestedDate] : (await fs.readdir(strategyRoot, { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && /^\\d{8}$/.test(entry.name)).map(entry => entry.name).sort().reverse();
  for (const date of dates) {
    const selectedPath = path.join(strategyRoot, date, "selected-for-production.json");
    try {
      const selected = await readJson(selectedPath);
      const matchesId = !requestedId || selected.outputId === requestedId;
      if (matchesId && ["production_failed", "production_resuming"].includes(selected.status) && selected.outputId) return { date, selected };
    } catch {}
  }
  throw new Error("Tidak ditemukan checkpoint production_failed yang cocok. Pastikan tanggal/Output ID benar atau pilih New Content.");
}
const resumeCheckpoint = resumePending ? await findResumeCheckpoint() : null;
const reportDate = resumePending ? resumeCheckpoint.date : dateKey;
const reportPath = path.join(strategyRoot, reportDate, "research-report.json");
const report = await readJson(reportPath);
if (report.productionHistoryChecked !== true || !Array.isArray(report.productionHistory)) {
  throw new Error("Riwayat tema belum diperiksa. Produksi dihentikan untuk mencegah konten berulang.");
}
if (!Array.isArray(report.strategy?.ideas) || report.strategy.ideas.length !== 5) {
  throw new Error("Laporan riset tidak memiliki tepat lima ide.");
}
const existingSelection = resumePending ? resumeCheckpoint.selected : null;
const idea = resumePending ? existingSelection.idea : report.strategy.ideas[0];
const topic = String(resumePending ? (process.env.RESUME_TOPIC || existingSelection.topic) : (idea.workingTitle || idea.titleOptions?.[0] || "")).trim();
if (!topic) throw new Error("Ide produksi tidak memiliki judul/topik.");
const runId = String(process.env.GITHUB_RUN_ID || Date.now()).replace(/[^0-9]/g, "");
const attempt = String(process.env.GITHUB_RUN_ATTEMPT || "1").replace(/[^0-9]/g, "");
const outputId = resumePending ? String(process.env.RESUME_OUTPUT_ID || existingSelection.outputId) : ("long-3n04-" + runId + "-" + attempt).slice(0, 70);
if (resumePending && outputId !== existingSelection.outputId) throw new Error("Output ID resume tidak cocok dengan checkpoint.");
const duration = String(resumePending ? (process.env.RESUME_DURATION || existingSelection.durationMinutes || "10") : (process.env.LONG_VIDEO_DURATION || "6"));
const genre = resumePending ? String(existingSelection.genre || "life") : "life";
const reportDir = path.dirname(reportPath);
const selected = resumePending ? { ...existingSelection, resumedAt: new Date().toISOString(), resumeCount: Number(existingSelection.resumeCount || 0) + 1 } : {
  selectedAt: new Date().toISOString(),
  selectionMode: "automatic",
  productionHistoryChecked: true,
  productionHistoryCount: report.productionHistoryCount || report.productionHistory.length,
  selectionRule: "Gemini mengurutkan lima ide dari prioritas tertinggi; ide pertama diproduksi otomatis.",
  idea,
  outputId,
  topic,
  targetChannel: "3N",
  targetHandle: "@3n04",
  durationMinutes: Number(duration),
  visualStyle: process.env.HORROR_VISUAL_STYLE || "3d-cinematic-animation",
  genre
};
if (!resumePending) {
  await fs.writeFile(path.join(reportDir, "selected-for-production.json"), JSON.stringify(selected, null, 2) + "\n");
  report.status = "auto_production_started"; report.approvalRequired = false; report.selectedIdeaId = idea.id || null; report.outputId = outputId;
} else { selected.status = "production_resuming"; selected.error = null; selected.lastResumeRunId = runId; }
await fs.writeFile(path.join(reportDir, "selected-for-production.json"), JSON.stringify(selected, null, 2) + "\n");
await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");

function run(args, label, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    console.log("\n[3n04-autopilot] " + label);
    const child = spawn("node", args, { cwd: projectRoot, stdio: "inherit", env: { ...process.env, ...extraEnv } });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve() : reject(new Error(label + " gagal dengan exit code " + code)));
  });
}
try {
  const storyPath = path.join(projectRoot, "data", "long-video", outputId, "story.json");
  let hasStory = false;
  try { const saved = JSON.parse(await fs.readFile(storyPath, "utf8")); hasStory = Boolean(saved.narration && Array.isArray(saved.scenes) && saved.scenes.length); } catch {}
  if (!hasStory) await run(["scripts/long-video-stage.js", "story", "--output-id", outputId, "--duration", duration, "--topic", topic], "Generate naskah");
  else console.log("[3n04-autopilot] Resume: menggunakan naskah tersimpan tanpa generate ulang:", storyPath);
  await run(["scripts/long-video-stage.js", "images", "--output-id", outputId, "--duration", duration], "Generate visual");
  await run(["scripts/long-video-stage.js", "audio", "--output-id", outputId, "--duration", duration], "Generate narasi dan subtitle");
  const thumbnailPath = path.join(projectRoot, "long-out", outputId, "youtube-thumbnail.jpg");
  const metadataPath = path.join(projectRoot, "data", "long-video", outputId, "youtube-metadata.json");
  const thumbnailStatePath = path.join(projectRoot, "data", "long-video", outputId, "thumbnail-manifest.json");
  const thumbnailReady = await Promise.all([thumbnailPath, metadataPath, thumbnailStatePath].map(file => fs.access(file).then(() => true).catch(() => false))).then(values => values.every(Boolean));
  if (thumbnailReady) console.log("[3n04-autopilot] Resume: menggunakan thumbnail dan metadata SEO yang sudah tersimpan.");
  else await run(["scripts/long-video-stage.js", "thumbnail", "--output-id", outputId, "--duration", duration], "Generate thumbnail dan SEO");
  const renderPath = path.join(projectRoot, "long-out", outputId, "long-video.mp4");
  const productionManifestPath = path.join(projectRoot, "data", "long-video", outputId, "production-manifest.json");
  const renderReady = await Promise.all([renderPath, productionManifestPath].map(file => fs.stat(file).then(stat => stat.size > 1024).catch(() => false))).then(values => values.every(Boolean));
  if (renderReady) console.log("[3n04-autopilot] Resume: video hasil render sudah tersedia; melewati render ulang.");
  else await run(["scripts/long-video-stage.js", "render", "--output-id", outputId, "--duration", duration], "Render video");
  await run(["scripts/uploadLongVideo.js"], "Upload dan jadwalkan ke YouTube 3n04", { LONG_VIDEO_ID: outputId });
  // The upload/schedule command exit code is the production success signal.
  // Keep YouTube API verification inside uploadLongVideo.js; do not re-validate its
  // checkpoint here and accidentally turn a completed production step into a failure.
  const uploadStatePath = path.join(projectRoot, "data", "long-video", outputId, "youtube-upload-3N.json");
  let uploadState = {};
  try {
    uploadState = JSON.parse(await fs.readFile(uploadStatePath, "utf8"));
  } catch {
    console.warn("[3n04-autopilot] Upload checkpoint tidak tersedia; tahap upload tetap exit code 0.");
  }
  selected.status = "production_success";
  if (uploadState.videoId) selected.videoId = uploadState.videoId;
  if (uploadState.url) selected.videoUrl = uploadState.url;
  if (uploadState.actualPublishAt) selected.publishAt = uploadState.actualPublishAt;
  await fs.writeFile(path.join(reportDir, "selected-for-production.json"), JSON.stringify(selected, null, 2) + "\n");
  report.status = "production_success";
  if (uploadState.videoId) report.videoId = uploadState.videoId;
  if (uploadState.url) report.videoUrl = uploadState.url;
  if (uploadState.actualPublishAt) report.publishAt = uploadState.actualPublishAt;
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
  console.log("[3n04-autopilot] Produksi berhasil: seluruh tahap termasuk perintah upload/schedule selesai.");
} catch (error) {
  selected.status = "production_failed";
  selected.error = error.message;
  await fs.writeFile(path.join(reportDir, "selected-for-production.json"), JSON.stringify(selected, null, 2) + "\n");
  report.status = "production_failed";
  report.productionError = error.message;
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
  throw error;
}
