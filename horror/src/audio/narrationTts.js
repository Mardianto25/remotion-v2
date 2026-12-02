import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { config } from "../config.js";
import { generateNarration as generateEdgeNarration } from "./edgeTts.js";

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve() : reject(new Error(command + " exit code " + code)));
  });
}

function isQuotaError(error) {
  const message = String(error?.message || error || "").toLowerCase();
  return /resource_exhausted|quota|rate.?limit|too many requests|http\s*429|\b429\b|daily limit|per.?minute limit/.test(message);
}

function toVttTime(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  const millis = ms % 1000;
  return [hours, minutes, secs].map(value => String(value).padStart(2, "0")).join(":") + "." + String(millis).padStart(3, "0");
}

function createEstimatedVtt(text, durationSeconds) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  if (!words.length) throw new Error("Teks narasi kosong.");
  // Gemini TTS does not expose word timestamps. Keep short phrase-level cues
  // instead of pretending estimated per-word timing is accurate.
  const groups = [];
  let current = [];
  for (const word of words) {
    current.push(word);
    const endsSentence = /[.!?…][”"'’)]?$/.test(word);
    if (current.length >= 5 || (current.length >= 3 && endsSentence)) {
      groups.push(current);
      current = [];
    }
  }
  if (current.length) groups.push(current);
  const weights = groups.map(group => group.reduce((sum, word) => sum + Math.max(1, word.replace(/[^\p{L}\p{N}]/gu, "").length), 0));
  const total = weights.reduce((sum, value) => sum + value, 0);
  let cursor = 0;
  const cues = groups.map((group, index) => {
    const start = durationSeconds * cursor / total;
    cursor += weights[index];
    const end = index === groups.length - 1 ? durationSeconds : durationSeconds * cursor / total;
    return (index + 1) + "\n" + toVttTime(start) + " --> " + toVttTime(end) + "\n" + group.join(" ");
  });
  return "WEBVTT\n\n" + cues.join("\n\n") + "\n";
}

async function generateGeminiNarration(text, audioPath, subtitlePath) {
  if (!config.geminiApiKey) throw new Error("GEMINI_API_KEY belum dikonfigurasi.");
  const model = config.geminiTtsModel || "gemini-3.8-flash-lite-tts";
  const voice = config.geminiTtsVoice || "Fenrir";
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(config.geminiApiKey),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [{
            text: String(text).trim(),
            speechMetadata: { style: "Narasi horor dan misteri berbahasa Indonesia. Suara pria dewasa yang rendah, tenang, sinematik, artikulasi jelas, tempo terkontrol, membangun ketegangan tanpa berteriak." }
          }]
        }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } }
          }
        }
      })
    }
  );

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload?.error?.message || ("HTTP " + response.status);
    const error = new Error("Gemini TTS gagal (" + response.status + "): " + detail);
    error.status = response.status;
    throw error;
  }
  const audioPart = (payload?.candidates?.[0]?.content?.parts || []).find(part => part.inlineData?.data || part.inline_data?.data);
  const base64Audio = audioPart?.inlineData?.data || audioPart?.inline_data?.data;
  if (!base64Audio) throw new Error("Gemini TTS tidak mengembalikan data audio.");
  const wavPath = audioPath + ".gemini.wav";
  await fs.writeFile(wavPath, Buffer.from(base64Audio, "base64"));
  try {
    await run("ffmpeg", ["-y", "-i", wavPath, "-codec:a", "libmp3lame", "-q:a", "2", audioPath]);
  } finally {
    await fs.rm(wavPath, { force: true });
  }
  const stat = await fs.stat(audioPath);
  if (stat.size <= 1024) throw new Error("Gemini TTS menghasilkan audio MP3 kosong/tidak valid.");

  const probe = await new Promise((resolve, reject) => {
    const child = spawn("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", audioPath]);
    let output = "";
    child.stdout.on("data", chunk => output += chunk);
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve(Number(output.trim())) : reject(new Error("ffprobe gagal membaca audio Gemini TTS.")));
  });
  if (!Number.isFinite(probe) || probe <= 0) throw new Error("Durasi audio Gemini TTS tidak valid.");
  await fs.writeFile(subtitlePath, createEstimatedVtt(text, probe), "utf8");
  return { audioPath, subtitlePath, provider: "gemini", model, voice, captionsTiming: "estimated" };
}

export async function generateNarration(text, audioPath, subtitlePath) {
  await Promise.all([
    fs.mkdir(path.dirname(audioPath), { recursive: true }),
    fs.mkdir(path.dirname(subtitlePath), { recursive: true })
  ]);
  try {
    const result = await generateGeminiNarration(text, audioPath, subtitlePath);
    console.log("[tts] Berhasil menggunakan Gemini TTS: " + result.model + " / " + result.voice);
    return result;
  } catch (error) {
    if (!isQuotaError(error)) {
      throw new Error("Gemini TTS gagal bukan karena limit, sehingga Edge TTS tidak dijalankan otomatis. " + error.message);
    }
    console.warn("[tts] Limit Gemini TTS terdeteksi. Fallback otomatis ke Edge TTS. Detail: " + error.message);
    const result = await generateEdgeNarration(text, audioPath, subtitlePath);
    return { ...result, provider: "edge", fallbackReason: "gemini_quota_or_rate_limit" };
  }
}
