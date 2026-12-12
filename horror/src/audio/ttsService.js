import { generateArboNarration } from "./arboTts.js";
import { generateNarration as generateEdgeNarration } from "./edgeTts.js";
import { generateNarration as generateGeminiNarration } from "./narrationTts.js";
import { generateF5Narration } from "./f5Tts.js";
import { generateLarasNarration } from "./larasTts.js";
import { generateElevenLabsNarration } from "./elevenLabsTts.js";

const PROVIDERS = new Set(["arbo", "edge", "gemini", "f5", "laras", "elevenlabs"]);
const withCacheKey = profile => ({ ...profile, cacheKey: JSON.stringify(profile) });

/**
 * Normalize Indonesian narration before it reaches any TTS provider.
 * Only identical reduplication is expanded; other hyphenated compounds stay intact.
 */
export function normalizeTtsText(text) {
  return String(text || "")
    .replace(/\b([\p{L}]+)-\1\b/giu, "$1 $1")
    .replace(/:/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveTtsProvider(defaultProvider = "gemini") {
  const provider = String(process.env.TTS_PROVIDER || defaultProvider).trim().toLowerCase();
  if (!PROVIDERS.has(provider)) {
    throw new Error("TTS_PROVIDER tidak dikenal: " + provider + ". Pilih: " + [...PROVIDERS].join(", "));
  }
  return provider;
}

export function getTtsProfile(defaultProvider = "gemini") {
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
  if (provider === "elevenlabs") return withCacheKey({
    provider, model: process.env.ELEVENLABS_TTS_MODEL || "eleven_v3",
    voice: process.env.ELEVENLABS_VOICE_ID || "m6elNOMAsoqePTs244dg",
    stability: Number(process.env.ELEVENLABS_STABILITY || "0.42"),
    style: Number(process.env.ELEVENLABS_STYLE || "0.35")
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
  const normalizedText = normalizeTtsText(text);
  if (!normalizedText) throw new Error("Teks narasi kosong setelah normalisasi TTS.");
  const profile = getTtsProfile(options.defaultProvider || "gemini");
  let result;
  switch (profile.provider) {
    case "arbo":
      result = await generateArboNarration(normalizedText, audioPath, subtitlePath);
      break;
    case "edge":
      result = await generateEdgeNarration(normalizedText, audioPath, subtitlePath);
      break;
    case "gemini":
      try {
        result = await generateGeminiNarration(normalizedText, audioPath, subtitlePath);
      } catch (geminiError) {
        console.warn("[tts] Gemini TTS gagal: " + geminiError.message + ". Mencoba Laras TTS.");
        try {
          result = await generateLarasNarration(normalizedText, audioPath, subtitlePath);
          result = { ...result, fallbackReason: "gemini_unavailable" };
        } catch (larasError) {
          console.warn("[tts] Laras TTS gagal: " + larasError.message + ". Mencoba ArboTTS Nina.");
          try {
            result = await generateArboNarration(normalizedText, audioPath, subtitlePath);
            result = { ...result, provider: "arbo", fallbackReason: "gemini_and_laras_unavailable" };
          } catch (arboError) {
            console.warn("[tts] ArboTTS Nina gagal: " + arboError.message + ". Beralih ke Edge TTS.");
            result = await generateEdgeNarration(normalizedText, audioPath, subtitlePath);
            result = { ...result, fallbackReason: "gemini_laras_and_arbo_unavailable" };
          }
        }
      }
      break;
    case "f5":
      result = await generateF5Narration(normalizedText, audioPath, subtitlePath);
      break;
    case "elevenlabs":
      try {
        result = await generateElevenLabsNarration(normalizedText, audioPath, subtitlePath);
      } catch (error) {
        console.warn("[tts] ElevenLabs gagal pada percobaan pertama: " + error.message + ". Langsung beralih ke Gemini TTS.");
        try {
          result = await generateGeminiNarration(normalizedText, audioPath, subtitlePath);
          result = { ...result, fallbackReason: "elevenlabs_first_attempt_failed" };
        } catch (geminiError) {
          console.warn("[tts] Gemini TTS gagal: " + geminiError.message + ". Mencoba Laras TTS (prioritas 3).");
          try {
            result = await generateLarasNarration(normalizedText, audioPath, subtitlePath);
            result = { ...result, fallbackReason: "elevenlabs_and_gemini_unavailable" };
          } catch (larasError) {
            console.warn("[tts] Laras TTS gagal: " + larasError.message + ". Mencoba ArboTTS Nina (prioritas 4).");
            try {
              result = await generateArboNarration(normalizedText, audioPath, subtitlePath);
              result = { ...result, provider: "arbo", fallbackReason: "elevenlabs_gemini_and_laras_unavailable" };
            } catch (arboError) {
              console.warn("[tts] ArboTTS Nina gagal: " + arboError.message + ". Beralih ke Edge TTS (prioritas 5).");
              result = await generateEdgeNarration(normalizedText, audioPath, subtitlePath);
              result = { ...result, fallbackReason: "elevenlabs_gemini_laras_and_arbo_unavailable" };
            }
          }
        }
      }
      break;
    case "laras":
      result = await generateLarasNarration(normalizedText, audioPath, subtitlePath);
      break;
    default:
      throw new Error("Provider TTS belum diimplementasikan: " + profile.provider);
  }
  return { ...profile, ...result, provider: result?.provider || profile.provider };
}
