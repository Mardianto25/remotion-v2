import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const execFileAsync = promisify(execFile);
const igUrl = String(process.env.INSTAGRAM_URL || '').trim();
const visualStyle = process.env.VISUAL_STYLE || 'cinematic-3d';
const allowedStyles = new Set(['cinematic-3d', 'photorealistic', 'anime', 'documentary']);

if (!igUrl) throw new Error('INSTAGRAM_URL wajib diisi melalui workflow input.');
const parsed = new URL(igUrl);
if (!['instagram.com', 'www.instagram.com'].includes(parsed.hostname) ||
    !['http:', 'https:'].includes(parsed.protocol)) {
  throw new Error('URL harus berasal dari instagram.com.');
}
if (!allowedStyles.has(visualStyle)) throw new Error('VISUAL_STYLE tidak dikenal.');

fs.mkdirSync('public', { recursive: true });
const audioPath = path.resolve('public/audio.mp3');
if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);

console.log('[Instagram] Mengunduh audio menggunakan yt-dlp...');
await execFileAsync('yt-dlp', [
  '--js-runtimes', 'node',
  '--no-playlist',
  '-x',
  '--audio-format', 'mp3',
  '--audio-quality', '0',
  '-o', audioPath,
  parsed.toString()
], { maxBuffer: 10 * 1024 * 1024 });

if (!fs.existsSync(audioPath) || fs.statSync(audioPath).size === 0) {
  throw new Error('yt-dlp selesai tetapi public/audio.mp3 tidak ditemukan atau kosong.');
}

console.log('[Instagram] Audio berhasil diunduh. Menjalankan pipeline analisis, alignment, dan visual...');
process.env.SKIP_HTTP_SERVER = 'true';
const { executePipeline } = await import('../server.js');
const result = await executePipeline(false, visualStyle, { recoverTimestampOutOfRange: true });

if (!result?.success || !fs.existsSync('public/subtitles.json')) {
  throw new Error('Pipeline Instagram tidak menghasilkan subtitles.json yang valid.');
}

console.log(JSON.stringify({
  success: true,
  modelUsed: result.modelUsed,
  visualStyle: result.visualStyle,
  sceneCount: result.subtitles?.length || 0,
  transcript: result.transcript
}, null, 2));
