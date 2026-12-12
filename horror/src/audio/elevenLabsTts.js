import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

const API_URL = "https://api.elevenlabs.io/v1/text-to-speech";
const MODEL = process.env.ELEVENLABS_TTS_MODEL || "eleven_v3";
const VOICE_ID = process.env.ELEVENLABS_VOICE_ID || "m6elNOMAsoqePTs244dg";
const API_KEYS = [
  process.env.ELEVENLABS_API_KEY,
  process.env.ELEVENLABS_API_KEY_1,
  process.env.ELEVENLABS_API_KEY_2,
  process.env.ELEVENLABS_API_KEY_3,
  process.env.ELEVENLABS_API_KEY_4
].map(value => String(value || "").trim()).filter(Boolean);
const MAX_CHARS = MODEL === "eleven_v3" ? 3000 : 10000;

function run(command, args, capture = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit" });
    let stdout = "", stderr = "";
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

function splitText(text, maxChars = MAX_CHARS) {
  const sentences = String(text).replace(/\r/g, "").split(/(?<=[.!?…])\s+/);
  const chunks = [];
  let current = "";
  for (const sentence of sentences) {
    const part = sentence.trim();
    if (!part) continue;
    if (part.length > maxChars) {
      if (current) chunks.push(current);
      current = "";
      let rest = part;
      while (rest.length > maxChars) {
        let cut = rest.lastIndexOf(" ", maxChars);
        if (cut < maxChars * 0.5) cut = maxChars;
        chunks.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      current = rest;
    } else if (current && current.length + part.length + 1 > maxChars) {
      chunks.push(current);
      current = part;
    } else current = current ? current + " " + part : part;
  }
  if (current) chunks.push(current);
  return chunks;
}

function stamp(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor(ms % 3600000 / 60000);
  const s = Math.floor(ms % 60000 / 1000);
  return [h, m, s].map(v => String(v).padStart(2, "0")).join(":") + "." + String(ms % 1000).padStart(3, "0");
}

function makeEstimatedVtt(text, duration) {
  const sentences = String(text).split(/(?<=[.!?…])\s+/).filter(Boolean);
  const weights = sentences.map(s => Math.max(1, s.length));
  const total = weights.reduce((a, b) => a + b, 0);
  let cursor = 0;
  const cues = sentences.map((sentence, i) => {
    const start = duration * cursor / total;
    cursor += weights[i];
    const end = i === sentences.length - 1 ? duration : duration * cursor / total;
    return (i + 1) + "\n" + stamp(start) + " --> " + stamp(end) + "\n" + sentence;
  });
  return "WEBVTT\n\n" + cues.join("\n\n") + "\n";
}

async function getDuration(file) {
  const output = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", file], true);
  const value = Number(output);
  if (!Number.isFinite(value) || value <= 0) throw new Error("Durasi audio ElevenLabs tidak valid.");
  return value;
}

export async function generateElevenLabsNarration(text, audioPath, subtitlePath) {
  if (!API_KEYS.length) throw new Error("Konfigurasikan minimal satu dari ELEVENLABS_API_KEY dan ELEVENLABS_API_KEY_1 sampai ELEVENLABS_API_KEY_4 di GitHub Secrets.");
  if (!VOICE_ID) throw new Error("ELEVENLABS_VOICE_ID belum dikonfigurasi sebagai GitHub Variable.");
  const narration = String(text || "").trim();
  if (!narration) throw new Error("Teks narasi kosong; ElevenLabs TTS tidak dijalankan.");
  await Promise.all([
    fs.mkdir(path.dirname(audioPath), { recursive: true }),
    fs.mkdir(path.dirname(subtitlePath), { recursive: true })
  ]);

  const chunks = splitText(narration);
  const tempDir = await fs.mkdtemp(path.join(path.dirname(audioPath), ".elevenlabs-"));
  const audioParts = [];
  let totalDuration = 0;
  let activeKeyIndex = 0;

  try {
    for (let i = 0; i < chunks.length; i++) {
      const partPath = path.join(tempDir, "part-" + String(i + 1).padStart(3, "0") + ".mp3");
      const request = key => fetch(API_URL + "/" + encodeURIComponent(VOICE_ID) + "?output_format=mp3_44100_128", {
        method: "POST",
        headers: {
          "xi-api-key": key,
          "Content-Type": "application/json",
          "Accept": "audio/mpeg"
        },
        body: JSON.stringify({
          text: chunks[i],
          model_id: MODEL,
          language_code: "id",
          voice_settings: {
            stability: Number(process.env.ELEVENLABS_STABILITY || "0.42"),
            similarity_boost: Number(process.env.ELEVENLABS_SIMILARITY || "0.78"),
            style: Number(process.env.ELEVENLABS_STYLE || "0.35"),
            use_speaker_boost: true
          }
        }),
        signal: AbortSignal.timeout(Number(process.env.ELEVENLABS_TIMEOUT_MS || "180000"))
      });

      let response;
      while (activeKeyIndex < API_KEYS.length) {
        response = await request(API_KEYS[activeKeyIndex]);
        if (response.status !== 429) break;
        const detail = await response.text();
        console.warn("[tts] ElevenLabs API key ke-" + (activeKeyIndex + 1) + " terkena HTTP 429; mencoba key berikutnya.");
        activeKeyIndex++;
        if (activeKeyIndex >= API_KEYS.length) {
          const error = new Error("Semua " + API_KEYS.length + " ElevenLabs API key terkena rate/quota limit pada chunk " + (i + 1) + ". Detail terakhir: " + detail.slice(0, 1000));
          error.code = "ELEVENLABS_QUOTA_EXHAUSTED";
          throw error;
        }
      }
      if (!response.ok) {
        const detail = await response.text();
        throw new Error("ElevenLabs HTTP " + response.status + " pada chunk " + (i + 1) + ": " + detail.slice(0, 1200));
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length < 1024) throw new Error("ElevenLabs mengembalikan audio kosong pada chunk " + (i + 1) + ".");
      await fs.writeFile(partPath, bytes);
      audioParts.push(partPath);
      totalDuration += await getDuration(partPath);
      console.log("[tts] ElevenLabs chunk " + (i + 1) + "/" + chunks.length + " selesai.");
    }

    const concatFile = path.join(tempDir, "concat.txt");
    await fs.writeFile(concatFile, audioParts.map(file => "file '" + file.replace(/'/g, "'\\''") + "'").join("\n") + "\n", "utf8");
    await fs.rm(audioPath, { force: true });
    await run("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", concatFile, "-c", "copy", audioPath]);
    const stat = await fs.stat(audioPath);
    if (stat.size <= 1024) throw new Error("Audio gabungan ElevenLabs kosong atau tidak valid.");
    await fs.writeFile(subtitlePath, makeEstimatedVtt(narration, totalDuration), "utf8");
    return {
      audioPath, subtitlePath, provider: "elevenlabs", model: MODEL,
      voice: VOICE_ID, chunks: chunks.length, captionsTiming: "estimated"
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}
