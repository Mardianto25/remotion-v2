import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import sharp from 'sharp';

dotenv.config();

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const OUTPUT_DIR = path.join(ROOT, 'out', 'youtube-agent');
const TRANSCRIPT_PATH = path.join(PUBLIC_DIR, 'transcript.txt');
const SUBTITLES_PATH = path.join(PUBLIC_DIR, 'subtitles.json');
const THUMBNAIL_PATH = path.join(PUBLIC_DIR, 'youtube-thumbnail.jpg');
const MODEL = process.env.YOUTUBE_AGENT_GEMINI_MODEL || process.env.GEMINI_MODEL || 'gemini-2.5-flash';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

function parseJson(text) {
  const cleaned = String(text || '')
    .trim()
    .replace(/^\`\`\`json\s*/i, '')
    .replace(/^\`\`\`\s*/i, '')
    .replace(/\s*\`\`\`$/, '');
  return JSON.parse(cleaned);
}

function escapeXml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapText(value, maxChars = 17) {
  const words = String(value || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

function createHeadlineSvg(headline) {
  const lines = wrapText(headline, 17);
  const fontSize = lines.some(line => line.length > 15) ? 88 : 104;
  const lineHeight = fontSize * 1.18;
  const startY = 1430 - (lines.length * lineHeight) / 2;
  const text = lines.map((line, index) => `
    <text x="540" y="${startY + index * lineHeight}" text-anchor="middle"
      fill="${index === lines.length - 1 ? '#FFD76A' : '#FFFFFF'}"
      font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}"
      font-weight="900" stroke="#000000" stroke-width="6" paint-order="stroke">
      ${escapeXml(line)}
    </text>`).join('');
  return `<svg width="1080" height="1920" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#000" stop-opacity="0"/>
      <stop offset="48%" stop-color="#000" stop-opacity=".15"/>
      <stop offset="100%" stop-color="#000" stop-opacity=".88"/>
    </linearGradient></defs>
    <rect width="1080" height="1920" fill="url(#shade)"/>
    ${text}
  </svg>`;
}

async function generatePackage(transcript, subtitles) {
  const prompt = `
You are a YouTube Shorts packaging and SEO strategist. Analyze the Indonesian transcript below.
The source audio is ORIGINAL and MUST remain unchanged. Do not rewrite, paraphrase, or suggest replacing the spoken narration.
Create packaging only: titles, description, search queries, tags, and a thumbnail concept.

Rules inspired by yt-package and yt-seo:
- Produce exactly 10 title candidates in Indonesian, concise and truthful.
- Select the best 3 and explain briefly why each is strong.
- Keep each title under 60 characters where practical; avoid clickbait and unsupported claims.
- Thumbnail headline: maximum 3 words, must complement rather than repeat the title.
- Thumbnail brief must specify subject, setting, composition, lighting, color palette, emotional tone, and what must NOT appear.
- Do not depict or imitate the speaker's face/likeness. Use symbolic or contextual imagery unless explicit rights/permission are supplied.
- Description: the first two lines must clearly state the subject and target search intent. Then add a concise useful summary and a natural call to action.
- Return 3 target search queries and up to 15 relevant tags. Tags are secondary to title/description.
- Never invent religious quotations, hadith, Quran references, facts, names, or claims not supported by the transcript.
- Preserve the meaning and religious context.
- Do not mention AI, Gemini, automation, or production tools.
- Return ONLY valid JSON matching this shape:
{
  "titleCandidates": [{"title":"...","reason":"..."}],
  "recommendedTitles": ["...","...","..."],
  "selectedTitle": "...",
  "description": "...",
  "targetQueries": ["...","...","..."],
  "tags": ["..."],
  "thumbnail": {
    "headline": "...",
    "visualPrompt": "...",
    "composition": "...",
    "colorPalette": "...",
    "emotionalTone": "...",
    "avoid": ["..."]
  }
}

TRANSCRIPT:
${transcript.slice(0, 24000)}
`;

  const response = await ai.models.generateContent({ model: MODEL, contents: prompt });
  const data = parseJson(response.text);

  if (!Array.isArray(data.titleCandidates) || data.titleCandidates.length < 3) {
    throw new Error('YouTube Agent: minimal 3 kandidat judul wajib tersedia.');
  }
  if (!Array.isArray(data.recommendedTitles) || !data.selectedTitle || !data.description) {
    throw new Error('YouTube Agent: metadata judul/deskripsi tidak lengkap.');
  }
  if (!data.thumbnail?.headline || !data.thumbnail?.visualPrompt) {
    throw new Error('YouTube Agent: thumbnail brief tidak lengkap.');
  }

  data.thumbnail.headline = String(data.thumbnail.headline).trim().split(/\s+/).slice(0, 3).join(' ');
  data.tags = Array.isArray(data.tags) ? data.tags.slice(0, 15) : [];
  data.targetQueries = Array.isArray(data.targetQueries) ? data.targetQueries.slice(0, 3) : [];
  data.sourceAudio = 'original-unchanged';
  data.generatedAt = new Date().toISOString();
  data.subtitleSegmentCount = Array.isArray(subtitles) ? subtitles.length : null;
  return data;
}

async function generateThumbnail(thumbnailBrief) {
  const accountId = process.env.CF_ACCOUNT_ID;
  const apiToken = process.env.CF_API_TOKEN;
  if (!accountId || !apiToken) {
    console.warn('[Thumbnail] CF credentials belum ada. Brief disimpan; gambar belum dibuat.');
    return false;
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`;
  const prompt = `
Create a premium vertical 9:16 YouTube Shorts thumbnail background.
Visual concept: ${thumbnailBrief.visualPrompt}
Composition: ${thumbnailBrief.composition || 'One clear focal point, readable silhouette, uncluttered lower third.'}
Color palette: ${thumbnailBrief.colorPalette || 'Cinematic and harmonious.'}
Emotional tone: ${thumbnailBrief.emotionalTone || 'Reflective and sincere.'}
Avoid: ${(thumbnailBrief.avoid || []).join('; ')}.
No text, letters, logos, watermarks, or UI. Do not depict the speaker or imitate any real person's likeness.
Respect Islamic context. Never depict Allah or prophets. No invented Quranic calligraphy or religious quotations.
`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, steps: 4 }),
    signal: AbortSignal.timeout(120000)
  });
  const bodyText = await response.text();
  let result;
  try { result = JSON.parse(bodyText); }
  catch { throw new Error(`Cloudflare FLUX response bukan JSON (HTTP ${response.status}).`); }
  if (!response.ok || !result.success || !result.result?.image) {
    throw new Error(`Cloudflare FLUX gagal: ${JSON.stringify(result.errors || result).slice(0, 800)}`);
  }

  const imageBuffer = Buffer.from(result.result.image, 'base64');
  if (!imageBuffer.length) throw new Error('Cloudflare FLUX menghasilkan gambar kosong.');

  const background = await sharp(imageBuffer).rotate().resize(1080, 1920, {
    fit: 'cover', position: 'centre'
  }).jpeg({ quality: 94 }).toBuffer();

  await sharp(background)
    .composite([{ input: Buffer.from(createHeadlineSvg(thumbnailBrief.headline)), top: 0, left: 0 }])
    .jpeg({ quality: 94, mozjpeg: true })
    .toFile(THUMBNAIL_PATH);

  return true;
}

async function main() {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY belum dikonfigurasi.');
  if (!fs.existsSync(TRANSCRIPT_PATH)) throw new Error('public/transcript.txt tidak ditemukan. Jalankan pipeline Instagram terlebih dahulu.');
  const transcript = fs.readFileSync(TRANSCRIPT_PATH, 'utf8').trim();
  if (!transcript) throw new Error('public/transcript.txt kosong.');

  const subtitles = fs.existsSync(SUBTITLES_PATH)
    ? JSON.parse(fs.readFileSync(SUBTITLES_PATH, 'utf8'))
    : [];

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  console.log('[YouTube Agent] Membuat title, SEO, dan thumbnail brief...');
  const data = await generatePackage(transcript, subtitles);

  fs.writeFileSync(path.join(OUTPUT_DIR, 'metadata.json'), JSON.stringify({
    titleCandidates: data.titleCandidates,
    recommendedTitles: data.recommendedTitles,
    selectedTitle: data.selectedTitle,
    description: data.description,
    targetQueries: data.targetQueries,
    tags: data.tags,
    sourceAudio: data.sourceAudio,
    generatedAt: data.generatedAt,
    subtitleSegmentCount: data.subtitleSegmentCount
  }, null, 2));

  fs.writeFileSync(path.join(OUTPUT_DIR, 'thumbnail-brief.json'), JSON.stringify(data.thumbnail, null, 2));
  fs.writeFileSync(path.join(OUTPUT_DIR, 'review.md'), `# YouTube package review

> Audio source: original, unchanged. Metadata is a draft and requires human approval.

## Recommended titles
${data.recommendedTitles.map((title, index) => `${index + 1}. ${title}`).join('\n')}

## Selected title
${data.selectedTitle}

## Description
${data.description}

## Target queries
${data.targetQueries.map(item => `- ${item}`).join('\n')}

## Tags
${data.tags.map(item => `- ${item}`).join('\n')}

## Thumbnail headline
${data.thumbnail.headline}

## Thumbnail visual brief
${data.thumbnail.visualPrompt}

## Composition
${data.thumbnail.composition || ''}

## Review checklist
- [ ] Judul sesuai isi audio original
- [ ] Deskripsi tidak menambahkan klaim/rujukan yang tidak ada
- [ ] Tags dan search queries relevan
- [ ] Thumbnail tidak meniru wajah pembicara
- [ ] Thumbnail sudah ditinjau sebelum digunakan
- [ ] Subtitle sudah diperiksa terhadap audio
`);

  const thumbnailCreated = await generateThumbnail(data.thumbnail);
  console.log('[YouTube Agent] Metadata:', path.join(OUTPUT_DIR, 'metadata.json'));
  console.log('[YouTube Agent] Thumbnail brief:', path.join(OUTPUT_DIR, 'thumbnail-brief.json'));
  console.log('[YouTube Agent] Thumbnail image:', thumbnailCreated ? THUMBNAIL_PATH : 'belum dibuat (cek CF credentials)');
  console.log('[YouTube Agent] Tidak ada upload/publish otomatis.');
}

main().catch(error => {
  console.error('[YouTube Agent Package Error]', error);
  process.exit(1);
});
