import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

const API = (process.env.ARBOTTS_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const VOICE = process.env.ARBOTTS_VOICE || "nina";
const TIER = process.env.ARBOTTS_TIER || "nina";
const SPEED = Number(process.env.ARBOTTS_SPEED || "0.85");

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
      reject(new Error(command + " exit code " + code + (stderr ? ": " + stderr.slice(-1200) : ""))));
  });
}

function splitSentences(text, maxChars = 180) {
  const sentences = String(text).replace(/\r/g, "").split(/(?<=[.!?…])\s+/);
  const chunks = [];
  let current = "";
  for (const sentence of sentences) {
    const part = sentence.trim();
    if (!part) continue;
    if (current && current.length + part.length + 1 > maxChars) {
      chunks.push(current);
      current = part;
    } else current = current ? current + " " + part : part;
  }
  if (current) chunks.push(current);
  return chunks;
}

async function durationOf(file) {
  const output = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", file], true);
  const value = Number(output);
  if (!Number.isFinite(value) || value <= 0) throw new Error("Durasi audio tidak valid: " + file);
  return value;
}
function stamp(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000);
  const s = Math.floor(ms % 60000 / 1000), milli = ms % 1000;
  return [h,m,s].map(v => String(v).padStart(2,"0")).join(":") + "." + String(milli).padStart(3,"0");
}

export async function generateArboNarration(text, audioPath, subtitlePath) {
  const chunks = splitSentences(String(text || "").trim());
  if (!chunks.length) throw new Error("Teks narasi kosong.");
  if (!Number.isFinite(SPEED) || SPEED < 0.6 || SPEED > 1.2) throw new Error("ARBOTTS_SPEED harus antara 0.6 sampai 1.2.");
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "arbotts-narration-"));
  const parts = [];
  const cues = [];
  let offset = 0;
  try {
    for (let i = 0; i < chunks.length; i++) {
      const wav = path.join(temp, "part-" + String(i + 1).padStart(3, "0") + ".wav");
      const response = await fetch(API + "/v1/audio/speech", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: chunks[i], voice: VOICE, tier: TIER, speed: SPEED })
      });
      if (!response.ok) throw new Error("ArboTTS HTTP " + response.status + ": " + (await response.text()).slice(0, 800));
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length < 1024) throw new Error("ArboTTS menghasilkan audio kosong pada bagian " + (i + 1));
      await fs.writeFile(wav, bytes);
      const duration = await durationOf(wav);
      cues.push({ start: offset, end: offset + duration, text: chunks[i] });
      offset += duration;
      if (i < chunks.length - 1) {
        const ending = chunks[i].trim().slice(-1);
        offset += /[?!…]/.test(ending) ? 0.8 : /[,;:]$/.test(chunks[i].trim()) ? 0.3 : 0.5;
      }
      parts.push(wav);
      console.log("[arbotts] Female Nina model (" + TIER + ") " + (i + 1) + "/" + chunks.length + " selesai (" + duration.toFixed(2) + "s)");
    }
    // Insert short natural pauses between sentence chunks for a storytelling cadence.
    const concatParts = [];
    for (let i = 0; i < parts.length; i++) {
      concatParts.push(parts[i]);
      if (i < parts.length - 1) {
        const ending = chunks[i].trim().slice(-1);
        const pause = /[?!…]/.test(ending) ? 0.8 : /[,;:]$/.test(chunks[i].trim()) ? 0.3 : 0.5;
        const silence = path.join(temp, "pause-" + String(i + 1).padStart(3, "0") + ".wav");
        await run("ffmpeg", ["-y", "-f", "lavfi", "-i", "anullsrc=r=22050:cl=mono", "-t", String(pause), "-c:a", "pcm_s16le", silence]);
        concatParts.push(silence);
      }
    }
    const concat = path.join(temp, "concat.txt");
    await fs.writeFile(concat, concatParts.map(file => "file '" + file.replace(/'/g, "'\\''") + "'").join("\n") + "\n");
    await fs.mkdir(path.dirname(audioPath), { recursive: true });
    await fs.mkdir(path.dirname(subtitlePath), { recursive: true });
    await run("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", concat, "-ar", "44100", "-ac", "2", "-b:a", "192k", audioPath]);
    const captionCues=[];
    for(const cue of cues){
      const words=cue.text.split(/\s+/).filter(Boolean),groups=[];
      for(let i=0;i<words.length;i+=6)groups.push(words.slice(i,i+6).join(" "));
      const span=cue.end-cue.start;
      groups.forEach((text,index)=>captionCues.push({start:cue.start+span*index/groups.length,end:cue.start+span*(index+1)/groups.length,text}));
    }
    const vtt = "WEBVTT\n\n" + captionCues.map(c => stamp(c.start) + " --> " + stamp(c.end) + "\n" + c.text).join("\n\n") + "\n";
    await fs.writeFile(subtitlePath, vtt, "utf8");
    const stat = await fs.stat(audioPath);
    if (stat.size < 1024) throw new Error("File narasi final kosong.");
    return { audioPath, subtitlePath, chunks: chunks.length, voice: "nina", tier: TIER, speed: SPEED };
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}
