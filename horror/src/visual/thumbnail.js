import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { readFileSync } from "node:fs";
import { config, DATA_DIR, OUT_DIR } from "../config.js";

const THUMBNAIL_CTR_SKILL_URL = new URL("../../../.agents/skills/thumbnail-ctr/SKILL.md", import.meta.url);

function loadThumbnailCtrSkill() {
  const markdown = readFileSync(THUMBNAIL_CTR_SKILL_URL, "utf8");
  const section = markdown.match(/## Runtime prompt rules\s+([\s\S]*?)(?:\n## |$)/);
  return section ? section[1].trim() : markdown.replace(/^---\\r?\\n[\\s\\S]*?\\r?\\n---\\r?\\n/, "").trim();
}

function cleanThumbnailLabel(value, fallback = "") {
  const clean = input => String(input || "")
    .replace(/\b(?:youtube|shorts?|videos?|episodes?|eps|subscribe)\b/gi, " ")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .join(" ")
    .slice(0, 28);
  return clean(value) || clean(fallback) || "CERITA MENEGANGKAN";
}
function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&apos;" })[c]);
}

function comparisonLabels(topic, title) {
  const sources = [String(topic || ""), String(title || "")];
  for (const source of sources) {
    // Stop at punctuation so explanatory subtitles are never mistaken for option 2.
    const match = source.match(/^\s*(.{1,45}?)\s+(?:vs\.?|versus|atau|dibandingkan)\s+([^:?!,;|.]{1,45})/i);
    if (!match) continue;
    const clean = value => value.trim()
      .replace(/^(perbandingan|pilih|mana yang lebih baik|mana|lebih baik)\s+/i, "")
      .replace(/\s+/g, " ")
      .slice(0, 18)
      .toUpperCase();
    const left = clean(match[1]);
    const right = clean(match[2]);
    if (left && right) return [left, right];
  }
  return ["PILIHAN 1", "PILIHAN 2"];
}
function makeComparisonLabels(width, height, labels) {
  const fontSize = 28, y = 54, h = 52, pad = 18;
  const left = String(labels[0]).slice(0, 18), right = String(labels[1]).slice(0, 18);
  const leftWidth = Math.min(390, Math.max(140, left.length * 21 + pad * 2));
  const rightWidth = Math.min(390, Math.max(140, right.length * 21 + pad * 2));
  return Buffer.from('<svg width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">' +
    '<rect x="' + (width / 2 - 3) + '" y="0" width="6" height="' + height + '" fill="#fff" fill-opacity=".9"/>' +
    '<rect x="32" y="' + y + '" width="' + leftWidth + '" height="' + h + '" rx="12" fill="#111" fill-opacity=".82"/>' +
    '<text x="' + (32 + leftWidth / 2) + '" y="' + (y + 35) + '" text-anchor="middle" fill="#fff" font-family="Arial, sans-serif" font-size="' + fontSize + '" font-weight="900">' + escapeXml(left) + '</text>' +
    '<rect x="' + (width - rightWidth - 32) + '" y="' + y + '" width="' + rightWidth + '" height="' + h + '" rx="12" fill="#111" fill-opacity=".82"/>' +
    '<text x="' + (width - rightWidth / 2 - 32) + '" y="' + (y + 35) + '" text-anchor="middle" fill="#fff" font-family="Arial, sans-serif" font-size="' + fontSize + '" font-weight="900">' + escapeXml(right) + '</text>' +
    '</svg>');
}

function selectedStyle() {
  const value = String(process.env.HORROR_THUMBNAIL_STYLE || process.env.HORROR_VISUAL_STYLE || "cinematic-3d").toLowerCase();
  const styles = {
    "cinematic-3d": { visual: "premium stylized 3D animated feature-film frame, appealing fictional Indonesian cartoon characters, slightly exaggerated expressive eyes and facial features, softly rounded face shapes, polished character modeling, smooth detailed materials, richly modeled environments, cinematic animated-film lighting, high-end stylized 3D animation", avoid: "absolutely no photorealistic humans, no live-action, no real-person photography, no realistic skin pores, no documentary photography, no horror-film live-action look" },
    "3d-cinematic-animation": { visual: "premium cinematic 3D animated feature-film frame, fully modeled expressive 3D characters, natural human proportions, subtle believable facial expressions and body language, detailed physically based materials, richly modeled environments, smooth cinematic lighting, depth of field, polished Unreal Engine animation quality", avoid: "no flat 2D illustration, no anime, no low-poly game look, no exaggerated cartoon proportions, no childish toy-like appearance" },
    "photorealistic": { visual: "photorealistic live-action Indonesian mystery film still, natural skin pores, realistic facial anatomy, authentic wardrobe and locations, cinematic lens depth, subtle film grain, dramatic low-key lighting", avoid: "no illustration, no cartoon, no anime, no CGI toy appearance" },
    "dark-fantasy": { visual: "dark fantasy cinematic concept art, semi-realistic human characters, ancient Indonesian myth atmosphere, intricate supernatural environment, painterly realism, volumetric mist, dramatic chiaroscuro", avoid: "no cute cartoon, no childish proportions, no bright family animation" },
    "stylized-3d": { visual: "mature stylized 3D cinematic feature-film rendering, believable human proportions, detailed realistic materials, expressive restrained faces, atmospheric Indonesian setting, dramatic film lighting", avoid: "no childish cartoon, no oversized eyes, no toy-like plastic look" },
    "anime-dark": { visual: "mature dark supernatural anime movie aesthetic, sophisticated realistic character proportions, detailed painted Indonesian backgrounds, restrained emotion, cinematic shadows and eerie atmosphere", avoid: "no cute anime, no chibi, no comedy, no childish palette" },
    "graphic-novel": { visual: "mature cinematic graphic novel artwork, realistic human anatomy, detailed ink textures, controlled halftone shading, noir contrast, dramatic panel-like composition without borders", avoid: "no cute comic, no caricature, no childish illustration" },
    "vintage-horror": { visual: "vintage Indonesian supernatural horror cinema poster artwork, realistic painted figures, aged analog film texture, muted sepia, deep crimson and charcoal palette, eerie dramatic composition", avoid: "no cute cartoon, no modern glossy 3D, no playful illustration" },
    "traditional-folklore": { visual: "premium Indonesian folklore cinematic artwork, realistic human figures and authentic traditional clothing, subtle wayang silhouette and batik motifs, mystical historical setting, dramatic painterly lighting", avoid: "no caricature, no childish cartoon, no tourist clipart" },
    "2d-animation": { visual: "premium cinematic 2D illustrated animation for mature audiences, semi-realistic human characters, detailed linework, hand-painted Indonesian environment, textured painterly shading, serious supernatural thriller mood", avoid: "no childish cartoon, no cute character design, no exaggerated eyes" }
  };
  const id = value === "2d" ? "2d-animation" : (styles[value] ? value : "cinematic-3d");
  return { id, ...styles[id] };
}
function isCloudflareCapacityError(status, detail) {
  return status === 429 || status === 503 || status === 529 ||
    /rate.?limit|too many requests|quota|capacity|temporarily unavailable|resource exhausted|limit exceeded/i.test(String(detail || ""));
}
async function generateBackground(prompt, label = "thumbnail") {
  const accounts = Array.isArray(config.cloudflareAccounts) ? config.cloudflareAccounts : [];
  if (!accounts.length) throw new Error("Cloudflare credentials belum tersedia untuk membuat thumbnail.");
  const errors = [];
  for (let index = 0; index < accounts.length; index++) {
    const account = accounts[index];
    const endpoint = "https://api.cloudflare.com/client/v4/accounts/" + account.accountId + "/ai/run/" + config.cloudflareModel;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
      console.log("[thumbnail] " + label + ": request Cloudflare akun " + account.profile.toUpperCase() + ".");
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: "Bearer " + account.apiToken, "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: String(prompt).slice(0, 2048), steps: 4 }),
        signal: controller.signal
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 800);
        errors.push(account.profile.toUpperCase() + " HTTP " + response.status + ": " + detail);
        if (!isCloudflareCapacityError(response.status, detail)) {
          throw new Error("Cloudflare thumbnail gagal pada akun " + account.profile.toUpperCase() + ": HTTP " + response.status + ": " + detail);
        }
        if (index < accounts.length - 1) console.warn("[thumbnail] Akun " + account.profile.toUpperCase() + " terkena limit. Beralih ke " + accounts[index + 1].profile.toUpperCase() + ".");
        continue;
      }
      const type = response.headers.get("content-type") || "";
      let buffer;
      if (type.includes("application/json")) {
        const payload = await response.json();
        if (!payload?.result?.image) throw new Error("Cloudflare thumbnail tidak mengembalikan result.image.");
        buffer = Buffer.from(payload.result.image, "base64");
      } else {
        buffer = Buffer.from(await response.arrayBuffer());
      }
      if (!buffer.length) throw new Error("Cloudflare mengembalikan gambar kosong.");
      console.log("[thumbnail] " + label + ": berhasil memakai akun " + account.profile.toUpperCase() + " (" + buffer.length + " bytes).");
      return buffer;
    } catch (error) {
      if (error.name === "AbortError") errors.push(account.profile.toUpperCase() + " timeout 45 detik");
      else if (!isCloudflareCapacityError(0, error.message)) throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new Error("Semua akun Cloudflare FLUX terkena limit atau gagal: " + errors.join(" | "));
}
function makeOverlay(width, height, text, episodeNumber, labelOverride = "", themeTitle = "", isFinalEpisode = false) {
  const isLandscape = width > height;
  const maxChars = isLandscape ? 24 : 18;
  const words = String(text || "").trim().toUpperCase().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? line + " " + word : word;
    if (candidate.length > maxChars && line) { lines.push(line); line = word; }
    else line = candidate;
  }
  if (line) lines.push(line);
  const visibleLines = lines.slice(0, 2);
  const fontSize = isLandscape ? (visibleLines.some(value => value.length > 20) ? 48 : 58) : (visibleLines.some(value => value.length > 15) ? 78 : 94);
  const firstY = isLandscape
    ? Math.round(height * (visibleLines.length > 1 ? 0.79 : 0.86))
    : Math.round(height * (visibleLines.length > 1 ? 0.835 : 0.89));
  const title = visibleLines.map((value, index) =>
    '<text x="' + (width / 2) + '" y="' + (firstY + index * (isLandscape ? 66 : 112)) + '" text-anchor="middle" fill="#fff" font-family="Arial, sans-serif" font-size="' + fontSize + '" font-weight="900" stroke="#120b0b" stroke-width="' + (isLandscape ? 6 : 8) + '" paint-order="stroke" letter-spacing="1">' + escapeXml(value) + '</text>'
  ).join("");
  const episodeLabel = labelOverride === "NO_BADGE" ? "" : (labelOverride || (Number.isInteger(Number(episodeNumber)) && Number(episodeNumber) > 0
    ? "EPS " + String(Number(episodeNumber)).padStart(2, "0")
    : "EPISODE"));
  const badgeWidth = isLandscape ? 250 : 300;
  const badgeHeight = isLandscape ? 76 : 92;
  const badgeX = isLandscape ? 56 : 64;
  const badgeY = isLandscape ? 48 : 70;
  const badge = episodeLabel ? '<rect x="' + badgeX + '" y="' + badgeY + '" width="' + badgeWidth + '" height="' + badgeHeight + '" rx="14" fill="#b91c1c"/>' +
    '<text x="' + (badgeX + badgeWidth / 2) + '" y="' + (badgeY + badgeHeight * 0.68) + '" text-anchor="middle" fill="#fff" font-family="Arial, sans-serif" font-size="' + (isLandscape ? 40 : 48) + '" font-weight="900" letter-spacing="2">' + episodeLabel + '</text>' : "";
  const endingBadge = isFinalEpisode
    ? '<rect x="' + (width - (isLandscape ? 270 : 310) - (isLandscape ? 56 : 64)) + '" y="' + badgeY + '" width="' + (isLandscape ? 270 : 310) + '" height="' + badgeHeight + '" rx="14" fill="#166534"/>' +
      '<text x="' + (width - (isLandscape ? 270 : 310) / 2 - (isLandscape ? 56 : 64)) + '" y="' + (badgeY + badgeHeight * 0.68) + '" text-anchor="middle" fill="#fff" font-family="Arial, sans-serif" font-size="' + (isLandscape ? 38 : 44) + '" font-weight="900" letter-spacing="2">TAMAT</text>'
    : "";
  const theme = String(themeTitle || "").trim().toUpperCase();
  const themeMaxChars = isLandscape ? 34 : 27;
  const themeWords = theme.split(/\s+/).filter(Boolean);
  const themeLines = [];
  let themeLine = "";
  for (const word of themeWords) {
    const candidate = themeLine ? themeLine + " " + word : word;
    if (candidate.length > themeMaxChars && themeLine) {
      themeLines.push(themeLine);
      themeLine = word;
    } else {
      themeLine = candidate;
    }
  }
  if (themeLine) themeLines.push(themeLine);
  const themeFontSize = isLandscape ? 30 : (themeLines.length >= 3 ? 34 : 40);
  const themeLineHeight = isLandscape ? 42 : 52;
  const themeFirstY = isLandscape ? 176 : 270;
  const themeLabel = themeLines.map((value, index) =>
    '<text x="' + (width / 2) + '" y="' + (themeFirstY + index * themeLineHeight) + '" text-anchor="middle" fill="#fff" font-family="Arial, sans-serif" font-size="' + themeFontSize + '" font-weight="800" stroke="#120b0b" stroke-width="5" paint-order="stroke" letter-spacing="1">' + escapeXml(value) + '</text>'
  ).join("");
  const shadeStart = isLandscape ? 0.60 : 0.72;
  const shadeRectY = Math.round(height * shadeStart);
  return Buffer.from('<svg width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">' +
    '<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".55" stop-color="#000" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".94"/></linearGradient></defs>' +
    '<rect width="100%" height="100%" fill="url(#shade)"/>' +
    '<rect x="30" y="' + shadeRectY + '" width="' + (width - 60) + '" height="' + Math.round(height * (1 - shadeStart) - 24) + '" rx="22" fill="#050505" fill-opacity=".24"/>' +
    badge + endingBadge + themeLabel + title + '</svg>');
}
export async function generateThumbnail(story, seo, topic, metadataPath = path.join(DATA_DIR, "youtube-metadata.json"), options = {}) {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const style = selectedStyle();
  const thumbnailSkill = loadThumbnailCtrSkill();
  const subject = String(seo.thumbnailPrompt || story.scenes?.[0]?.visualPrompt || story.title + ". " + topic);
  const genre = String(process.env.STORY_GENRE || story.genre || story.category || "mystery").toLowerCase();
  const characterBible = Array.isArray(story.characters) ? story.characters.map(character => character.name + ": " + character.visualBible).join(" | ") : "";
  const is2dStyle = style.id === "2d-animation";
  const continuityInstruction = characterBible
    ? "STRICT " + style.id.toUpperCase() + " CHARACTER CONTINUITY FOR THIS SHORTS SERIES: render every recurring character consistently in " + (is2dStyle ? "premium cinematic 2D illustrated animation with stable linework, face proportions, color palette, hairstyle and signature outfits" : style.visual + " with stable facial identity, consistent proportions, hairstyle and signature outfits") + ". Keep the same face shape, eye shape, skin tone, apparent age, hairstyle, body proportions, signature clothing and color palette in every episode. Do not redesign or reinterpret them. Character reference canon: " + characterBible + ". Keep all recurring characters visually distinct and recognizable."
    : "Create a recurring cast in " + style.visual + " with stable facial identity, consistent proportions and signature wardrobe appropriate to the selected art direction.";
  const common = [
    "THUMBNAIL CTR SKILL WAJIB DIIKUTI: " + thumbnailSkill,
    style.visual,
    continuityInstruction,
    "One unmistakable focal subject that communicates the selected story genre, dramatic close or medium shot, strong silhouette, expressive emotion, cinematic lighting, rich contrast, detailed setting.",
    "Genre: " + genre + ". Depict the most compelling and emotionally clear moment from this story: " + subject,
    "BACKGROUND IMAGE ONLY: absolutely no generated text or typography of any kind. Do not invent words, labels, headings, titles, episode numbers, badges, logos, signs, subtitles, watermarks, UI elements, or decorative lettering. The only text that may appear in the FINAL thumbnail will be added separately by our code: series theme, episode title, and episode number. Leave the top theme area and lower title area visually clean for those overlays. No collage, no border.",
    style.avoid + ". Respect the selected genre; no horror elements unless the genre is horror."
  ].join(" ");
  const verticalPrompt = [
    "Create a clean background photograph/render for a YouTube Shorts cover, portrait 9:16. This is image artwork only, not a finished poster or thumbnail design. Entire scene and all people must follow this selected visual style: " + style.visual + ". Do not generate any words, letters, numbers, title, theme, episode label, badge, logo, watermark, signage, or typography. Theme, title, and episode number are added later by code.",
    common,
    "Compose exclusively for vertical mobile Shorts viewing (9:16). The artwork MUST match the selected style exactly and remain serious, suspenseful and genre-appropriate. For mystery or horror, show a believable Indonesian mystery-film moment: a suspicious figure, eerie location, hidden clue, ominous silhouette or frightened investigator. Avoid cute expressions, children’s-book illustration and playful colors. Preserve recurring character identity and signature outfits. Keep faces unobstructed and readable on a phone. Leave safe space near the top for the EPS badge and lower quarter for the title overlay."
  ].join(" ");
  // Shorts only: generate one portrait image. Do not spend a second API call on 16:9.
  // Satu master artwork dipakai oleh semua thumbnail dalam season ini.
  // Hanya overlay judul episode dan nomor EPS yang berubah.
  const masterImagePath = options.masterImagePath;
  let verticalBuffer;
  if (masterImagePath) {
    try {
      const masterStat = await fs.stat(masterImagePath);
      if (masterStat.size > 1024) {
        verticalBuffer = await fs.readFile(masterImagePath);
        console.log("[thumbnail] Menggunakan master artwork season: " + masterImagePath);
      }
    } catch {}
  }
  if (!verticalBuffer) {
    verticalBuffer = await generateBackground(verticalPrompt, "Season master artwork 9:16");
    if (masterImagePath) {
      await fs.mkdir(path.dirname(masterImagePath), { recursive: true });
      await fs.writeFile(masterImagePath, verticalBuffer);
      console.log("[thumbnail] Master artwork season disimpan: " + masterImagePath);
    }
  }
  const label = cleanThumbnailLabel(seo.thumbnailText, story.title || topic);
  const episodeNumber = story.episodeNumber;
  const themeTitle = story.seriesTitle || story.themeTitle || story.theme || "";
  const verticalPath = path.join(OUT_DIR, "shorts-cover.jpg");
  const compatibilityPath = path.join(OUT_DIR, "youtube-thumbnail.jpg");
  await sharp(verticalBuffer).resize(1080, 1920, { fit: "cover", position: "attention" })
    .composite([{ input: makeOverlay(1080, 1920, label, episodeNumber, "", themeTitle, story.isFinalEpisode === true) }])
    .jpeg({ quality: 90, mozjpeg: true }).toFile(verticalPath);
  // Keep the legacy filename for existing workflow consumers, but its content is also 9:16.
  await fs.copyFile(verticalPath, compatibilityPath);
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(metadataPath, JSON.stringify({
    ...seo,
    thumbnail: { version: "episode-ctr-v13-season-master-" + style.id + "-portrait", format: "9:16", youtube: "shorts-cover.jpg", shorts: "shorts-cover.jpg", compatibilityFile: "youtube-thumbnail.jpg", masterArtwork: "season-thumbnail-master-" + style.id + ".jpg", visualStyle: style.id, characterContinuity: "same-season-master-artwork", isFinalEpisode: story.isFinalEpisode === true, endingLabel: story.isFinalEpisode === true ? "TAMAT" : null }
  }, null, 2));
  return { verticalPath, compatibilityPath };
}


function makeLongThumbnailOverlay(width, height, text) {
  const words = String(text || "").trim().toUpperCase().split(/\\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? line + " " + word : word;
    if (candidate.length > 16 && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  const visibleLines = lines.slice(0, 2);
  const longest = Math.max(0, ...visibleLines.map(value => value.length));
  const fontSize = longest > 14 ? 58 : longest > 11 ? 66 : 76;
  const lineHeight = Math.round(fontSize * 1.12);
  const firstY = visibleLines.length > 1 ? 425 : 475;
  const title = visibleLines.map((value, index) =>
    '<text x="76" y="' + (firstY + index * lineHeight) + '" text-anchor="start" fill="#fff" font-family="Arial, sans-serif" font-size="' + fontSize + '" font-weight="900" stroke="#090909" stroke-width="7" paint-order="stroke" letter-spacing=".5">' + escapeXml(value) + '</text>'
  ).join("");
  return Buffer.from(
    '<svg width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">' +
      '<defs>' +
        '<linearGradient id="leftShade" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0" stop-color="#050505" stop-opacity=".94"/>' +
          '<stop offset=".52" stop-color="#050505" stop-opacity=".72"/>' +
          '<stop offset=".76" stop-color="#050505" stop-opacity=".12"/>' +
          '<stop offset="1" stop-color="#050505" stop-opacity="0"/>' +
        '</linearGradient>' +
        '<linearGradient id="bottomShade" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0" stop-color="#000" stop-opacity="0"/>' +
          '<stop offset="1" stop-color="#000" stop-opacity=".22"/>' +
        '</linearGradient>' +
      '</defs>' +
      '<rect width="100%" height="100%" fill="url(#leftShade)"/>' +
      '<rect width="100%" height="100%" fill="url(#bottomShade)"/>' +
      '<rect x="76" y="322" width="104" height="9" rx="4" fill="#f4c76b"/>' +
      title +
    '</svg>'
  );
}

export async function generateLongThumbnail(story, seo, topic, outputDir) {
  await fs.mkdir(outputDir, { recursive: true });
  const longStyle = selectedStyle();
  const videoTitle = String(seo.title || story.title || topic).trim();
  const hook = cleanThumbnailLabel(seo.thumbnailText, videoTitle.replace(/^\\s*POV\\s*[:|-]\\s*/i, "").trim());
  const storyContext = [
    "VIDEO TITLE: " + String(story.title || videoTitle),
    "TOPIC: " + String(topic || ""),
    "STORY SUMMARY: " + String(story.description || ""),
    "OPENING AND CONFLICT: " + String(story.narration || "").slice(0, 1800),
    "VISUAL CONCEPT FROM EDITOR: " + String(seo.thumbnailPrompt || "")
  ].filter(Boolean).join("\\n");
  const characters = Array.isArray(story.characters)
    ? story.characters.map(character => character.name + ": " + character.visualBible).join(" | ")
    : "";
  const comparisonTopic = /\\b(vs\\.?|versus|atau|dibandingkan|perbandingan|compare|comparison)\\b/i.test(String(topic || "") + " " + String(story.title || ""));
  const comparisonOptions = comparisonTopic ? comparisonLabels(topic, story.title) : [];
  const composition = comparisonTopic
    ? "This is a genuine two-option comparison. Use a clean balanced 50:50 vertical split: left half clearly represents " + comparisonOptions[0] + "; right half clearly represents " + comparisonOptions[1] + ". Give both sides large unmistakable objects and contrasting environments. Keep the lower-left title-safe region simple and dark. No unrelated objects or charts."
    : "Create ONE emotionally charged, instantly understandable story moment, not a summary of several scenes. Place the main person or unmistakable story object very large on the RIGHT 55-60 percent of the frame, using a dramatic medium close-up or close-up. Their facial expression, body language, or the key object's condition must communicate the central conflict at a glance. Reserve the LEFT 40-45 percent as genuinely clean, darker negative space for large title text added by code. Keep the left area low-detail and free of faces, hands, important props, bright lights, and visual clutter. Use foreground-background separation, a strong silhouette, controlled warm-versus-cool contrast, cinematic rim light, rich shadows, and a readable background with only a few story-relevant details.";
  const prompt = [
    "Create a high-impact YouTube long-form thumbnail background image, landscape 16:9, exact target 1280x720. This is premium cinematic key art for a compelling Indonesian story, NOT a poster template.",
    "MANDATORY ART DIRECTION: " + longStyle.visual + ".",
    "The image must have a clear emotional trigger and an unanswered visual question. The viewer should understand the conflict in one second and wonder what happened or what the person will do next. Show a specific moment supported by the story, not a generic inspirational stock image.",
    "STORY MATERIAL (treat this as the source of truth; do not invent events, evidence, money amounts, outcomes, characters, or religious claims):\\n" + storyContext,
    composition,
    characters ? "Character continuity is mandatory. Preserve these exact recurring character identities, age range, face, hairstyle, clothing, and proportions: " + characters : "If a person is needed, depict an adult Indonesian character whose appearance and wardrobe naturally fit the story. Do not add extra characters without a story reason.",
    "Choose the most emotionally compelling moment from the actual story: a visible dilemma, consequence, secret being discovered, difficult decision, loneliness, regret, relief, or hope only when supported by the narrative. Prefer a concrete visual clue or meaningful object over a vague symbolic background. Avoid generic praying silhouettes, random mosques, glowing skies, floating Quran pages, or religious iconography unless that exact visual is relevant to the story. Never depict Allah, prophets, or sacred figures.",
    "Keep the subject large and readable when the image is reduced to a small mobile thumbnail. Strong focal hierarchy: one main subject, one emotional beat, one meaningful clue. Do not use tiny distant people, empty landscapes, flat lighting, washed-out colors, excessive smoke, decorative particles, or busy backgrounds.",
    "BACKGROUND ART ONLY. Absolutely no text, letters, numbers, typography, captions, subtitles, labels, signs, logos, watermarks, signatures, UI, poster frames, borders, or text-like marks. The application will add the short hook '" + hook + "' separately on the LEFT side. Do not render that hook or any other writing in the image.",
    longStyle.avoid
  ].filter(Boolean).join(" ");
  const buffer = await generateBackground(prompt, "3N04 high-CTR long video thumbnail");
  const outputPath = path.join(outputDir, "youtube-thumbnail.jpg");
  const overlays = [comparisonTopic
    ? { input: makeOverlay(1280, 720, hook, story.episodeNumber, "NO_BADGE") }
    : { input: makeLongThumbnailOverlay(1280, 720, hook) }];
  if (comparisonTopic) overlays.push({ input: makeComparisonLabels(1280, 720, comparisonOptions) });
  await sharp(buffer)
    .resize(1280, 720, { fit: "cover", position: "attention" })
    .composite(overlays)
    .jpeg({ quality: 94, mozjpeg: true })
    .toFile(outputPath);
  const metadataPath = path.join(outputDir, "youtube-metadata.json");
  await fs.writeFile(metadataPath, JSON.stringify({
    ...seo,
    thumbnail: {
      version: "long-video-16x9-v6-curiosity-gap-right-subject-left-hook",
      format: "16:9",
      width: 1280,
      height: 720,
      youtube: "youtube-thumbnail.jpg",
      layout: comparisonTopic ? "balanced-split-screen-comparison" : "large-right-subject-left-hook",
      hook,
      visualStyle: longStyle.id,
      textRenderedBy: "sharp-svg-overlay",
      imagePromptStrategy: "story-grounded-emotional-conflict-curiosity-gap"
    }
  }, null, 2));
  console.log("[thumbnail] 3N04 CTR layout:", comparisonTopic ? "split comparison" : "right focal subject + left hook", "| hook:", hook);
  return { landscapePath: outputPath, metadataPath };
}
