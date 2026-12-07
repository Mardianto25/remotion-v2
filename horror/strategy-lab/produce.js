import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

const root = process.cwd();
const projectRoot = path.join(root, "horror");
const strategyRoot = path.join(projectRoot, "data", "strategy-lab");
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
const outputId = ("long-3n04-" + runId + "-" + attempt).slice(0, 70);
const duration = String(process.env.LONG_VIDEO_DURATION || "6");
const genre = "islamic";
const reportDir = path.dirname(reportPath);
const selected = {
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
await fs.writeFile(path.join(reportDir, "selected-for-production.json"), JSON.stringify(selected, null, 2) + "\n");
report.status = "auto_production_started";
report.approvalRequired = false;
report.selectedIdeaId = idea.id || null;
report.outputId = outputId;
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
  await run(["scripts/long-video-stage.js", "story", "--output-id", outputId, "--duration", duration, "--topic", topic], "Generate naskah");
  await run(["scripts/long-video-stage.js", "images", "--output-id", outputId, "--duration", duration], "Generate visual");
  await run(["scripts/long-video-stage.js", "audio", "--output-id", outputId, "--duration", duration], "Generate narasi dan subtitle");
  await run(["scripts/long-video-stage.js", "thumbnail", "--output-id", outputId, "--duration", duration], "Generate thumbnail dan SEO");
  await run(["scripts/long-video-stage.js", "render", "--output-id", outputId, "--duration", duration], "Render video");
  await run(["scripts/uploadLongVideo.js"], "Upload dan jadwalkan ke YouTube 3n04", { LONG_VIDEO_ID: outputId });
  const uploadStatePath = path.join(projectRoot, "data", "long-video", outputId, "youtube-upload-3N.json");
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
  console.log("[3n04-autopilot] Selesai:", uploadState.url, "| jadwal:", uploadState.actualPublishAt);
} catch (error) {
  selected.status = "production_failed";
  selected.error = error.message;
  await fs.writeFile(path.join(reportDir, "selected-for-production.json"), JSON.stringify(selected, null, 2) + "\n");
  report.status = "production_failed";
  report.productionError = error.message;
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
  throw error;
}
