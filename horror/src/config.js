import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..");
export const PUBLIC_DIR = path.join(ROOT, "public");
export const ASSETS_DIR = path.join(PUBLIC_DIR, "assets");
export const AUDIO_DIR = path.join(PUBLIC_DIR, "audio");
export const DATA_DIR = path.join(ROOT, "data");
export const OUT_DIR = path.join(ROOT, "out");
// Long Video memakai namespace aset/data/output sendiri agar tidak menyentuh Shorts.
const LONG_CHANNEL_SUFFIX = String(process.env.TARGET_CHANNEL || "3N").toUpperCase() === "RC" ? "RC" : "3N";
export const LONG_PUBLIC_DIR = path.join(PUBLIC_DIR, LONG_CHANNEL_SUFFIX === "RC" ? "long-video-rc" : "long-video");
export const LONG_ASSETS_DIR = path.join(LONG_PUBLIC_DIR, "assets");
export const LONG_AUDIO_DIR = path.join(LONG_PUBLIC_DIR, "audio");
export const LONG_DATA_DIR = path.join(DATA_DIR, LONG_CHANNEL_SUFFIX === "RC" ? "long-video-rc" : "long-video");
export const LONG_OUT_DIR = path.join(ROOT, LONG_CHANNEL_SUFFIX === "RC" ? "long-out-rc" : "long-out");
export const CHANNEL_NAME = process.env.YOUTUBE_CHANNEL_NAME || "Ruang Cerita Indonesia";
export const config = {
  geminiApiKey: process.env.GEMINI_API_KEY,
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash",
  geminiTtsModel: process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-lite-tts",
  geminiTtsVoice: process.env.GEMINI_TTS_VOICE || "Fenrir",
  geminiFallbackModels: (process.env.GEMINI_FALLBACK_MODELS || "gemini-2.5-flash").split(",").map(model => model.trim()).filter(Boolean),
  cloudflareAccountId: process.env.CF_ACCOUNT_ID,
  cloudflareApiToken: process.env.CF_API_TOKEN,
  cloudflareAccounts: [
    { profile: "default", accountId: process.env.CF_ACCOUNT_ID, apiToken: process.env.CF_API_TOKEN },
    { profile: "v1", accountId: process.env.CF_ACCOUNT_ID_V1, apiToken: process.env.CF_API_TOKEN_V1 },
    { profile: "v2", accountId: process.env.CF_ACCOUNT_ID_V2, apiToken: process.env.CF_API_TOKEN_V2 },
    { profile: "v3", accountId: process.env.CF_ACCOUNT_ID_V3, apiToken: process.env.CF_API_TOKEN_V3 },
    { profile: "v4", accountId: process.env.CF_ACCOUNT_ID_V4, apiToken: process.env.CF_API_TOKEN_V4 }
  ].filter((account, index, all) => account.accountId && account.apiToken &&
    all.findIndex(candidate => candidate.accountId === account.accountId) === index),
  cloudflareModel: process.env.CF_IMAGE_MODEL || "@cf/black-forest-labs/flux-1-schnell",
  pixabayApiKey: process.env.PIXABAY_API_KEY,
  pexelsApiKey: process.env.PEXELS_API_KEY,
  edgeVoice: process.env.EDGE_TTS_VOICE || "id-ID-ArdiNeural",
  edgeRate: process.env.EDGE_TTS_RATE || "-8%",
  edgePitch: process.env.EDGE_TTS_PITCH || "-5Hz"
};
