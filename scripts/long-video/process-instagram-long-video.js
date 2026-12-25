import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const execFileAsync = promisify(execFile);
const url = String(process.env.INSTAGRAM_URL || '').trim();
const outputName = String(process.env.OUTPUT_NAME || '');
const visualStyle = String(process.env.VISUAL_STYLE || 'cinematic-3d');
const workDir = path.resolve('out/long-video');
const sourcePath = path.join(workDir, 'source.mp4');
let outputPath = path.join(workDir, 'video.mp4');
const thumbnailPath = path.join(workDir, 'thumbnail.jpg');
const infoPath = path.join(workDir, 'source-info.json');
if (fs.existsSync(infoPath)) {
  try {
    const savedInfo = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
    if (savedInfo.outputName) outputPath = path.join(workDir, String(savedInfo.outputName) + '.mp4');
  } catch {}
}

function validateInput() {
  if (!url) throw new Error('INSTAGRAM_URL wajib diisi.');
  const parsed = new URL(url);
  if (!['instagram.com', 'www.instagram.com'].includes(parsed.hostname) ||
      !['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('URL harus berasal dari instagram.com.');
  }
  if (outputName && !/^[a-zA-Z0-9_-]{1,80}$/.test(outputName)) {
    throw new Error('OUTPUT_NAME tidak valid.');
  }
  if (!['cinematic-3d', 'photorealistic', 'anime', 'documentary'].includes(visualStyle)) {
    throw new Error('VISUAL_STYLE tidak dikenal.');
  }
  return parsed.toString();
}

async function run(command, args, options = {}) {
  const result = await execFileAsync(command, args, {
    maxBuffer: 20 * 1024 * 1024,
    ...options
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  return result;
}

async function download() {
  const safeUrl = validateInput();
  fs.mkdirSync(workDir, { recursive: true });
  for (const file of [sourcePath, outputPath, thumbnailPath, infoPath]) {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }

  console.log('[Instagram] Reading original Instagram filename and metadata...');
  const metadataResult = await run('yt-dlp', ['--js-runtimes', 'node', '--no-playlist', '--no-warnings', '--dump-single-json', safeUrl]);
  const metadata = JSON.parse(metadataResult.stdout);
  const originalTitle = String(metadata.title || metadata.fulltitle || 'instagram-video').trim();
  const safeFileName = (outputName || originalTitle).normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'instagram-video';
  outputPath = path.join(workDir, safeFileName + '.mp4');
  console.log('[Instagram] Downloading original video with its original audio...');
  await run('yt-dlp', [
    '--js-runtimes', 'node',
    '--no-playlist',
    '--no-warnings',
    '-f', 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
    '--merge-output-format', 'mp4',
    '--recode-video', 'mp4',
    '-o', sourcePath,
    safeUrl
  ]);

  if (!fs.existsSync(sourcePath) || fs.statSync(sourcePath).size === 0) {
    throw new Error('Video sumber Instagram tidak ditemukan atau kosong.');
  }

  const { stdout } = await run('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_type,width,height,codec_name',
    '-of', 'json',
    sourcePath
  ]);
  const probe = JSON.parse(stdout);
  const duration = Number(probe.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('Durasi video sumber tidak valid.');
  }
  if (!probe.streams?.some(stream => stream.codec_type === 'audio')) {
    throw new Error('Video Instagram tidak memiliki audio asli.');
  }

  fs.writeFileSync(infoPath, JSON.stringify({
    sourceUrl: safeUrl,
    downloadedAt: new Date().toISOString(),
    durationSeconds: duration,
    sourceStreams: probe.streams,
    outputName: safeFileName,
    originalTitle,
    originalDescription: String(metadata.description || '').slice(0, 5000),
    visualStyle,
    audioPolicy: 'Preserve original Instagram audio; no TTS or replacement.'
  }, null, 2));
  console.log('[Instagram] Download complete:', duration.toFixed(2), 'seconds; original title:', originalTitle);
}

async function render() {
  if (!fs.existsSync(sourcePath)) {
    throw new Error('Video sumber belum tersedia. Jalankan tahap download terlebih dahulu.');
  }
  fs.mkdirSync(workDir, { recursive: true });

  // Fit the complete source frame into 1920x1080. A blurred duplicate fills
  // the canvas behind it, avoiding destructive cropping of portrait footage.
  const filter = [
    '[0:v]split=2[bg][fg]',
    '[bg]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=36:18,eq=brightness=-0.22[background]',
    '[fg]scale=1920:1080:force_original_aspect_ratio=decrease[foreground]',
    '[background][foreground]overlay=(W-w)/2:(H-h)/2,setsar=1,fps=30,format=yuv420p[v]'
  ].join(';');

  console.log('[Render] Creating 16:9 landscape master and copying source audio...');
  await run('ffmpeg', [
    '-y',
    '-i', sourcePath,
    '-filter_complex', filter,
    '-map', '[v]',
    '-map', '0:a:0',
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '20',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-movflags', '+faststart',
    '-shortest',
    outputPath
  ]);

  const { stdout } = await run('ffmpeg', [
    '-y', '-ss', '1',
    '-i', outputPath,
    '-frames:v', '1',
    '-q:v', '2',
    thumbnailPath
  ]);
  void stdout;
  console.log('[Render] Output:', outputPath);
}

async function validate() {
  for (const file of [outputPath, thumbnailPath, infoPath]) {
    if (!fs.existsSync(file) || fs.statSync(file).size === 0) {
      throw new Error(`Output tidak ditemukan atau kosong: ${file}`);
    }
  }
  const { stdout } = await run('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_type,width,height,codec_name,r_frame_rate',
    '-of', 'json',
    outputPath
  ]);
  const probe = JSON.parse(stdout);
  const video = probe.streams?.find(stream => stream.codec_type === 'video');
  const audio = probe.streams?.find(stream => stream.codec_type === 'audio');
  const duration = Number(probe.format?.duration);
  if (!video || !audio || video.width !== 1920 || video.height !== 1080) {
    throw new Error('Validasi gagal: output harus memiliki video 1920x1080 dan audio.');
  }
  if (Math.abs(duration - Number(JSON.parse(fs.readFileSync(infoPath, 'utf8')).durationSeconds)) > 1.5) {
    throw new Error('Durasi output berbeda signifikan dari durasi sumber.');
  }
  console.log(JSON.stringify({
    success: true,
    output: outputPath,
    durationSeconds: duration,
    width: video.width,
    height: video.height,
    frameRate: video.r_frame_rate,
    videoCodec: video.codec_name,
    audioCodec: audio.codec_name
  }, null, 2));
}

const action = process.argv[2];
if (action === 'download') await download();
else if (action === 'render') await render();
else if (action === 'validate') await validate();
else throw new Error('Gunakan perintah: download | render | validate');
