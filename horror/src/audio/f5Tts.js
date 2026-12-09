import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

const endpoint = (process.env.F5_TTS_URL || "http://127.0.0.1:8001").replace(/\/$/, "");
const voice = process.env.F5_TTS_VOICE || "default";
const speed = Number(process.env.F5_TTS_SPEED || "1");

function run(command, args, capture = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit" });
    let stdout = "", stderr = "";
    if (capture) {
      child.stdout.on("data", chunk => stdout += chunk);
      child.stderr.on("data", chunk => stderr += chunk);
    }
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve(capture ? stdout.trim() : undefined) :
      reject(new Error(command + " exit code " + code + (stderr ? ": " + stderr.slice(-1000) : ""))));
  });
}

function timestamp(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000);
  const s = Math.floor(ms % 60000 / 1000), milli = ms % 1000;
  return [h, m, s].map(value => String(value).padStart(2, "0")).join(":") + "." + String(milli).padStart(3, "0");
}

export async function generateF5Narration(text, audioPath, subtitlePath) {
  const input = String(text || "").trim();
  if (!input) throw new Error("Teks narasi kosong; F5-TTS tidak dijalankan.");
  if (!Number.isFinite(speed) || speed < 0.5 || speed > 2) throw new Error("F5_TTS_SPEED harus antara 0.5 sampai 2.");
  await Promise.all([
    fs.mkdir(path.dirname(audioPath), { recursive: true }),
    fs.mkdir(path.dirname(subtitlePath), { recursive: true })
  ]);
  const response = await fetch(endpoint + "/v1/audio/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input, voice, speed, response_format: "wav" })
  });
  if (!response.ok) throw new Error("F5-TTS HTTP " + response.status + ": " + (await response.text()).slice(0, 1000));
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 1024) throw new Error("F5-TTS mengembalikan audio kosong.");
  const wavPath = audioPath.toLowerCase().endsWith(".wav") ? audioPath : audioPath + ".f5.wav";
  await fs.writeFile(wavPath, bytes);
  try {
    if (wavPath !== audioPath) await run("ffmpeg", ["-y", "-i", wavPath, "-codec:a", "libmp3lame", "-b:a", "192k", audioPath]);
  } finally {
    if (wavPath !== audioPath) await fs.rm(wavPath, { force: true });
  }
  const duration = Number(await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", audioPath], true));
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("Durasi audio F5-TTS tidak valid.");
  const sentences = input.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const weights = sentences.map(sentence => Math.max(1, sentence.length));
  const total = weights.reduce((sum, value) => sum + value, 0);
  let cursor = 0;
  const cues = sentences.map((sentence, index) => {
    const start = duration * cursor / total;
    cursor += weights[index];
    const end = index === sentences.length - 1 ? duration : duration * cursor / total;
    return timestamp(start) + " --> " + timestamp(end) + "\n" + sentence;
  });
  await fs.writeFile(subtitlePath, "WEBVTT\n\n" + cues.join("\n\n") + "\n", "utf8");
  return { audioPath, subtitlePath, voice, speed, model: process.env.F5_TTS_MODEL || "F5TTS", captionsTiming: "estimated" };
}
