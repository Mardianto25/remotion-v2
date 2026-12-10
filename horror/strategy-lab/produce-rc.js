import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

const root = process.cwd();
const projectRoot = path.join(root, "horror");
const strategyRoot = path.join(projectRoot, "data", "strategy-lab-rc");
const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date()).replaceAll("-", "");
const reportPath = path.join(strategyRoot, dateKey, "research-report.json");
const report = JSON.parse(await fs.readFile(reportPath, "utf8"));
if (report.productionHistoryChecked !== true || !Array.isArray(report.productionHistory)) {
  throw new Error("Riwayat tema belum diperiksa. Produksi dihentikan untuk mencegah konten berulang.");
}
if (!Array.isArray(report.strategy?.ideas) || report.strategy.ideas.length !== 5) {
  throw new Error("Laporan riset tidak memiliki tepat lima ide.");
}
const idea = report.strategy.ideas[0];
const topic = String(idea.workingTitle || idea.titleOptions?.[0] || "").trim();
if (!topic) throw new Error("Ide prioritas pertama tidak memiliki judul/topik.");
const runId = String(process.env.GITHUB_RUN_ID || Date.now()).replace(/[^0-9]/g, "");
const attempt = String(process.env.GITHUB_RUN_ATTEMPT || "1").replace(/[^0-9]/g, "");
const outputId = ("long-rc-" + runId + "-" + attempt).slice(0, 70);
const duration = String(process.env.LONG_VIDEO_DURATION || "10");
if (!["comparison", "life_analysis", "life_pov"].includes(idea.editorialType)) throw new Error("Ide pilihan tidak memiliki editorialType kehidupan RC yang valid.");
const genre = idea.editorialType === "comparison" ? "comparison" : idea.editorialType === "life_pov" ? "drama" : "life";
if (idea.editorialType === "comparison" && !Array.isArray(idea.comparisonCriteria)) throw new Error("Ide comparison wajib memiliki comparisonCriteria.");
if (idea.editorialType === "life_analysis" && !Array.isArray(idea.analysisFramework)) throw new Error("Ide life_analysis wajib memiliki analysisFramework.");
if (idea.editorialType === "life_pov" && !idea.povScenario) throw new Error("Ide life_pov wajib memiliki povScenario.");
const reportDir = path.dirname(reportPath);
const selected = {
  selectedAt: new Date().toISOString(),
  selectionMode: "automatic",
  productionHistoryChecked: true,
  productionHistoryCount: report.productionHistoryCount || report.productionHistory.length,
  selectionRule: "Gemini mengurutkan lima ide kehidupan dari prioritas tertinggi sesuai editorial; ide pertama diproduksi otomatis.",
  idea,
  outputId,
  topic,
  targetChannel: "RC",
  targetHandle: "@ruangcerita3n",
  durationMinutes: Number(duration),
  visualStyle: process.env.HORROR_VISUAL_STYLE || "3d-cinematic-animation",
  genre
};
await fs.writeFile(path.join(reportDir, "selected-for-production.json"), JSON.stringify(selected, null, 2) + "\n");
report.status = "auto_production_started";
report.approvalRequired = false;
report.selectedIdeaId = idea.id || null;
report.outputId = outputId;
await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");

function run(args, label, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    console.log("\n[ruang-cerita-autopilot] " + label);
    const child = spawn("node", args, { cwd: projectRoot, stdio: "inherit", env: { ...process.env, ...extraEnv } });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve() : reject(new Error(label + " gagal dengan exit code " + code)));
  });
}
try {
  await run(["scripts/long-video-stage.js", "story", "--output-id", outputId, "--duration", duration, "--topic", topic], "Generate naskah", { STORY_GENRE: genre, RC_EDITORIAL_TYPE: idea.editorialType, RC_EDITORIAL_BRIEF: JSON.stringify(idea), YOUTUBE_CHANNEL_NAME: "Ruang Cerita Indonesia", TARGET_CHANNEL: "RC" });
  await run(["scripts/long-video-stage.js", "images", "--output-id", outputId, "--duration", duration], "Generate visual", { TARGET_CHANNEL: "RC" });
  await run(["scripts/long-video-stage.js", "audio", "--output-id", outputId, "--duration", duration], "Generate narasi dan subtitle", { TARGET_CHANNEL: "RC" });
  await run(["scripts/long-video-stage.js", "thumbnail", "--output-id", outputId, "--duration", duration], "Generate thumbnail dan SEO", { TARGET_CHANNEL: "RC" });
  await run(["scripts/long-video-stage.js", "render", "--output-id", outputId, "--duration", duration], "Render video", { TARGET_CHANNEL: "RC" });
  console.log("[ruang-cerita-autopilot] OAuth env sebelum upload:");
  for (const name of ["YOUTUBE_CLIENT_ID_RC", "YOUTUBE_CLIENT_SECRET_RC", "YOUTUBE_REFRESH_TOKEN_RC"]) {
    console.log("[ruang-cerita-autopilot] " + name + ": " + (process.env[name] ? "AVAILABLE" : "MISSING"));
  }
  await run(["scripts/uploadLongVideo.js"], "Upload dan jadwalkan ke YouTube Ruang Cerita Indonesia", { LONG_VIDEO_ID: outputId, TARGET_CHANNEL: "RC", YOUTUBE_CLIENT_ID_RC: process.env.YOUTUBE_CLIENT_ID_RC, YOUTUBE_CLIENT_SECRET_RC: process.env.YOUTUBE_CLIENT_SECRET_RC, YOUTUBE_REFRESH_TOKEN_RC: process.env.YOUTUBE_REFRESH_TOKEN_RC, YOUTUBE_CHANNEL_HANDLE: process.env.YOUTUBE_CHANNEL_HANDLE || "ruangceritaindonesia" });
  const uploadStatePath = path.join(projectRoot, "data", "long-video-rc", outputId, "youtube-upload-RC.json");
  const uploadState = JSON.parse(await fs.readFile(uploadStatePath, "utf8"));
  if (uploadState.publicationStatus !== "scheduled_verified" || uploadState.privacyStatus !== "private" || !uploadState.actualPublishAt) {
    throw new Error("Status upload tidak lolos verifikasi jadwal YouTube; periksa state upload.");
  }
  selected.status = "scheduled_verified";
  selected.videoId = uploadState.videoId;
  selected.videoUrl = uploadState.url;
  selected.publishAt = uploadState.actualPublishAt;
  await fs.writeFile(path.join(reportDir, "selected-for-production.json"), JSON.stringify(selected, null, 2) + "\n");
  report.status = "scheduled_verified";
  report.videoId = uploadState.videoId;
  report.videoUrl = uploadState.url;
  report.publishAt = uploadState.actualPublishAt;
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
  console.log("[ruang-cerita-autopilot] Selesai:", uploadState.url, "| jadwal:", uploadState.actualPublishAt);
} catch (error) {
  selected.status = "production_failed";
  selected.error = error.message;
  await fs.writeFile(path.join(reportDir, "selected-for-production.json"), JSON.stringify(selected, null, 2) + "\n");
  report.status = "production_failed";
  report.productionError = error.message;
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
  throw error;
}
