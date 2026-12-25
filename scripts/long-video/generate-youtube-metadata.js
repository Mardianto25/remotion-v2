import fs from 'node:fs';
import path from 'node:path';

const transcriptPath = path.resolve('public/transcript.txt');
const infoPath = path.resolve('out/long-video/source-info.json');
const outputPath = path.resolve('out/long-video/youtube-metadata.json');
const apiKey = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_METADATA_MODEL || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

function clean(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseJson(text) {
  const normalized = String(text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const start = normalized.indexOf('{');
  const end = normalized.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Gemini tidak mengembalikan JSON metadata yang valid.');
  return JSON.parse(normalized.slice(start, end + 1));
}

function normalizeMetadata(raw) {
  const title = clean(raw.title).replace(/^["'“”]|["'“”]$/g, '').slice(0, 100);
  const descriptionBody = String(raw.description || '').trim();
  const hashtags = [...new Set((Array.isArray(raw.hashtags) ? raw.hashtags : [])
    .map(tag => '#' + clean(tag).replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, ''))
    .filter(tag => tag.length > 1))].slice(0, 5);
  const tags = [...new Set((Array.isArray(raw.tags) ? raw.tags : [])
    .map(tag => clean(tag).replace(/^#+/, '').slice(0, 60))
    .filter(Boolean))].slice(0, 25);
  if (!title || !descriptionBody || tags.length === 0) {
    throw new Error('Metadata Gemini tidak lengkap: title, description, dan tags wajib ada.');
  }
  const description = [descriptionBody, '', hashtags.join(' ')].filter(Boolean).join('\n').slice(0, 4900);
  return { title, description, tags, hashtags, categoryId: '22', defaultLanguage: 'id', defaultAudioLanguage: 'id' };
}

async function main() {
  if (!apiKey) throw new Error('GEMINI_API_KEY wajib tersedia untuk membuat metadata YouTube.');
  if (!fs.existsSync(transcriptPath)) throw new Error('Transcript tidak ditemukan: ' + transcriptPath);
  const transcript = fs.readFileSync(transcriptPath, 'utf8').trim();
  if (!transcript) throw new Error('Transcript kosong.');
  const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));

  const prompt = `Anda adalah YouTube SEO editor berbahasa Indonesia. Buat metadata untuk video YouTube LONG-FORM berdasarkan TRANSKRIP AUDIO, bukan berdasarkan judul/deskripsi Instagram.

ATURAN:
- Semua output dalam bahasa Indonesia yang alami.
- Judul kuat, spesifik, menarik, menggambarkan isi sebenarnya, mengandung keyword utama secara wajar, maksimal 90 karakter. Jangan clickbait dan jangan menambah fakta.
- Deskripsi 2-4 paragraf: jelaskan inti/topik dan manfaat atau alur video, gunakan keyword utama secara natural, lalu ajakan menonton sampai selesai dan ajakan subscribe/komentar yang relevan. Jangan menyebut Instagram atau sumber audio.
- Hashtag 3-5 buah, relevan dan spesifik. Isi tanpa tanda #.
- Tags 10-20 keyword/frasa pencarian relevan, variasikan keyword utama, sinonim, topik, dan istilah long-tail. Isi tanpa tanda #. Jangan mengulang kata yang sama berlebihan.
- Jangan mengarang nama, lokasi, tokoh, dalil, kutipan, atau klaim yang tidak ada di transkrip.
- Kembalikan JSON valid saja dengan bentuk: {"title":"...","description":"...","hashtags":["..."],"tags":["..."]}

TRANSKRIP:
${transcript.slice(0, 26000)}`;

  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.45, maxOutputTokens: 1800, responseMimeType: 'application/json' }
    }),
    signal: AbortSignal.timeout(90000)
  });
  const data = await response.json();
  if (!response.ok) throw new Error('Gemini metadata API gagal: ' + JSON.stringify(data).slice(0, 1000));
  const text = data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('\n');
  const metadata = normalizeMetadata(parseJson(text));
  fs.writeFileSync(outputPath, JSON.stringify(metadata, null, 2));
  console.log(JSON.stringify({
    success: true,
    output: outputPath,
    title: metadata.title,
    hashtagCount: metadata.hashtags.length,
    tagCount: metadata.tags.length,
    descriptionCharacters: metadata.description.length
  }, null, 2));
}

main().catch(error => {
  console.error('[YouTube Metadata] Failed:', error);
  process.exit(1);
});
