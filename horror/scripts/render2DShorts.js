import {spawnSync} from "node:child_process";
import {readFileSync,mkdirSync} from "node:fs";

const data = JSON.parse(readFileSync(new URL("../2d-shorts/data/short.json", import.meta.url), "utf8"));
if (!Array.isArray(data.scenes) || data.scenes.length === 0) throw new Error("short.json harus memiliki minimal satu scene.");
for (const [i, scene] of data.scenes.entries()) {
  if (!Number.isFinite(scene.start) || !Number.isFinite(scene.duration) || scene.duration <= 0) throw new Error(`Scene ${i+1}: start/duration tidak valid.`);
}
mkdirSync("out", {recursive:true});
const args = ["remotion","render","remotion/two-d-shorts-entry.jsx","TwoDCartoonShort","out/2d-cartoon-short.mp4","--codec=h264","--crf=20"];
const result = spawnSync("npx", args, {stdio:"inherit",shell:process.platform==="win32"});
if (result.status !== 0) process.exit(result.status || 1);
