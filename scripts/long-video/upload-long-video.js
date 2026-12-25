import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const infoPath = path.join(root, 'out/long-video/source-info.json');
const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
const videoPath = path.join(root, 'out/long-video/video.mp4');
const thumbnailPath = path.join(root, 'out/long-video/thumbnail.jpg');

for (const [label, file] of [['Video', videoPath], ['Thumbnail', thumbnailPath]]) {
  if (!fs.existsSync(file) || fs.statSync(file).size === 0) throw new Error(label + ' tidak ditemukan: ' + file);
}

for (const key of ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN']) {
  if (!process.env[key]) throw new Error('Environment variable ' + key + ' belum diatur.');
}

function nextUploadSlot() {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const slots = [{ hour: 5, minute: 0 }, { hour: 11, minute: 30 }, { hour: 18, minute: 30 }];
  for (const slot of slots) {
    const candidate = new Date(wib);
    candidate.setHours(slot.hour, slot.minute, 0, 0);
    if (candidate > wib) return candidate.toISOString();
  }
  const tomorrow = new Date(wib);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(slots[0].hour, slots[0].minute, 0, 0);
  return tomorrow.toISOString();
}

async function getAccessToken() {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.YOUTUBE_CLIENT_ID,
      client_secret: process.env.YOUTUBE_CLIENT_SECRET,
      refresh_token: process.env.YOUTUBE_REFRESH_TOKEN,
      grant_type: 'refresh_token'
    })
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error('OAuth YouTube gagal: ' + JSON.stringify(data));
  return data.access_token;
}

async function main() {
  const accessToken = await getAccessToken();
  const generatedPath = path.join(root, 'out/long-video/youtube-metadata.json');
  if (!fs.existsSync(generatedPath)) throw new Error('Metadata YouTube dari transkrip belum dibuat.');
  const generated = JSON.parse(fs.readFileSync(generatedPath, 'utf8'));
  const title = String(generated.title || '').trim().slice(0, 100);
  const description = String(generated.description || '').trim().slice(0, 4900);
  const tags = Array.isArray(generated.tags) ? generated.tags.map(tag => String(tag).trim()).filter(Boolean).slice(0, 25) : [];
  if (!title || !description || tags.length === 0) throw new Error('Metadata YouTube tidak lengkap.');

  const metadata = {
    snippet: { title, description, categoryId: String(generated.categoryId || '22'), tags, defaultLanguage: 'id', defaultAudioLanguage: 'id' },
    status: { privacyStatus: 'private', publishAt: nextUploadSlot(), selfDeclaredMadeForKids: false }
  };
  console.log('[YouTube] SEO title:', title);\n  console.log('[YouTube] Tags:', tags.join(', '));\n  console.log('[YouTube] Starting resumable upload to selected channel:', process.env.TARGET_CHANNEL);
  const session = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': 'video/mp4',
      'X-Upload-Content-Length': String(fs.statSync(videoPath).size)
    },
    body: JSON.stringify(metadata)
  });
  if (!session.ok) throw new Error('Gagal memulai resumable upload: ' + await session.text());
  const uploadUrl = session.headers.get('location');
  if (!uploadUrl) throw new Error('YouTube tidak mengembalikan resumable upload URL.');

  const videoStream = fs.createReadStream(videoPath);
  const upload = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'video/mp4',
      'Content-Length': String(fs.statSync(videoPath).size)
    },
    body: videoStream,
    duplex: 'half'
  });
  const result = await upload.json();
  if (!upload.ok || !result.id) throw new Error('Upload YouTube gagal: ' + JSON.stringify(result));
  console.log('[YouTube] Video uploaded:', result.id);

  for (let attempt = 1; attempt <= 90; attempt++) {
    const response = await fetch('https://www.googleapis.com/youtube/v3/videos?part=processingDetails&id=' + result.id, {
      headers: { Authorization: 'Bearer ' + accessToken }
    });
    const data = await response.json();
    if (!response.ok) throw new Error('Gagal memeriksa proses video: ' + JSON.stringify(data));
    const status = data.items?.[0]?.processingDetails?.processingStatus;
    console.log('[YouTube] Processing:', status);
    if (status === 'succeeded') break;
    if (status === 'failed' || status === 'terminated') throw new Error('YouTube processing gagal: ' + status);
    if (attempt === 90) throw new Error('YouTube belum selesai memproses video.');
    await new Promise(resolve => setTimeout(resolve, 10000));
  }

  const thumb = await fetch('https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=' + result.id, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'image/jpeg' },
    body: fs.readFileSync(thumbnailPath)
  });
  const thumbResult = await thumb.json();
  if (!thumb.ok) throw new Error('Upload thumbnail gagal: ' + JSON.stringify(thumbResult));
  console.log(JSON.stringify({ success: true, videoId: result.id, title, description, hashtags: generated.hashtags || [], tags, channel: process.env.TARGET_CHANNEL, publishAt: metadata.status.publishAt, url: 'https://youtu.be/' + result.id }, null, 2));
}

main().catch(error => { console.error(error); process.exit(1); });
