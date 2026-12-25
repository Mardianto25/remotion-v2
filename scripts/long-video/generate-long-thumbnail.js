import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const dir = path.resolve('out/long-video');
const info = JSON.parse(fs.readFileSync(path.join(dir, 'source-info.json'), 'utf8'));
const sourceVideo = path.join(dir, 'source.mp4');
const output = path.join(dir, 'thumbnail.jpg');
const backgroundPath = path.join(dir, 'thumbnail-background.jpg');
const titlePath = path.join(dir, 'thumbnail-title.txt');
const geminiKey = process.env.GEMINI_API_KEY;
const cfAccount = process.env.CF_ACCOUNT_ID;
const cfToken = process.env.CF_API_TOKEN;
const visualStyle = info.visualStyle || 'cinematic-3d';

function clean(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function fallbackHeadline(value) {
  const words = clean(value).replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);
  return words.slice(0, 6).join(' ').toUpperCase() || 'VIDEO PILIHAN HARI INI';
}

async function generateHeadline() {
  if (!geminiKey) return fallbackHeadline(info.originalTitle);
  const prompt = [
    'Buat SATU headline thumbnail YouTube berbahasa Indonesia.',
    'Maksimal 6 kata, ideal 3-5 kata, kuat, mudah dibaca, memancing rasa ingin tahu tetapi tidak clickbait dan tidak menambah fakta.',
    'Keluarkan headline saja, tanpa tanda kutip, tanpa hashtag.',
    'Judul sumber: ' + clean(info.originalTitle),
    'Deskripsi sumber: ' + clean(info.originalDescription).slice(0, 2500)
  ].join('\n');
  try {
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(geminiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.7, maxOutputTokens: 40 } })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(JSON.stringify(data).slice(0, 500));
    const headline = clean(data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join(' ')).replace(/^["'“”]+|["'“”]+$/g, '');
    return headline ? headline.split(/\s+/).slice(0, 6).join(' ').toUpperCase() : fallbackHeadline(info.originalTitle);
  } catch (error) {
    console.warn('[Thumbnail] Gemini headline fallback:', error.message);
    return fallbackHeadline(info.originalTitle);
  }
}

function styleDescription(style) {
  const styles = {
    'cinematic-3d': 'premium cinematic 3D illustration, dramatic depth, realistic materials',
    photorealistic: 'photorealistic cinematic photography, natural details, dramatic lighting',
    anime: 'premium anime film key visual, expressive composition, polished illustration',
    documentary: 'cinematic documentary photography, authentic atmosphere, editorial visual storytelling'
  };
  return styles[style] || styles['cinematic-3d'];
}

async function generateBackground() {
  if (!cfAccount || !cfToken) throw new Error('Cloudflare image credentials are not configured.');
  const prompt = [
    'Create a premium YouTube long-form thumbnail background in LANDSCAPE 16:9 composition.',
    styleDescription(visualStyle) + '.',
    'Visualize the core subject and mood described below. Use one clear focal subject, strong readable silhouette, high contrast, dramatic but tasteful lighting, rich professional color grading, clean composition, and clear negative space on the LEFT or RIGHT for a headline overlay.',
    'No text, no letters, no typography, no logos, no watermark, no borders.',
    'Source title: ' + clean(info.originalTitle),
    'Source description: ' + clean(info.originalDescription).slice(0, 2500)
  ].join('\n');
  const endpoint = 'https://api.cloudflare.com/client/v4/accounts/' + cfAccount + '/ai/run/@cf/black-forest-labs/flux-1-schnell';
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + cfToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, steps: 4 })
  });
  if (!response.ok) throw new Error('Cloudflare FLUX ' + response.status + ': ' + (await response.text()).slice(0, 500));
  const type = response.headers.get('content-type') || '';
  if (type.includes('image/')) {
    fs.writeFileSync(backgroundPath, Buffer.from(await response.arrayBuffer()));
    return;
  }
  const data = await response.json();
  const encoded = data?.result?.image || data?.result?.data?.[0] || data?.image;
  if (!data.success || !encoded) throw new Error('Cloudflare FLUX response tidak berisi gambar: ' + JSON.stringify(data.errors || {}).slice(0, 500));
  fs.writeFileSync(backgroundPath, Buffer.from(encoded, 'base64'));
}

async function main() {
  const headline = await generateHeadline();
  try {
    await generateBackground();
    console.log('[Thumbnail] AI background generated.');
  } catch (error) {
    console.warn('[Thumbnail] FLUX gagal, memakai frame video sebagai background:', error.message);
    await execFileAsync('ffmpeg', ['-y', '-ss', '1', '-i', sourceVideo, '-frames:v', '1', '-q:v', '2', backgroundPath]);
  }

  fs.writeFileSync(titlePath, headline.replace(/\s+/g, ' ').trim().split(' ').reduce((lines, word) => {
    const last = lines[lines.length - 1];
    if (!last || (last + ' ' + word).length > 22) lines.push(word);
    else lines[lines.length - 1] = last + ' ' + word;
    return lines;
  }, []).slice(0, 2).join('\n'));

  const font = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
  const filter = [
    'scale=1280:720:force_original_aspect_ratio=increase',
    'crop=1280:720',
    'drawbox=x=0:y=470:w=1280:h=250:color=black@0.48:t=fill',
    'drawtext=fontfile=' + font + ':textfile=' + titlePath + ':fontcolor=white:fontsize=66:borderw=5:bordercolor=black:shadowcolor=black@0.7:shadowx=3:shadowy=3:line_spacing=12:x=(w-text_w)/2:y=500:fix_bounds=1'
  ].join(',');
  await execFileAsync('ffmpeg', ['-y', '-i', backgroundPath, '-vf', filter, '-frames:v', '1', '-q:v', '2', output]);
  const probe = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'json', output]);
  const imageInfo = JSON.parse(probe.stdout);
  const imageStream = imageInfo.streams?.[0];
  if (imageStream?.width !== 1280 || imageStream?.height !== 720) throw new Error('Thumbnail harus 1280x720.');
  console.log(JSON.stringify({ success: true, thumbnail: output, headline, width: 1280, height: 720, background: fs.existsSync(backgroundPath) ? 'AI or source-frame fallback' : 'unknown' }, null, 2));
}

main().catch(error => { console.error('[Thumbnail] Failed:', error); process.exit(1); });
