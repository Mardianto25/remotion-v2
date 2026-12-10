import { generateArboNarration } from "./arboTts.js";
import { generateNarration as generateEdgeNarration } from "./edgeTts.js";
import { generateNarration as generateGeminiNarration } from "./narrationTts.js";
import { generateF5Narration } from "./f5Tts.js";
import { generateLarasNarration } from "./larasTts.js";

const PROVIDERS = new Set(["arbo", "edge", "gemini", "f5", "laras"]);
const withCacheKey = profile => ({ ...profile, cacheKey: JSON.stringify(profile) });

export function resolveTtsProvider(defaultProvider = "laras") {
  const provider = String(process.env.TTS_PROVIDER || defaultProvider).trim().toLowerCase();
  if (!PROVIDERS.has(provider)) {
    throw new Error("TTS_PROVIDER tidak dikenal: " + provider + ". Pilih: " + [...PROVIDERS].join(", "));
  }
  return provider;
}

export function getTtsProfile(defaultProvider = "laras") {
  const provider = resolveTtsProvider(defaultProvider);
  if (provider === "arbo") return withCacheKey({
    provider, voice: process.env.ARBOTTS_VOICE || "nina",
    tier: process.env.ARBOTTS_TIER || "nina",
    speed: Number(process.env.ARBOTTS_SPEED || "0.85")
  });
  if (provider === "edge") return withCacheKey({
    provider, voice: process.env.EDGE_TTS_VOICE || "id-ID-ArdiNeural",
    rate: process.env.EDGE_TTS_RATE || "-8%",
    pitch: process.env.EDGE_TTS_PITCH || "-5Hz"
  });
  if (provider === "gemini") return withCacheKey({
    provider, model: process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-lite-tts",
    voice: process.env.GEMINI_TTS_VOICE || "Fenrir"
  });
  if (provider === "f5") return withCacheKey({
    provider, model: process.env.F5_TTS_MODEL || "F5TTS",
    voice: process.env.F5_TTS_VOICE || "default",
    speed: Number(process.env.F5_TTS_SPEED || "1"),
    endpoint: process.env.F5_TTS_URL || "http://127.0.0.1:8001"
  });
  return withCacheKey({
    provider, model: "Pocket TTS Indonesian via Laras",
    voice: process.env.LARAS_TTS_VOICE || "data/ref/suara.mp3",
    endpoint: process.env.LARAS_TTS_URL || "http://127.0.0.1:8080",
    takes: Number(process.env.LARAS_TTS_TAKES || "3")
  });
}

export async function generateTts(text, audioPath, subtitlePath, options = {}) {
  const profile = getTtsProfile(options.defaultProvider || "laras");
  let result;
  switch (profile.provider) {
    case "arbo":
      result = await generateArboNarration(text, audioPath, subtitlePath);
      break;
    case "edge":
      result = await generateEdgeNarration(text, audioPath, subtitlePath);
      break;
    case "gemini":
      result = await generateGeminiNarration(text, audioPath, subtitlePath);
      break;
    case "f5":
      result = await generateF5Narration(text, audioPath, subtitlePath);
      break;
    case "laras":
      result = await generateLarasNarration(text, audioPath, subtitlePath);
      break;
    default:
      throw new Error("Provider TTS belum diimplementasikan: " + profile.provider);
  }
  return { ...profile, ...result, provider: result?.provider || profile.provider };
}
