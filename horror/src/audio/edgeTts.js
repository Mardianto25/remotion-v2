import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { config } from "../config.js";

function run(command, args, capture = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit" });
    let stdout = "";
    let stderr = "";
    if (capture) {
      child.stdout.on("data", chunk => stdout += chunk);
      child.stderr.on("data", chunk => stderr += chunk);
    }
    child.on("error", reject);
    child.on("close", code => code === 0
      ? resolve(capture ? stdout.trim() : undefined)
      : reject(new Error(command + " exit code " + code + (stderr ? ": " + stderr.slice(-1200) : ""))));
  });
}

function splitText(text, maxChars = 3500) {
  const sentences = String(text).replace(/\r/g, "").split(/(?<=[.!?…])\s+/);
  const chunks = [];
  let current = "";
  for (const sentence of sentences) {
    const part = sentence.trim();
    if (!part) continue;
    if (part.length > maxChars) {
      if (current) { chunks.push(current); current = ""; }
      let rest = part;
      while (rest.length > maxChars) {
        let cut = rest.lastIndexOf(" ", maxChars);
        if (cut < maxChars * 0.5) cut = maxChars;
        chunks.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      current = rest;
      continue;
    }
    if (current && (current.length + part.length + 1) > maxChars) {
      chunks.push(current);
      current = part;
    } else {
      current = current ? current + " " + part : part;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function timestampToSeconds(value) {
  const parts = value.replace(",", ".").split(":").map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return parts[0] * 60 + parts[1];
}
function secondsToTimestamp(value) {
  const ms = Math.max(0, Math.round(value * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const milli = ms % 1000;
  return [h, m, s].map(x => String(x).padStart(2, "0")).join(":") + "." + String(milli).padStart(3, "0");
}
async function getDuration(file) {
  const output = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", file], true);
  const duration = Number(output);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("Durasi audio tidak valid: " + file);
  return duration;
}
function offsetVtt(vtt, offset) {
  return vtt.replace(/(\d{2}:\d{2}:\d{2}[.,]\d{3})\s+-->\s+(\d{2}:\d{2}:\d{2}[.,]\d{3})/g, (_, start, end) =>
    secondsToTimestamp(timestampToSeconds(start) + offset) + " --> " + secondsToTimestamp(timestampToSeconds(end) + offset)
  );
}

export async function generateNarration(text, audioPath, subtitlePath) {
  const narration = String(text || "").trim();
  if (!narration) throw new Error("Teks narasi kosong; Edge TTS tidak dijalankan.");
  await Promise.all([fs.mkdir(path.dirname(audioPath), { recursive: true }), fs.mkdir(path.dirname(subtitlePath), { recursive: true })]);

  const chunks = splitText(narration);
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "long-video-tts-"));
  const audioParts = [];
  const subtitleParts = [];
  let offset = 0;

  try {
    for (let index = 0; index < chunks.length; index++) {
      const partAudio = path.join(tempDir, "part-" + String(index + 1).padStart(3, "0") + ".mp3");
      const partVtt = path.join(tempDir, "part-" + String(index + 1).padStart(3, "0") + ".vtt");
      const args = [
        "-m", "edge_tts", "--voice", config.edgeVoice,
        "--rate=" + (config.edgeRate || "-8%"), "--pitch=" + (config.edgePitch || "-5Hz"),
        "--text", chunks[index],
        "--write-media", partAudio,
        "--write-subtitles", partVtt
      ];

      let completed = false;
      for (let attempt = 1; attempt <= 3; attempt++) {
        await fs.rm(partAudio, { force: true });
        await fs.rm(partVtt, { force: true });
        try {
          await run(process.env.PYTHON_BIN || "python", args);
          const [audioStat, subtitleStat] = await Promise.all([fs.stat(partAudio), fs.stat(partVtt)]);
          if (audioStat.size <= 1024 || subtitleStat.size === 0) throw new Error("Edge TTS menghasilkan chunk kosong/tidak valid.");
          completed = true;
          break;
        } catch (error) {
          if (attempt === 3) throw new Error("Edge TTS gagal pada bagian " + (index + 1) + "/" + chunks.length + ": " + error.message);
          const delaySeconds = attempt * 5;
          console.warn("[tts] Bagian " + (index + 1) + " gagal: " + error.message + ". Coba lagi dalam " + delaySeconds + " detik.");
          await sleep(delaySeconds * 1000);
        }
      }
      if (!completed) throw new Error("Edge TTS gagal membuat bagian " + (index + 1) + ".");
      audioParts.push(partAudio);
      const vtt = await fs.readFile(partVtt, "utf8");
      subtitleParts.push(offsetVtt(vtt, offset).replace(/^WEBVTT[^\n]*\n+/i, "").trim());
      offset += await getDuration(partAudio);
      console.log("[tts] Bagian " + (index + 1) + "/" + chunks.length + " selesai.");
    }

    const concatFile = path.join(tempDir, "concat.txt");
    const concatContent = audioParts.map(file => "file '" + file.replace(/'/g, "'\\''") + "'").join("\n");
    await fs.writeFile(concatFile, concatContent + "\n", "utf8");
    await fs.rm(audioPath, { force: true });
    await run("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", concatFile, "-c", "copy", audioPath]);
    const combinedVtt = "WEBVTT\n\n" + subtitleParts.filter(Boolean).join("\n\n") + "\n";
    await fs.writeFile(subtitlePath, combinedVtt, "utf8");

    const [audioStat, subtitleStat] = await Promise.all([fs.stat(audioPath), fs.stat(subtitlePath)]);
    if (audioStat.size <= 1024 || subtitleStat.size === 0) throw new Error("File gabungan audio/subtitle kosong atau tidak valid.");
    return { audioPath, subtitlePath, chunks: chunks.length };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}
