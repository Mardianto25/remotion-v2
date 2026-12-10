import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

const endpoint = (process.env.LARAS_TTS_URL || "http://127.0.0.1:8080").replace(/\/$/, "");
const takes = Number(process.env.LARAS_TTS_TAKES || "3");
const voice = process.env.LARAS_TTS_VOICE || "";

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

export async function generateLarasNarration(text, audioPath, subtitlePath) {
  const input = String(text || "").trim();
  if (!input) throw new Error("Teks narasi kosong; Laras TTS tidak dijalankan.");
  if (!Number.isInteger(takes) || takes < 1 || takes > 5) {
    throw new Error("LARAS_TTS_TAKES harus berupa angka 1 sampai 5.");
  }

  await Promise.all([
    fs.mkdir(path.dirname(audioPath), { recursive: true }),
    fs.mkdir(path.dirname(subtitlePath), { recursive: true })
  ]);

  const payload = { text: input, takes };
  if (voice) payload.voice = voice;
  const response = await fetch(endpoint + "/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(Number(process.env.LARAS_TTS_TIMEOUT_MS || "300000"))
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error("Laras TTS HTTP " + response.status + ": " + detail.slice(0, 1000));
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 1024 || bytes.toString("ascii", 0, 4) !== "RIFF") {
    throw new Error("Laras TTS mengembalikan WAV kosong atau format tidak valid.");
  }

  const wavPath = audioPath.toLowerCase().endsWith(".wav") ? audioPath : audioPath + ".laras.wav";
  await fs.writeFile(wavPath, bytes);
  try {
    if (wavPath !== audioPath) {
      await run("ffmpeg", ["-y", "-i", wavPath, "-codec:a", "libmp3lame", "-b:a", "192k", audioPath]);
    }
  } finally {
    if (wavPath !== audioPath) await fs.rm(wavPath, { force: true });
  }

  const duration = Number(await run("ffprobe", [
    "-v", "error", "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1", audioPath
  ], true));
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("Durasi audio Laras tidak valid.");
  }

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

  return {
    audioPath, subtitlePath, provider: "laras",
    model: "Pocket TTS Indonesian via Laras",
    voice: voice || "Laras default reference",
    takes, duration, captionsTiming: "estimated"
  };
}
