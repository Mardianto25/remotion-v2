import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const dir = path.resolve('out/long-video');
const info = JSON.parse(fs.readFileSync(path.join(dir, 'source-info.json'), 'utf8'));
const transcript = fs.readFileSync('public/transcript.txt', 'utf8').trim();
const subtitles = JSON.parse(fs.readFileSync('public/subtitles.json', 'utf8'));
const output = path.join(dir, 'thumbnail.jpg');
const backgroundPath = path.join(dir, 'thumbnail-background.jpg');
const titlePath = path.join(dir, 'thumbnail-title.txt');

function clean(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function fallbackHeadline(value) {
  return clean(value).replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean).slice(0, 6).join(' ').toUpperCase() || 'CERITA YANG MENGINSPIRASI';
}
async function generateHeadline() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return fallbackHeadline(info.originalTitle);
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const prompt = 'Buat headline thumbnail YouTube Long Video dalam bahasa Indonesia. Maksimal 6 kata, ideal 3-5 kata, kuat, sesuai narasi, tidak clickbait dan tidak menambah fakta. Keluarkan headline saja.\nNARASI:\n' + transcript.slice(0, 12000);
  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(key), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.65, maxOutputTokens: 50 } })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(JSON.stringify(data).slice(0, 400));
    const headline = clean(data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join(' ')).replace(/^["'“”]+|["'“”]+$/g, '');
    return headline ? headline.split(/\s+/).slice(0, 6).join(' ').toUpperCase() : fallbackHeadline(info.originalTitle);
  } catch (error) {
    console.warn('[Thumbnail] Gemini fallback:', error.message);
    return fallbackHeadline(info.originalTitle);
  }
}
function credentials() {
  const list = [{ account: process.env.CF_ACCOUNT_ID, token: process.env.CF_API_TOKEN }];
  for (const v of ['V1', 'V2', 'V3', 'V4']) list.push({ account: process.env['CF_ACCOUNT_ID_' + v], token: process.env['CF_API_TOKEN_' + v] });
  return list.filter(x => x.account && x.token);
}
async function generateBackground() {
  const pool = credentials();
  if (!pool.length) throw new Error('Cloudflare credentials tidak tersedia.');
  const prompt = [
    'Create a premium cinematic YouTube thumbnail background in landscape 16:9 composition.',
    'Understand the complete narration and visualize its most important and emotional moment.',
    'Professional cinematic storytelling, strong focal point, dramatic but tasteful lighting, rich color grading, clear negative space in the lower third for headline overlay.',
    'No text, letters, captions, logos, watermark or border.',
    'Narration: ' + transcript.slice(0, 7000)
  ].join('\n');
  let lastError;
  for (const credential of pool) {
    try {
      const endpoint = 'https://api.cloudflare.com/client/v4/accounts/' + credential.account + '/ai/run/@cf/black-forest-labs/flux-1-schnell';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + credential.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, steps: 4 }),
        signal: AbortSignal.timeout(120000)
      });
      if (!response.ok) throw new Error('FLUX HTTP ' + response.status + ': ' + (await response.text()).slice(0, 300));
      const type = response.headers.get('content-type') || '';
      if (type.includes('image/')) {
        fs.writeFileSync(backgroundPath, Buffer.from(await response.arrayBuffer()));
        return;
      }
      const data = await response.json();
      const image = data?.result?.image || data?.result?.data?.[0] || data?.image;
      if (!data.success || !image) throw new Error(JSON.stringify(data.errors || data).slice(0, 300));
      fs.writeFileSync(backgroundPath, Buffer.from(image, 'base64'));
      return;
    } catch (error) {
      lastError = error;
      console.warn('[Thumbnail] FLUX credential gagal:', error.message);
    }
  }
  throw lastError || new Error('FLUX gagal membuat thumbnail.');
}
async function useSceneFallback() {
  const selected = [...subtitles].filter(x => x?.image).sort((a,b) => String(b.text || '').length - String(a.text || '').length)[0];
  if (!selected) throw new Error('Tidak ada gambar scene untuk fallback thumbnail.');
  const image = String(selected.image);
  if (/^https:\/\//i.test(image)) {
    const response = await fetch(image);
    if (!response.ok) throw new Error('Gagal mengambil gambar scene fallback.');
    fs.writeFileSync(backgroundPath, Buffer.from(await response.arrayBuffer()));
  } else {
    const local = path.resolve('public', image.replace(/^[/\\]+/, ''));
    if (!local.startsWith(path.resolve('public') + path.sep) || !fs.existsSync(local)) throw new Error('Gambar fallback tidak ditemukan: ' + local);
    fs.copyFileSync(local, backgroundPath);
  }
}
async function main() {
  const headline = await generateHeadline();
  try {
    await generateBackground();
    console.log('[Thumbnail] AI background generated from transcript.');
  } catch (error) {
    console.warn('[Thumbnail] Using a generated scene image fallback:', error.message);
    await useSceneFallback();
  }
  const words = headline.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line && (line + ' ' + word).length > 22) { lines.push(line); line = word; }
    else line = line ? line + ' ' + word : word;
  }
  if (line) lines.push(line);
  fs.writeFileSync(titlePath, lines.slice(0, 2).join('\n'));
  const font = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
  const filters = [
    'scale=1280:720:force_original_aspect_ratio=increase',
    'crop=1280:720',
    'drawbox=x=0:y=455:w=1280:h=265:color=black@0.48:t=fill',
    'drawtext=fontfile=' + font + ':textfile=' + titlePath + ':fontcolor=white:fontsize=68:borderw=5:bordercolor=black:shadowcolor=black@0.75:shadowx=3:shadowy=3:line_spacing=14:x=(w-text_w)/2:y=500:fix_bounds=1'
  ].join(',');
  await execFileAsync('ffmpeg', ['-y', '-i', backgroundPath, '-vf', filters, '-frames:v', '1', '-q:v', '2', output]);
  const { stdout } = await execFileAsync('ffprobe', ['-v','error','-show_entries','stream=width,height','-of','json',output]);
  const stream = JSON.parse(stdout).streams?.[0];
  if (stream?.width !== 1280 || stream?.height !== 720) throw new Error('Thumbnail harus 1280x720.');
  console.log(JSON.stringify({ success: true, thumbnail: output, headline, width: 1280, height: 720 }, null, 2));
}
main().catch(error => { console.error('[Thumbnail] Failed:', error); process.exit(1); });
