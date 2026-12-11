import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { config, ASSETS_DIR } from "../config.js";

const IMAGE_SKILL_URL = new URL("../../../.agents/skills/image-generation/SKILL.md", import.meta.url);

function loadImageRuntimeRules() {
  const skill = readFileSync(IMAGE_SKILL_URL, "utf8");
  const section = skill.match(/## Runtime prompt rules\s+([\s\S]*?)(?:\n## |$)/);
  if (!section?.[1]) throw new Error("Runtime prompt rules tidak ditemukan pada Image Generation Skill.");
  return section[1].replace(/\s+/g, " ").trim();
}

const IMAGE_RUNTIME_RULES = loadImageRuntimeRules();

const VISUAL_STYLES = {
  "2d-animation": "beautiful cinematic 2D animated story illustration, warm Indonesian slice-of-life storybook aesthetic, expressive stylized cartoon characters with natural proportions, clean delicate linework, hand-painted digital backgrounds, soft painterly shading, rich warm golden-hour colors, detailed village and suburban environments, charming but emotionally mature character acting, cohesive animated film art direction, polished high-quality 2D animation still. Clearly illustrated and animated, NOT photorealistic, NOT live action, NOT 3D CGI",
  "cinematic-3d": "stylized 3D animated feature-film aesthetic, appealing cartoon-like Indonesian characters, slightly exaggerated expressive eyes and facial features, softly rounded face shapes, smooth detailed 3D materials, polished animated character design, richly modeled environments, cinematic composition, dramatic but warm animated-film lighting, high-end family-friendly 3D animation quality. Clearly animated fictional characters, NOT real people, NOT photorealistic, NOT live action, NOT realistic human photography",
  "3d-cinematic-animation": "premium cinematic 3D animated feature-film style, fully modeled expressive 3D characters and environments, natural human proportions, subtle character acting and gestures, physically based materials, detailed textures, smooth cinematic lighting, depth of field, polished Unreal Engine animation quality",
  "photorealistic": "photorealistic live-action film still, natural human anatomy, authentic skin and fabric texture, real-world lens behavior, documentary-level environmental detail, cinematic color grading",
  "dark-fantasy": "dark fantasy concept art, semi-realistic characters, ancient mythic atmosphere, intricate environments, atmospheric fog, dramatic chiaroscuro, painterly realism",
  "stylized-3d": "high-end stylized 3D feature animation for mature audiences, detailed realistic materials, restrained proportions, expressive but believable faces, cinematic lighting, not childish",
  "anime-dark": "mature dark supernatural anime film aesthetic, sophisticated character design, detailed painted backgrounds, dramatic shadows, restrained expressions, cinematic composition",
  "graphic-novel": "mature cinematic graphic novel illustration, realistic anatomy, textured ink linework, controlled halftone accents, dramatic noir shadows, premium comic-book rendering",
  "vintage-horror": "vintage Indonesian supernatural horror film poster aesthetic, aged film grain, muted sepia and deep crimson palette, realistic painted figures, eerie analog atmosphere",
  "traditional-folklore": "premium Indonesian folklore visual art, refined wayang and batik-inspired motifs integrated into realistic cinematic environments, intricate traditional patterns, solemn mystical atmosphere"
};
function buildCharacterContinuityPrompt(prompt, characters = []) {
  const source = String(prompt || "").trim();
  const lower = source.toLowerCase();
  const matched = characters.filter(character => {
    const name = String(character.name || "").trim().toLowerCase();
    return name && (lower.includes(name) || lower.includes(String(character.visualBible || "").trim().toLowerCase()));
  });
  if (!matched.length) return source;
  const canon = matched.map(character =>
    String(character.name || "Recurring character") + " (FIXED CHARACTER DESIGN): " + String(character.visualBible || "").trim()
  ).filter(item => !item.endsWith(":")).join(". ");
  return source + ". CHARACTER CONTINUITY LOCK — follow exactly; do not redesign or reinterpret: " + canon +
    ". The same recurring character must retain the identical face shape, apparent age, skin tone, hairstyle, hair length, body proportions, signature outfit, clothing colors and accessories in every appearance. Only pose, facial expression and camera angle may change when the story beat requires it. Do not create a lookalike or alternate costume.";
}
function buildVisualPrompt(prompt, aspectRatio = "9:16") {
  const selectedStyle = (process.env.HORROR_VISUAL_STYLE || "cinematic-3d").toLowerCase();
  const styleKey = selectedStyle === "2d" ? "2d-animation" : selectedStyle;
  const style = VISUAL_STYLES[styleKey] || VISUAL_STYLES["cinematic-3d"];
  const genre = String(process.env.STORY_GENRE || "mystery").toLowerCase();
  const moodByGenre = {
    horror: "suspenseful unsettling atmosphere, eerie shadows, mysterious tension",
    mystery: "intriguing investigative atmosphere, clues, layered mystery",
    islamic: "respectful warm spiritual atmosphere, modest clothing, peaceful cinematic lighting",
    inspirational: "hopeful emotional atmosphere, human resilience, uplifting cinematic lighting",
    drama: "emotionally expressive stylized animated storytelling, relatable everyday locations, warm character-driven cinematic atmosphere",
    history: "period-appropriate historical setting, authentic clothing and architecture",
    adventure: "dynamic adventurous atmosphere, exploration, scale and discovery",
    fantasy: "immersive imaginative world, magical atmosphere, original fantasy design",
    education: "clear informative visual storytelling, accurate and approachable setting"
  };
  const mood = moodByGenre[genre] || "genre-appropriate cinematic visual storytelling";
  const orientation = aspectRatio === "16:9" ? "Landscape horizontal 16:9 cinematic composition for standard YouTube video" : "Portrait vertical 9:16 composition for mobile video";
  const styleGuard = styleKey === "cinematic-3d" ? " Strong stylized animation art direction in every scene: visibly animated 3D cartoon characters, expressive designed faces, slightly exaggerated proportions; absolutely avoid photorealistic humans, live-action appearance, real-person skin pores or documentary photography." : styleKey === "2d-animation" ? " Maintain a consistent 2D illustrated animation look in every scene: visible clean linework, hand-painted backgrounds, expressive drawn characters, soft painterly shading, warm storybook color palette. Never switch to 3D CGI, photorealism or live action." : "";
  const continuityLock = " SERIES-WIDE VISUAL BIBLE: every scene belongs to the same premium 3D animated feature film. Keep one unified character-design language, consistent facial stylization, natural but slightly stylized human proportions, consistent material quality, coherent environment detail, and the same cinematic color-grading pipeline. Use rich but controlled colors, soft realistic global illumination, motivated key lighting, gentle rim light, dimensional shadows, subtle depth of field, and polished high-end 3D CGI rendering. This is stylized 3D animation, not live action, not photography, not 2D illustration, not anime, not low-poly game art.";
  const suffix = ". " + IMAGE_RUNTIME_RULES + ". " + style + styleGuard + continuityLock + ". " + mood + ". " + orientation + ". One scene, one decisive story moment, one clear focal subject. No text, captions, letters, numbers, logos, watermarks, UI, collage or split panels.";
  const base = String(prompt || "A cinematic scene with a clear central subject").trim();
  // Keep story-specific action and character details first; reserve prompt space for the shared visual bible.
  return base.slice(0, Math.max(1, 2048 - suffix.length)) + suffix;
}
async function saveCloudflareImage(response, destination) {
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 1200);
    throw new Error("Cloudflare HTTP " + response.status + (detail ? ": " + detail : ""));
  }
  const type = response.headers.get("content-type") || "";
  if (type.includes("application/json")) {
    const payload = await response.json();
    const encoded = payload?.result?.image;
    if (!encoded) throw new Error("Cloudflare response tidak berisi result.image: " + JSON.stringify(payload).slice(0, 800));
    await fs.writeFile(destination, Buffer.from(encoded, "base64"));
  } else {
    await fs.writeFile(destination, Buffer.from(await response.arrayBuffer()));
  }
}

function isNsfwPromptRejection(status, body) {
  return status === 400 && /Input prompt contains NSFW content|code"?\s*:\s*8007/i.test(String(body || ""));
}
function safeRewritePrompt(aspectRatio = "9:16", attempt = 1) {
  const selectedStyle = (process.env.HORROR_VISUAL_STYLE || "cinematic-3d").toLowerCase();
  const styleKey = selectedStyle === "2d" ? "2d-animation" : selectedStyle;
  const style = VISUAL_STYLES[styleKey] || VISUAL_STYLES["cinematic-3d"];
  const orientation = aspectRatio === "16:9"
    ? "Wide landscape 16:9 composition for a YouTube film"
    : "Vertical 9:16 composition for a mobile film";
  const subject = attempt === 1
    ? "A fictional adult Indonesian character, fully clothed in ordinary modest everyday clothing, showing a thoughtful concerned expression in a familiar everyday setting. Use a clear medium-wide camera shot and a simple readable action."
    : "A peaceful cinematic establishing shot of a modest Indonesian home interior, warm practical lighting, a table, chair and window, carefully composed environment, no people.";
  return subject + " " + style + ". Polished animated film composition, expressive storytelling through pose and environment, balanced cinematic lighting, detailed 3D materials. " + orientation + ". Family-friendly, non-graphic, ordinary everyday scene. No lettering, captions, logos or watermark.";
}
function isCloudflareCapacityError(status, detail) {
  return status === 429 || status === 503 || status === 529 ||
    /rate.?limit|too many requests|quota|capacity|temporarily unavailable|resource exhausted|limit exceeded/i.test(String(detail || ""));
}
async function requestCloudflareImage(account, prompt) {
  const endpoint = "https://api.cloudflare.com/client/v4/accounts/" + account.accountId + "/ai/run/" + config.cloudflareModel;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: "Bearer " + account.apiToken, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, steps: 4 })
  });
  if (!response.ok) return { response, detail: (await response.text()).slice(0, 1200) };
  return { response, detail: "" };
}
export async function cloudflareImage(prompt, destination, aspectRatio = "9:16") {
  const accounts = Array.isArray(config.cloudflareAccounts) ? config.cloudflareAccounts : [];
  if (!accounts.length) throw new Error("Cloudflare credentials belum tersedia. Isi CF_ACCOUNT_ID/CF_API_TOKEN atau secret profile V2-V4.");
  const accountErrors = [];
  for (let accountIndex = 0; accountIndex < accounts.length; accountIndex++) {
    const account = accounts[accountIndex];
    const endpointLabel = account.profile.toUpperCase();
    let result = await requestCloudflareImage(account, buildVisualPrompt(prompt, aspectRatio));
    if (!result.response.ok && isNsfwPromptRejection(result.response.status, result.detail)) {
      console.warn("[visual] Prompt ditolak filter keamanan Cloudflare (8007) pada " + endpointLabel + ". Menulis ulang prompt aman...");
      result = await requestCloudflareImage(account, safeRewritePrompt(aspectRatio, 1));
      if (!result.response.ok && isNsfwPromptRejection(result.response.status, result.detail)) {
        result = await requestCloudflareImage(account, safeRewritePrompt(aspectRatio, 2));
      }
    }
    if (result.response.ok) {
      await saveCloudflareImage(result.response, destination);
      console.log("[visual] Berhasil memakai akun Cloudflare " + endpointLabel + ".");
      return {
        provider: "cloudflare-workers-ai",
        accountProfile: account.profile,
        model: config.cloudflareModel,
        visualStyle: (process.env.HORROR_VISUAL_STYLE || "cinematic-3d").toLowerCase() === "2d" ? "2d-animation" : (process.env.HORROR_VISUAL_STYLE || "cinematic-3d").toLowerCase(),
        genre: process.env.STORY_GENRE || "mystery",
        sourceUrl: null,
        fileName: path.basename(destination)
      };
    }
    const message = "Cloudflare " + endpointLabel + " HTTP " + result.response.status + (result.detail ? ": " + result.detail : "");
    accountErrors.push(message);
    if (!isCloudflareCapacityError(result.response.status, result.detail)) {
      throw new Error(message);
    }
    if (accountIndex < accounts.length - 1) {
      console.warn("[visual] Akun " + endpointLabel + " terkena rate limit/kapasitas. Beralih ke " + accounts[accountIndex + 1].profile.toUpperCase() + "...");
    }
  }
  throw new Error("Semua akun Cloudflare FLUX terkena limit atau gagal: " + accountErrors.join(" | "));
}

export async function pixabayImage(query, destination, aspectRatio = "9:16") {
  if (!config.pixabayApiKey) throw new Error("PIXABAY_API_KEY belum tersedia.");
  const params = new URLSearchParams({
    key: config.pixabayApiKey, q: query, image_type: "photo",
    orientation: aspectRatio === "16:9" ? "horizontal" : "vertical", safesearch: "true", per_page: "30"
  });
  const response = await fetch("https://pixabay.com/api/?" + params);
  if (!response.ok) throw new Error("Pixabay HTTP " + response.status);
  const data = await response.json();
  const item = data.hits?.[0];
  if (!item) throw new Error("Pixabay tidak menemukan gambar.");
  const imageResponse = await fetch(item.largeImageURL || item.webformatURL);
  if (!imageResponse.ok) throw new Error("Gagal mengunduh gambar Pixabay.");
  await fs.writeFile(destination, Buffer.from(await imageResponse.arrayBuffer()));
  return { provider: "pixabay", sourceUrl: item.pageURL, creator: item.user || null, fileName: path.basename(destination) };
}

export async function pexelsImage(query, destination, aspectRatio = "9:16") {
  if (!config.pexelsApiKey) throw new Error("Pexels nonaktif: PEXELS_API_KEY belum tersedia.");
  const params = new URLSearchParams({ query, orientation: aspectRatio === "16:9" ? "landscape" : "portrait", per_page: "20" });
  const response = await fetch("https://api.pexels.com/v1/search?" + params, {
    headers: { Authorization: config.pexelsApiKey }
  });
  if (!response.ok) throw new Error("Pexels HTTP " + response.status);
  const data = await response.json();
  const item = data.photos?.[0];
  if (!item) throw new Error("Pexels tidak menemukan foto.");
  const imageResponse = await fetch(item.src?.large2x || item.src?.large);
  if (!imageResponse.ok) throw new Error("Gagal mengunduh foto Pexels.");
  await fs.writeFile(destination, Buffer.from(await imageResponse.arrayBuffer()));
  return { provider: "pexels", sourceUrl: item.url, creator: item.photographer || null, fileName: path.basename(destination) };
}

export async function getSceneImage(scene, index, destinationDir = ASSETS_DIR, characters = [], options = {}) {
  const aspectRatio = options.aspectRatio === "16:9" ? "16:9" : "9:16";
  await fs.mkdir(destinationDir, { recursive: true });
  const stem = "scene-" + String(index + 1).padStart(3, "0");
  const prompt = buildCharacterContinuityPrompt(scene.visualPrompt || scene.narration || "Misty Indonesian forest at night", characters);
  const query = scene.searchQuery || "Indonesian misty forest cinematic";
  const strictStyle = (process.env.HORROR_STRICT_VISUAL_STYLE || "").toLowerCase() === "true";
  const cloudflareProvider = () => cloudflareImage(prompt, path.join(destinationDir, stem + ".jpg"), aspectRatio);
  const providers = strictStyle
    ? [cloudflareProvider]
    : [
        cloudflareProvider,
        () => pixabayImage(query, path.join(destinationDir, stem + ".jpg"), aspectRatio),
        () => pexelsImage(query, path.join(destinationDir, stem + "-pexels.jpg"), aspectRatio)
      ];
  const errors = [];
  for (const provider of providers) {
    try {
      const result = await provider();
      return { ...result, localPath: path.join(destinationDir, result.fileName) };
    } catch (error) {
      errors.push(error.message);
      console.warn("[visual] " + error.message);
    }
  }
  if (strictStyle) {
    throw new Error("FLUX gagal membuat visual sesuai style " + (process.env.HORROR_VISUAL_STYLE || "cinematic-3d") + " pada scene " + (index + 1) + ". Fallback foto stok dinonaktifkan agar style serial tetap konsisten. " + errors.join(" | "));
  }
  throw new Error("Semua provider visual gagal pada scene " + (index + 1) + ": " + errors.join(" | "));
}
