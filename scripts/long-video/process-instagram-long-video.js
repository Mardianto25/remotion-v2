import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const execFileAsync = promisify(execFile);
const url = String(process.env.INSTAGRAM_URL || '').trim();
const visualStyle = String(process.env.VISUAL_STYLE || 'cinematic-3d');
const workDir = path.resolve('out/long-video');
const infoPath = path.join(workDir, 'source-info.json');
const allowedStyles = new Set(['cinematic-3d', 'photorealistic', 'anime', 'documentary']);

async function run(command, args, options = {}) {
  const result = await execFileAsync(command, args, { maxBuffer: 20 * 1024 * 1024, ...options });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  return result;
}

function validateInput() {
  if (!url) throw new Error('INSTAGRAM_URL wajib diisi.');
  const parsed = new URL(url);
  if (!['instagram.com', 'www.instagram.com'].includes(parsed.hostname) || !['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('URL harus berasal dari instagram.com.');
  }
  if (!allowedStyles.has(visualStyle)) throw new Error('VISUAL_STYLE tidak dikenal.');
  return parsed.toString();
}

async function downloadAndProcess() {
  const safeUrl = validateInput();
  fs.mkdirSync(workDir, { recursive: true });
  fs.mkdirSync('public', { recursive: true });

  const audioPath = path.resolve('public/audio.mp3');
  for (const file of [audioPath, path.resolve('public/subtitles.json'), path.resolve('public/transcript.txt'), infoPath]) {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }

  console.log('[Instagram] Membaca metadata sumber...');
  const metadataResult = await run('yt-dlp', ['--js-runtimes', 'node', '--no-playlist', '--no-warnings', '--dump-single-json', safeUrl]);
  const metadata = JSON.parse(metadataResult.stdout);
  const originalTitle = String(metadata.title || metadata.fulltitle || 'instagram-video').trim();
  const safeFileName = originalTitle.normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'instagram-video';

  console.log('[Instagram] Mengunduh AUDIO SAJA; video sumber tidak dipakai sebagai visual...');
  await run('yt-dlp', [
    '--js-runtimes', 'node',
    '--no-playlist',
    '--no-warnings',
    '-x',
    '--audio-format', 'mp3',
    '--audio-quality', '0',
    '-o', path.resolve('public/audio.%(ext)s'),
    safeUrl
  ]);

  if (!fs.existsSync(audioPath) || fs.statSync(audioPath).size === 0) {
    throw new Error('Audio Instagram tidak ditemukan atau kosong.');
  }

  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', audioPath]);
  const duration = Number(stdout.trim());
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Durasi audio Instagram tidak valid.');

  process.env.SKIP_HTTP_SERVER = 'true';
  process.env.VIDEO_ASPECT_RATIO = '16:9';
  const { executePipeline } = await import('../../server.js');
  const result = await executePipeline(false, visualStyle, { recoverTimestampOutOfRange: true });

  if (!result?.success || !fs.existsSync('public/subtitles.json') || !fs.existsSync('public/transcript.txt')) {
    throw new Error('Pipeline analisis audio dan pembuatan scene gagal.');
  }

  const scenes = JSON.parse(fs.readFileSync('public/subtitles.json', 'utf8'));
  if (!Array.isArray(scenes) || scenes.length === 0) throw new Error('Pipeline tidak menghasilkan scene gambar.');

  fs.writeFileSync(infoPath, JSON.stringify({
    sourceUrl: safeUrl,
    downloadedAt: new Date().toISOString(),
    durationSeconds: duration,
    outputName: safeFileName,
    originalTitle,
    originalDescription: String(metadata.description || '').slice(0, 5000),
    visualStyle,
    sceneCount: scenes.length,
    audioPolicy: 'Use original Instagram audio only; do not use source video footage.',
    visualPolicy: 'Generate/find landscape images from the audio transcript using the Shorts scene pipeline.'
  }, null, 2));

  console.log(JSON.stringify({
    success: true,
    sourceTitle: originalTitle,
    audioDurationSeconds: duration,
    sceneCount: scenes.length,
    modelUsed: result.modelUsed,
    aspectRatio: '16:9',
    sourceVideoUsed: false
  }, null, 2));
}

if (process.argv[2] && process.argv[2] !== 'process') {
  throw new Error('Gunakan perintah: process');
}
await downloadAndProcess();
