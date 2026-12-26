
import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import { registerYouTubeDashboardRoutes } from './scripts/youtube-agent-dashboard-routes.js';
import { registerYouTubeGrowthRoutes } from './scripts/youtube-growth-routes.js';

dotenv.config();

const execAsync = promisify(exec);
const app = express();
const PORT = process.env.PORT || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY
});

const geminiModels = process.env.GEMINI_MODELS
  ? process.env.GEMINI_MODELS.split(',').map(m => m.trim())
  : ['gemini-2.5-flash', 'gemini-flash'];

const STYLE_PRESETS = {
  'cinematic-3d': 'Premium stylized 3D animated feature-film look, carefully crafted 3D characters and environments, expressive but natural proportions, realistic fabric and material textures, cinematic volumetric lighting, rich depth, polished high-end 3D render.',
  photorealistic: 'Photorealistic live-action cinema still, natural human proportions, authentic real-world materials, physically plausible lighting, cinematic lens and depth of field.',
  anime: 'High-quality cinematic anime film illustration, refined hand-drawn-inspired details, expressive anime visual language, beautiful film lighting, consistent character design.',
  documentary: 'Natural documentary photography, authentic locations and objects, observational framing, realistic available light, restrained cinematic color grading.'
};
const publicDir = path.join(process.cwd(), 'public');
const imagesDir = path.join(publicDir, 'images');
const sceneAspect = process.env.VIDEO_ASPECT_RATIO === '16:9' ? 'landscape 16:9' : 'vertical 9:16';

fs.mkdirSync(publicDir, { recursive: true });
fs.mkdirSync(imagesDir, { recursive: true });

// Setiap video memiliki folder sendiri agar aset antar-video tidak tercampur.
function createVideoImageFolder() {
  const timestamp = new Date().toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .replace('Z', 'Z');
  const folderName = `video-${timestamp}`;
  const folderPath = path.join(imagesDir, folderName);
  fs.mkdirSync(folderPath, { recursive: true });
  return { folderName, folderPath };
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, publicDir),
  filename: (req, file, cb) => cb(null, 'audio.mp3')
});

const upload = multer({
  storage,
  limits: {
    fileSize: 100 * 1024 * 1024
  }
});

app.use(express.json({ limit: '10mb' }));
app.use(express.static(publicDir));

// ============================================================
// PEXELS FALLBACK
// ============================================================

const PEXELS_FALLBACKS = [
  'https://images.pexels.com/photos/4388167/pexels-photo-4388167.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1080&h=1920',
  'https://images.pexels.com/photos/167699/pexels-photo-167699.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1080&h=1920',
  'https://images.pexels.com/photos/8111394/pexels-photo-8111394.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1080&h=1920',
  'https://images.pexels.com/photos/1366919/pexels-photo-1366919.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1080&h=1920',
  'https://images.pexels.com/photos/3881104/pexels-photo-3881104.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1080&h=1920'
];

// ============================================================
// DOWNLOAD IMAGE
// ============================================================

async function downloadImage(imageUrl, filename, targetDir = imagesDir) {
  const response = await fetch(imageUrl);

  if (!response.ok) {
    throw new Error(`Gagal download gambar: HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || '';

  if (!contentType.startsWith('image/')) {
    throw new Error('URL tidak mengembalikan file gambar.');
  }

  const buffer = Buffer.from(await response.arrayBuffer());

  if (!buffer.length) {
    throw new Error('File gambar kosong.');
  }

  fs.mkdirSync(targetDir, { recursive: true });
  const imagePath = path.join(targetDir, filename);

  fs.writeFileSync(imagePath, buffer);

  return `images/${filename}`;
}

// ============================================================
// CLOUDFLARE FLUX IMAGE GENERATOR
// PRIORITAS UTAMA
// ============================================================

function getCloudflareCredentialPool() {
  const credentials = [
    {
      label: 'DEFAULT',
      accountId: process.env.CF_ACCOUNT_ID,
      apiToken: process.env.CF_API_TOKEN
    },
    ...['V1', 'V2', 'V3', 'V4'].map(version => ({
      label: version,
      accountId: process.env['CF_ACCOUNT_ID_' + version] || process.env['CF_' + version + '_ACCOUNT_ID'],
      apiToken: process.env['CF_API_TOKEN_' + version] || process.env['CF_' + version + '_API_TOKEN']
    }))
  ];

  const seen = new Set();
  return credentials.filter(credential => {
    if (!credential.accountId || !credential.apiToken) return false;
    const key = credential.accountId + ':' + credential.apiToken;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isCloudflareQuotaExhausted(error) {
  const message = String(error?.message || error || '').toLowerCase();
  return message.includes('daily free allocation') ||
    message.includes('used up your daily') ||
    message.includes('code":4006') ||
    message.includes('"code":4006');
}

async function generateFluxImage(prompt, filename, targetDir = imagesDir, visualStyle = 'cinematic-3d') {
  const credentialPool = getCloudflareCredentialPool();
  if (credentialPool.length === 0) {
    throw new Error('Cloudflare credentials belum dikonfigurasi. Atur CF_ACCOUNT_ID/CF_API_TOKEN atau pasangan CF_ACCOUNT_ID_V1..V4 dan CF_API_TOKEN_V1..V4.');
  }

  const styleInstructions = STYLE_PRESETS[visualStyle] || STYLE_PRESETS['cinematic-3d'];
  const visualRules = `
    STRICT SCENE MATCHING:
The image must illustrate only the exact subject, action, object, or idea in the supplied narration segment.
DEFAULT TO ZERO PEOPLE: do not generate people, faces, portraits, crowds, or human figures unless the narration explicitly mentions a person or a human action that requires depiction.
Prefer meaningful objects, environments, architecture, landscapes only when relevant, close details, symbolic still life, and cinematic establishing shots.
When a person is explicitly required, use the minimum number of people and prefer wide shots, silhouettes, rear views, or hands; avoid face close-ups.
Never invent a mother, father, child, couple, or random person.
For abstract ideas, use a clear relevant visual metaphor instead of an unrelated human portrait.
No text, captions, logos, symbols, or watermarks.
If a woman is explicitly required, she must wear a complete hijab covering hair, ears, and neck and modest loose clothing.
Never depict Allah or prophets.

CINEMATIC QUALITY:

${styleInstructions} Detailed environments, dramatic composition, ${sceneAspect} framing.

No text, captions, logos, or watermarks.
  `;

  const requestBody = JSON.stringify({
    prompt: `${prompt}. ${visualRules}`,
    steps: 4
  });
  const maxAttempts = 3;
  const accountErrors = [];
  let imageBase64 = null;

  for (const credential of credentialPool) {
    const endpoint =
      `https://api.cloudflare.com/client/v4/accounts/${credential.accountId}` +
      '/ai/run/@cf/black-forest-labs/flux-1-schnell';
    let lastError = null;

    console.log(`[FLUX] Menggunakan akun Cloudflare ${credential.label}.`);

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${credential.apiToken}`,
            'Content-Type': 'application/json'
          },
          body: requestBody,
          signal: AbortSignal.timeout(120000)
        });

        const responseText = await response.text();
        let result;
        try {
          result = JSON.parse(responseText);
        } catch {
          throw new Error(`Cloudflare FLUX mengembalikan respons bukan JSON (HTTP ${response.status}).`);
        }

        if (!response.ok || !result.success || !result.result?.image) {
          const detail = JSON.stringify(result.errors || result);
          const error = new Error(`Cloudflare FLUX gagal (HTTP ${response.status}): ${detail}`);
          error.retryable = response.status === 408 || response.status === 429 || response.status >= 500;
          throw error;
        }

        imageBase64 = result.result.image;
        console.log(`[FLUX] Berhasil menggunakan akun ${credential.label}.`);
        break;
      } catch (error) {
        lastError = error;
        if (isCloudflareQuotaExhausted(error)) {
          console.warn(`[FLUX] Kuota akun ${credential.label} habis. Beralih ke akun berikutnya.`);
          break;
        }

        const retryable = error.retryable !== false;
        if (!retryable || attempt === maxAttempts) break;

        const delayMs = attempt * 3000;
        console.warn(`[FLUX] Akun ${credential.label}, percobaan ${attempt}/${maxAttempts} gagal: ${error.message}. Coba ulang dalam ${delayMs / 1000} detik.`);
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    }

    if (imageBase64) break;
    accountErrors.push(`${credential.label}: ${lastError?.message || 'Tidak ada gambar yang diterima.'}`);
  }

  if (!imageBase64) {
    throw new Error(`Semua akun Cloudflare FLUX gagal (${credentialPool.map(c => c.label).join(', ')}). ${accountErrors.join(' | ')}`);
  }

  const imageBuffer = Buffer.from(imageBase64, 'base64');
  if (!imageBuffer.length) throw new Error('Hasil gambar FLUX kosong.');

  fs.mkdirSync(targetDir, { recursive: true });
  const imagePath = path.join(targetDir, filename);
  fs.writeFileSync(imagePath, imageBuffer);
  return `images/${filename}`;
}

// ============================================================
// FLUX -> PIXABAY -> PEXELS FALLBACK
// ============================================================

async function fetchVerticalNatureImage(imagePrompt, keyword, index, targetDir = imagesDir, folderName = '', visualStyle = 'cinematic-3d') {
  const timestamp = Date.now();
  const randomId = Math.floor(Math.random() * 10000);
  const filename = 'scene-' + String(index + 1).padStart(3, '0') + '-' + timestamp + '-' + randomId;
  const fluxFilename = filename + '.png';
  const pixabayFilename = filename + '.jpg';
  let fluxError = null;

  // 1. FLUX dengan prompt scene lengkap.
  if (getCloudflareCredentialPool().length > 0) {
    try {
      console.log('[FLUX] Membuat gambar scene ' + (index + 1));
      console.log('[FLUX Prompt]: ' + imagePrompt);
      const imagePath = await generateFluxImage(imagePrompt, fluxFilename, targetDir, visualStyle);
      console.log('[FLUX] Berhasil: ' + imagePath);
      return folderName ? 'images/' + folderName + '/' + path.basename(imagePath) : imagePath;
    } catch (error) {
      fluxError = error;
      console.error('[FLUX Error]:', error.message);
    }

    // 2. Retry FLUX dengan prompt yang disederhanakan.
    try {
      const retryPrompt = [
        'Create one clear, literal visual for this scene:',
        keyword || imagePrompt,
        'Prioritize the main subject and action. Use a simple composition, one focal point, coherent environment, ' + sceneAspect + ' framing.',
        'Do not add unrelated people, objects, text, logos, or watermarks.'
      ].join(' ');
      console.warn('[FLUX] Retry scene ' + (index + 1) + ' dengan prompt sederhana.');
      const retryImagePath = await generateFluxImage(retryPrompt, fluxFilename, targetDir, visualStyle);
      console.log('[FLUX] Retry berhasil: ' + retryImagePath);
      return folderName ? 'images/' + folderName + '/' + path.basename(retryImagePath) : retryImagePath;
    } catch (error) {
      fluxError = error;
      console.error('[FLUX Retry Error]:', error.message);
    }
  } else {
    fluxError = new Error('Cloudflare credentials belum dikonfigurasi.');
    console.log('[FLUX] Credentials tidak tersedia.');
  }

  // 3. Pixabay hanya untuk style fotografi agar tidak mencampur foto stok
  // dengan visual cinematic-3d/anime.
  if (visualStyle === 'cinematic-3d' || visualStyle === 'anime') {
    throw new Error(
      'Gambar scene ' + (index + 1) + ' gagal dibuat oleh FLUX setelah retry. Pixabay dinonaktifkan untuk style ' + visualStyle + ' agar konsistensi visual terjaga. Detail: ' + (fluxError?.message || 'unknown error')
    );
  }

  const apiKey = process.env.PIXABAY_API_KEY;
  if (apiKey) {
    try {
      console.log('[Pixabay] Mencari gambar scene ' + (index + 1) + ': ' + keyword);
      const query = encodeURIComponent(keyword || imagePrompt);
      const url = 'https://pixabay.com/api/?key=' + apiKey +
        '&q=' + query + '&image_type=photo&orientation=' + (process.env.VIDEO_ASPECT_RATIO === '16:9' ? 'horizontal' : 'vertical') + '&safesearch=true&per_page=20';
      const response = await fetch(url);
      if (!response.ok) throw new Error('Pixabay HTTP ' + response.status);

      const data = await response.json();
      const hits = data.hits || [];
      if (hits.length > 0) {
        const selected = hits[0];
        const imageUrl = selected.largeImageURL || selected.webformatURL;
        const imagePath = await downloadImage(imageUrl, pixabayFilename, targetDir);
        console.log('[Pixabay] Berhasil: ' + imagePath);
        return folderName ? 'images/' + folderName + '/' + path.basename(imagePath) : imagePath;
      }
      console.log('[Pixabay] Tidak menemukan gambar.');
    } catch (error) {
      console.warn('[Pixabay Warning]:', error.message);
    }
  } else {
    console.log('[Pixabay] API key tidak tersedia.');
  }

  throw new Error(
    'Gambar scene ' + (index + 1) + ' tidak tersedia. FLUX gagal setelah retry dan Pixabay tidak menemukan gambar yang cocok. Detail FLUX: ' + (fluxError?.message || 'unknown error')
  );
}

// ============================================================
// GEMINI AUDIO ANALYSIS
// ============================================================

export async function executePipeline(autoPushGit = true, visualStyle = 'cinematic-3d', options = {}) {
  const recoverTimestampOutOfRange = options?.recoverTimestampOutOfRange === true;
  visualStyle = Object.hasOwn(STYLE_PRESETS, visualStyle) ? visualStyle : 'cinematic-3d';
  const styleInstructions = STYLE_PRESETS[visualStyle];
  console.log(`[Visual Style] ${visualStyle}`);

  const audioPath = path.join(publicDir, 'audio.mp3');

  if (!fs.existsSync(audioPath)) {
    throw new Error('File audio.mp3 tidak ditemukan.');
  }

  const audioBase64 = fs
    .readFileSync(audioPath)
    .toString('base64');

  const prompt = `
    Analisis audio terlampir secara langsung. Audio adalah satu-satunya sumber kebenaran.
    Jangan mengarang, memperbaiki, meringkas, atau menambahkan kata yang tidak terdengar.

    TUGAS:
    Buat transkrip verbatim dalam urutan asli dan bagi menjadi scene berdasarkan satu gagasan/kalimat utuh.
    Setiap scene harus memiliki teks, waktu, dan visual yang berasal dari bagian audio yang SAMA.

    TIMESTAMP:
    - start dan end wajib mengikuti posisi ucapan yang benar-benar terdengar pada audio, bukan perkiraan durasi membaca.
    - Gunakan timestamp desimal dengan presisi minimal 0.1 detik, jangan membulatkan semua waktu ke detik bulat.
    - Jangan memperkirakan durasi secara merata dan jangan menggeser timestamp demi membuat scene sama panjang.
    - Scene harus berurutan, tidak tumpang tindih, dan tidak melompati narasi.
    - Awal scene dimulai tepat saat kata pertama diucapkan; akhir scene tepat setelah kata terakhir selesai diucapkan.
    - Gunakan batas jeda alami. Jangan membuat gap jika narasi masih berlangsung.
    - Pastikan seluruh narasi sampai kata terakhir tercakup.

    TEKS:
    - text harus merupakan kata-kata yang benar-benar terdengar, verbatim.
    - Pertahankan bahasa asli, jangan parafrase atau menghilangkan kata.
    - Pecah teks panjang menjadi potongan frasa yang nyaman dibaca (ideal 4-9 kata per scene).
    - Jangan gabungkan dua kalimat panjang ke dalam satu scene.
    - Jangan memotong frasa di tengah kata; setiap potongan harus tetap mudah dipahami.

    VISUAL STYLE PRESET (WAJIB DIIKUTI):
    ${styleInstructions}
    Pertahankan style yang sama di seluruh scene agar tampilan video konsisten.
    Jangan mengubah objek atau kejadian yang disebut narasi demi mengikuti style.

    VISUAL — PRIORITAS UTAMA:
    - Visual harus menggambarkan makna spesifik dari text pada scene tersebut, bukan tema umum video.
    - DEFAULT: jangan tampilkan manusia, wajah, atau kerumunan.
    - Utamakan objek, lokasi, alam, arsitektur, detail aktivitas tanpa wajah, benda simbolis, dan visual konseptual yang relevan.
    - Gunakan manusia HANYA jika audio secara eksplisit menyebut orang/karakter atau tindakan manusia yang memang perlu divisualisasikan.
    - Jika manusia memang disebut, tampilkan seperlunya; utamakan wide shot, siluet, tampak belakang, atau tangan. Hindari close-up wajah dan portrait.
    - Jangan menambahkan perempuan, laki-laki, anak, pasangan, atau keluarga jika tidak disebutkan dalam audio.
    - Jangan mengganti kata konkret dengan visual yang tidak berhubungan. Contoh: "ibu" boleh divisualisasikan sebagai ibu; "hujan" harus hujan; "doa" dapat berupa sajadah/tangan berdoa; "waktu" dapat berupa jam.
    - Untuk konsep abstrak seperti dosa, penyesalan, kesabaran, atau kematian, gunakan simbol visual yang relevan tanpa otomatis menampilkan wajah/orang.
    - Untuk bencana, tampilkan bencana dan dampaknya; untuk surga/neraka gunakan visual simbolis yang menghormati keyakinan Islam.
    - Jangan menggambarkan Allah atau para nabi.
    - Jika perempuan harus ditampilkan, wajib berhijab menutup rambut dan leher serta berpakaian sopan.
    - Jangan tambahkan simbol agama lain yang tidak disebut atau tidak relevan.
    - Tidak boleh ada tulisan, subtitle, logo, watermark, atau tipografi di gambar.
    - Image prompt berbahasa Inggris, spesifik terhadap scene, dan WAJIB mengikuti visual style yang dipilih: ${styleInstructions}
    - Jangan menulis "photorealistic" kecuali style yang dipilih adalah photorealistic atau documentary.
    - CHARACTER CONTINUITY: sebelum membuat daftar scene, identifikasi karakter yang benar-benar disebut audio beserta ciri visual tetapnya. Jika karakter yang sama muncul lagi, ulangi ciri yang sama secara eksplisit di setiap imagePrompt (rentang usia, warna kulit, bentuk rambut atau hijab, pakaian, warna pakaian, dan detail pembeda). Jangan mengubah wajah, pakaian, usia, atau identitas karakter antar-scene. Jika karakter tidak disebut audio, jangan menciptakan karakter manusia.
    - STYLE CONTINUITY: semua imagePrompt harus memakai gaya render, palet warna, material, pencahayaan, dan tingkat detail yang konsisten. Hanya subjek, aksi, dan lokasi yang berubah sesuai narasi.
    - Komposisi ${sceneAspect}, satu frame sinematik, tanpa teks.

    KEYWORD:
    - keyword singkat, spesifik, bahasa Inggris, dan sesuai objek/kejadian scene.
    - Hindari keyword generik seperti nature, landscape, beautiful scenery kecuali memang disebut audio.

    KELUARAN:
    Hanya JSON array valid tanpa markdown.
    Setiap item wajib memiliki:
    {
      "start": 0.0,
      "end": 3.5,
      "text": "transkrip asli yang terdengar",
      "keyword": "specific subject or event",
      "imagePrompt": "A precise visual description of this exact narration segment"
    }
  `;

  let aiResponseText = null;
  let successfulModel = '';

  // ----------------------------------------------------------
  // GEMINI MODEL FALLBACK
  // ----------------------------------------------------------

  const geminiMaxAttempts = Math.max(1, Number.parseInt(process.env.GEMINI_RETRIES_PER_MODEL || '2', 10) || 2);

  for (const modelName of [...new Set(geminiModels.filter(Boolean))]) {
    for (let attempt = 1; attempt <= geminiMaxAttempts; attempt++) {
      try {
        console.log(
          `[2/4] Menganalisis audio dengan Gemini ${modelName} (percobaan ${attempt}/${geminiMaxAttempts})`
        );

        const aiResponse = await ai.models.generateContent({
          model: modelName,
          contents: [
            {
              inlineData: {
                mimeType: 'audio/mp3',
                data: audioBase64
              }
            },
            prompt
          ]
        });

        if (!aiResponse?.text) {
          throw new Error('Gemini mengembalikan respons kosong.');
        }

        aiResponseText = aiResponse.text;
        successfulModel = modelName;
        console.log(`[Gemini] Berhasil menggunakan model ${successfulModel}`);
        break;
      } catch (error) {
        console.warn(
          `[Gemini] Model ${modelName}, percobaan ${attempt}/${geminiMaxAttempts} gagal: ${error.message}`
        );

        if (attempt < geminiMaxAttempts) {
          const delayMs = attempt * 3000;
          console.log(`[Gemini] Retry dalam ${delayMs / 1000} detik...`);
          await new Promise(resolve => setTimeout(resolve, delayMs));
        }
      }
    }

    if (aiResponseText) break;
    console.warn(`[Gemini] Beralih ke model berikutnya setelah ${modelName} gagal.`);
  }

  if (!aiResponseText) {
    throw new Error(
      'Semua model Gemini gagal memproses audio.'
    );
  }

  // ----------------------------------------------------------
  // PARSE JSON
  // ----------------------------------------------------------

  let rawJson = aiResponseText.trim();

  rawJson = rawJson
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '');

  const parsedSegments = JSON.parse(rawJson);

  if (!Array.isArray(parsedSegments) || parsedSegments.length === 0) {
    throw new Error('Gemini tidak menghasilkan segment audio yang valid.');
  }

  // Validasi durasi audio asli agar timestamp AI tidak melewati audio.
  let audioDuration = null;
  try {
    const { stdout } = await execAsync(
      `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${audioPath}"`
    );
    const measuredDuration = Number(stdout.trim());
    if (Number.isFinite(measuredDuration) && measuredDuration > 0) {
      audioDuration = measuredDuration;
    }
  } catch (error) {
    console.warn('[Audio Duration] ffprobe tidak tersedia, validasi durasi dilewati:', error.message);
  }

  // Pertahankan urutan ucapan. Overlap kecil dirapikan pada batas scene,
  // sedangkan timestamp yang mundur atau di luar audio dianggap kesalahan.
  let previousStart = -1;
  let previousEnd = 0;
  const normalizedSegments = [];

  for (let index = 0; index < parsedSegments.length; index += 1) {
    const segment = parsedSegments[index];
    let start = Number(segment.start);
    let end = Number(segment.end);
    const text = String(segment.text || '').trim();

    if (!Number.isFinite(start) || !Number.isFinite(end) || !text) {
      throw new Error(`Scene ${index + 1}: timestamp atau teks tidak valid.`);
    }
    if (start < 0 || end <= start) {
      throw new Error(`Scene ${index + 1}: rentang waktu tidak valid.`);
    }
    if (start < previousStart) {
      throw new Error(`Urutan timestamp mundur pada scene ${index + 1}; render dibatalkan agar tidak salah sinkron.`);
    }
    if (audioDuration && start >= audioDuration) {
      if (!recoverTimestampOutOfRange) {
        throw new Error(`Scene ${index + 1} dimulai setelah audio berakhir.`);
      }

      // Khusus input URL Instagram: timestamp awal Gemini bisa meleset.
      // Beri rentang sementara berdasarkan urutan scene agar second-pass
      // alignment tetap dapat mencocokkan teks ke audio asli.
      const slot = audioDuration / parsedSegments.length;
      start = index * slot;
      end = (index + 1) * slot;
      console.warn(`[IG URL] Timestamp awal scene ${index + 1} di luar audio; memakai rentang sementara untuk alignment.`);
    }

    if (audioDuration) end = Math.min(end, audioDuration);
    if (index > 0 && start < previousEnd) {
      // Hanya rapikan overlap dengan memotong akhir scene sebelumnya.
      normalizedSegments[index - 1].end = start;
    }
    if (end <= start) {
      throw new Error(`Scene ${index + 1} terlalu pendek setelah validasi timestamp.`);
    }

    previousStart = start;
    previousEnd = end;
    normalizedSegments.push({ ...segment, start, end, text });
  }

  const validNormalizedSegments = normalizedSegments.filter(
    segment => segment.end - segment.start >= 0.12
  );
  normalizedSegments.splice(0, normalizedSegments.length, ...validNormalizedSegments);

  if (!normalizedSegments.length) {
    throw new Error('Tidak ada scene valid setelah validasi timestamp.');
  }

  // ----------------------------------------------------------
  // SECOND-PASS AUDIO ALIGNMENT
  // Gemini diminta memeriksa ulang waktu setiap potongan terhadap audio
  // dengan teks verbatim yang sudah dihasilkan. Jika pass ini gagal atau
  // hasilnya tidak valid, timestamp awal tetap dipakai.
  // ----------------------------------------------------------

  if (audioDuration) {
    try {
      const alignmentInput = normalizedSegments.map((segment, index) => ({
        index,
        text: segment.text
      }));

      const alignmentPrompt = `
        Tugas: lakukan forced timestamp alignment terhadap audio terlampir.
        Daftar teks di bawah sudah merupakan transkrip verbatim dan TIDAK BOLEH diubah.
        Cocokkan setiap teks dengan posisi ucapan yang benar-benar terdengar pada audio.
        Kembalikan hanya JSON array valid dengan jumlah item dan urutan yang SAMA.
        Setiap item wajib berisi index, start, end.
        start dan end adalah detik desimal dengan presisi 0.1 detik.
        start adalah saat kata pertama pada potongan mulai diucapkan.
        end adalah saat kata terakhir pada potongan selesai diucapkan.
        Jangan membagi, menggabungkan, menghapus, atau mengubah teks.
        Jangan membuat timestamp merata atau membulatkan ke detik bulat.
        Jangan membuat overlap. Pertahankan jeda alami yang benar-benar terdengar.
        Durasi audio: ${audioDuration.toFixed(2)} detik.
        Teks yang harus disejajarkan:
        ${JSON.stringify(alignmentInput)}
      `;

      const alignmentResponse = await ai.models.generateContent({
        model: successfulModel,
        contents: [
          {
            inlineData: {
              mimeType: 'audio/mp3',
              data: audioBase64
            }
          },
          alignmentPrompt
        ]
      });

      let alignmentJson = String(alignmentResponse?.text || '').trim()
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/, '');
      const alignedTimes = JSON.parse(alignmentJson);

      if (!Array.isArray(alignedTimes) || alignedTimes.length !== normalizedSegments.length) {
        throw new Error('Jumlah hasil alignment tidak sama dengan jumlah scene.');
      }

      let alignedPreviousEnd = 0;
      const checkedTimes = alignedTimes.map((item, index) => {
        const start = Number(item.start);
        const end = Number(item.end);
        if (
          Number(item.index) !== index ||
          !Number.isFinite(start) ||
          !Number.isFinite(end) ||
          start < 0 ||
          end <= start ||
          end > audioDuration + 0.2 ||
          (index > 0 && start < alignedPreviousEnd - 0.08)
        ) {
          throw new Error(`Timestamp alignment scene ${index + 1} tidak valid.`);
        }
        alignedPreviousEnd = end;
        return { start, end };
      });

      checkedTimes.forEach((time, index) => {
        normalizedSegments[index].start = time.start;
        normalizedSegments[index].end = time.end;
      });

      console.log(`[Audio Alignment] Berhasil memeriksa ulang ${checkedTimes.length} scene menggunakan ${successfulModel}.`);
    } catch (alignmentError) {
      console.warn('[Audio Alignment] Gagal; memakai timestamp awal Gemini:', alignmentError.message);
    }

    // Pastikan composition Remotion tidak memotong bagian akhir audio.
    const lastSegment = normalizedSegments[normalizedSegments.length - 1];
    if (lastSegment.end < audioDuration) {
      lastSegment.end = audioDuration;
    }
  }

  // ----------------------------------------------------------
  // IMAGE GENERATION
  // FLUX -> PIXABAY -> PEXELS
  // ----------------------------------------------------------

  console.log('[3/4] Memproses gambar setiap scene...');

  const subtitlesData = [];
  const { folderName: videoFolderName, folderPath: videoFolderPath } = createVideoImageFolder();
  console.log(`[Images] Semua gambar video ini disimpan di public/images/${videoFolderName}/`);

  for (let i = 0; i < normalizedSegments.length; i++) {
    const seg = normalizedSegments[i];

    const start = Number(seg.start);
    const end = Number(seg.end);

    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      end <= start
    ) {
      throw new Error(
        `Waktu segment ke-${i + 1} tidak valid.`
      );
    }

    const keyword = String(
      seg.keyword || seg.text || 'cinematic Islamic scene'
    ).trim();

    const imagePrompt = String(
      seg.imagePrompt ||
      `Cinematic photorealistic visual representing: ${seg.text}. ` +
      'Respectful Islamic atmosphere, ' + sceneAspect + ' composition.'
    ).trim();

    console.log(
      `[Image ${i + 1}/${parsedSegments.length}] ${seg.text}`
    );

    console.log(`[Keyword]: ${keyword}`);
    console.log(`[Image Prompt]: ${imagePrompt}`);

    const imagePath = await fetchVerticalNatureImage(
      imagePrompt,
      keyword,
      i,
      videoFolderPath,
      videoFolderName,
      visualStyle
    );

    subtitlesData.push({
      start,
      end,
      text: String(seg.text || '').trim(),
      keyword,
      imagePrompt,
      image: imagePath
    });
  }

  // Simpan manifest agar folder dapat dikenali sebagai satu hasil video.
  fs.writeFileSync(
    path.join(videoFolderPath, 'manifest.json'),
    JSON.stringify({
      videoFolder: videoFolderName,
      generatedAt: new Date().toISOString(),
      audioFile: 'audio.mp3',
      sceneCount: subtitlesData.length,
      scenes: subtitlesData.map(({ start, end, text, image, keyword }) => ({
        start, end, text, keyword, image
      }))
    }, null, 2),
    'utf8'
  );

  // Setelah generasi video baru berhasil, hapus folder aset video lama.
  // Folder aktif dipertahankan; folder lain yang bukan video-* tidak disentuh.
  for (const entry of fs.readdirSync(imagesDir, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith('video-') && entry.name !== videoFolderName) {
      fs.rmSync(path.join(imagesDir, entry.name), { recursive: true, force: true });
      console.log(`[Cleanup] Folder gambar lama dihapus: ${entry.name}`);
    }
  }

  // Penanda folder aset untuk video yang terakhir diproses.
  fs.writeFileSync(
    path.join(imagesDir, 'LATEST.json'),
    JSON.stringify({
      videoFolder: videoFolderName,
      folder: `public/images/${videoFolderName}/`,
      generatedAt: new Date().toISOString(),
      sceneCount: subtitlesData.length
    }, null, 2),
    'utf8'
  );

  // ----------------------------------------------------------
  // SAVE SUBTITLES
  // ----------------------------------------------------------

  const subtitlesPath = path.join(
    publicDir,
    'subtitles.json'
  );

  fs.writeFileSync(
    subtitlesPath,
    JSON.stringify(subtitlesData, null, 2),
    'utf8'
  );

  const fullTranscript = subtitlesData
    .map(item => item.text)
    .join(' ');

  const transcriptPath = path.join(
    publicDir,
    'transcript.txt'
  );

  fs.writeFileSync(
    transcriptPath,
    fullTranscript,
    'utf8'
  );

  console.log(
    '[4/4] subtitles.json dan transcript.txt berhasil dibuat.'
  );

  // ----------------------------------------------------------
  // GIT PUSH
  // ----------------------------------------------------------

  let gitStatusMessage = 'Selesai tanpa Git Push.';

  if (autoPushGit) {
    try {
      console.log('[Git] Mengirim hasil ke GitHub...');

      await execAsync(
        'git add public/audio.mp3 public/subtitles.json public/transcript.txt public/images'
      );

      const { stdout: statusOutput } = await execAsync(
        'git status --porcelain'
      );

      if (statusOutput.trim()) {
        await execAsync(
          'git commit -m "chore: update audio, subtitles and scene images"'
        );

        await execAsync('git push');

        gitStatusMessage =
          'Berhasil push ke GitHub! GitHub Actions dapat memulai render video.';
      } else {
        gitStatusMessage =
          'Tidak ada perubahan file untuk di-push.';
      }

    } catch (gitError) {
      console.warn('[Git Warning]:', gitError.message);

      gitStatusMessage =
        `Pemrosesan lokal berhasil, Git push gagal: ${gitError.message}`;
    }
  }

  return {
    success: true,
    message: 'Pemrosesan audio dan gambar berhasil!',
    modelUsed: successfulModel,
    visualStyle,
    gitStatus: gitStatusMessage,
    transcript: fullTranscript,
    subtitles: subtitlesData
  };
}

// ============================================================
// INSTAGRAM PROCESSING
// ============================================================

async function processInstagram(igUrl, autoPushGit = true, visualStyle = 'cinematic-3d') {
  try {
    console.log('[IG URL] URL diterima:', igUrl);

    if (!igUrl || typeof igUrl !== 'string') {
      throw new Error('URL Instagram kosong atau tidak valid.');
    }

    const parsedUrl = new URL(igUrl.trim());

    if (
      !['instagram.com', 'www.instagram.com'].includes(parsedUrl.hostname) ||
      !['http:', 'https:'].includes(parsedUrl.protocol)
    ) {
      throw new Error('URL Instagram tidak valid.');
    }

    const audioPath = path.join(publicDir, 'audio.mp3');

    if (fs.existsSync(audioPath)) {
      fs.unlinkSync(audioPath);
    }

    console.log('[IG URL] Menjalankan yt-dlp...');

    const safeUrl = parsedUrl.toString();

    await execAsync(
      `yt-dlp --js-runtimes node -x --audio-format mp3 -o "${audioPath}" "${safeUrl}"`
    );

    if (!fs.existsSync(audioPath)) {
      throw new Error('Audio Instagram gagal diunduh.');
    }

    console.log('[IG URL] Audio berhasil diunduh.');

    return await executePipeline(autoPushGit, visualStyle, { recoverTimestampOutOfRange: true });

  } catch (error) {
    console.error('[Process Instagram Error]:', error);
    throw error;
  }
}

// ============================================================
// ENDPOINT 1: UPLOAD AUDIO
// ============================================================

app.post(
  '/api/upload-audio',
  upload.single('audio'),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'Tidak ada file audio yang diunggah.'
        });
      }

      const autoPushGit = req.body.autoPush === 'true';

      console.log('[1/4] Audio berhasil disimpan.');

      const result = await executePipeline(autoPushGit);

      return res.json(result);

    } catch (error) {
      console.error('[Upload Error]:', error);

      return res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }
);

// ============================================================
// ENDPOINT 2: PROCESS VIDEO URL
// ============================================================

app.post('/api/process-url', async (req, res) => {
  try {
    const { videoUrl, autoPush } = req.body;

    if (!videoUrl) {
      return res.status(400).json({
        success: false,
        message: 'Parameter videoUrl tidak boleh kosong.'
      });
    }

    const parsedUrl = new URL(videoUrl);

    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new Error('URL video tidak valid.');
    }

    console.log('[URL] Mengunduh audio:', videoUrl);

    const audioPath = path.join(publicDir, 'audio.mp3');

    if (fs.existsSync(audioPath)) {
      fs.unlinkSync(audioPath);
    }

    await execAsync(
      `yt-dlp --js-runtimes node -x --audio-format mp3 -o "${audioPath}" "${parsedUrl.toString()}"`
    );

    if (!fs.existsSync(audioPath)) {
      throw new Error('Gagal mengekstrak audio dari tautan.');
    }

    const autoPushGit =
      autoPush === true || autoPush === 'true';

    const result = await executePipeline(autoPushGit);

    return res.json(result);

  } catch (error) {
    console.error('[URL Error]:', error);

    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ============================================================
// ENDPOINT 3: PROCESS INSTAGRAM URL
// ============================================================

app.post('/api/process-ig-url', async (req, res) => {
  try {
    const { igUrl, autoPush, visualStyle } = req.body;

    if (!igUrl) {
      return res.status(400).json({
        success: false,
        message: 'Parameter igUrl tidak boleh kosong.'
      });
    }

    const autoPushGit =
      autoPush === true || autoPush === 'true';

    const result = await processInstagram(
      igUrl,
      autoPushGit,
      visualStyle
    );

    return res.json(result);

  } catch (error) {
    console.error('[IG URL Error]:', error);

    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Dashboard YouTube Agent berbagi Express app dan proses yang sama.
// File HTML disajikan oleh express.static(publicDir) yang sudah aktif di atas.
registerYouTubeDashboardRoutes(app);
registerYouTubeGrowthRoutes(app);

// ============================================================
// START SERVER
// ============================================================

if (process.env.SKIP_HTTP_SERVER !== 'true') {
  app.listen(PORT, () => {
    console.log(
      `Server Auto-Shorts berjalan di http://localhost:${PORT}`
    );
  });
}

// WhatsApp tidak dijalankan dari server.js.
// Jalankan service WhatsApp secara terpisah jika memang diperlukan.
