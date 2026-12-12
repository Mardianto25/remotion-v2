import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const strategyRoot = path.join(root, "horror", "data", "strategy-lab");
const longRoot = path.join(root, "horror", "data", "long-video");

const read = async file => {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return null;
  }
};

const dirs = async dir => {
  try {
    return (await fs.readdir(dir, { withFileTypes: true }))
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort()
      .reverse();
  } catch {
    return [];
  }
};

// Only inspect the newest strategy run. Never resume an older historical run.
const [latestDate] = await dirs(strategyRoot);
let pending = null;

if (latestDate) {
  const dir = path.join(strategyRoot, latestDate);
  const selected = await read(path.join(dir, "selected-for-production.json"));

  if (
    selected?.status === "production_failed" &&
    /^long-[a-z0-9-]+$/i.test(String(selected.outputId || "")) &&
    await read(path.join(dir, "research-report.json"))
  ) {
    const dataDir = path.join(longRoot, selected.outputId);
    const upload = await read(path.join(dataDir, "youtube-upload-3N.json"));

    // A verified scheduled upload is complete and must never be resumed.
    if (!(upload?.publicationStatus === "scheduled_verified" && upload.videoId)) {
      pending = {
        date: latestDate,
        outputId: selected.outputId,
        topic: selected.topic || selected.idea?.workingTitle || selected.idea?.titleOptions?.[0] || "",
        duration: selected.durationMinutes || 10
      };
    }
  }
}

if (process.env.GITHUB_OUTPUT) {
  await fs.appendFile(process.env.GITHUB_OUTPUT, "pending=" + (pending ? "true" : "false") + "\n");
  if (pending) {
    for (const [key, value] of Object.entries({
      date: pending.date,
      output_id: pending.outputId,
      topic: String(pending.topic).replace(/[\r\n]/g, " "),
      duration: pending.duration
    })) {
      await fs.appendFile(process.env.GITHUB_OUTPUT, key + "=" + value + "\n");
    }
  }
}

console.log(
  pending
    ? "[resume] Melanjutkan produksi terbaru " + pending.outputId + " | " + pending.topic
    : "[resume] Produksi terbaru tidak tertunda; riset cerita baru dijalankan."
);
