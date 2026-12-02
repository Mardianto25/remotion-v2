import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';

const execFileAsync = promisify(execFile);
const ROOT = process.cwd();
const JOB_ROOT = path.join(ROOT, 'data', 'hybrid-jobs');

async function run(command, args, options = {}) {
  const { stdout, stderr } = await execFileAsync(command, args, {
    cwd: ROOT, maxBuffer: 20 * 1024 * 1024, ...options
  });
  if (stderr?.trim()) console.log(stderr.trim());
  return stdout.trim();
}

async function duration(file) {
  const value = await run('ffprobe', ['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file]);
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error('FFprobe tidak dapat membaca durasi audio.');
  return n;
}

function safeJobId(value) {
  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(value)) throw new Error('jobId tidak valid.');
  return value;
}

async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value, null, 2));
}
async function readJson(file) { return JSON.parse(await fs.readFile(file, 'utf8')); }

async function updateJob(jobDir, patch) {
  const file = path.join(jobDir, 'production.json');
  const current = await readJson(file);
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  await writeJson(file, next);
  return next;
}

function parseInstagramUrl(input) {
  const url = new URL(input);
  if (!['instagram.com','www.instagram.com'].includes(url.hostname) || !['http:','https:'].includes(url.protocol)) {
    throw new Error('URL harus berasal dari instagram.com.');
  }
  const match = url.pathname.match(/^\/(?:reel|p|tv)\/([A-Za-z0-9_-]+)/);
  if (!match) throw new Error('URL bukan URL Reel/Post Instagram yang dikenali.');
  return { url: `https://www.instagram.com/reel/${match[1]}/`, shortcode: match[1] };
}

export async function ingest({ jobId, instagramUrl }) {
  const id = safeJobId(jobId);
  const parsed = parseInstagramUrl(instagramUrl);
  const jobDir = path.join(JOB_ROOT, id);
  const sourceDir = path.join(jobDir, 'source');
  await fs.mkdir(sourceDir, { recursive: true });
  const productionFile = path.join(jobDir, 'production.json');
  let production;
  try { production = await readJson(productionFile); }
  catch {
    production = {
      jobId: id, mode: 'hybrid', status: 'created',
      source: { type: 'instagram', url: parsed.url, shortcode: parsed.shortcode, permissionStatus: 'user_confirmed', permissionEvidence: null },
      audioPolicy: { originalAudioRole: 'main', ttsRoles: ['hook','commentary','closing'] },
      production: { visualStyle: 'cinematic-3d', aspectRatio: '9:16', minDurationSeconds: 115, maxDurationSeconds: 125 },
      publishing: { approvalRequired: false, autoUpload: true, privacyMode: 'private_scheduled' },
      createdAt: new Date().toISOString()
    };
  }
  if (production.source.permissionStatus !== 'user_confirmed') throw new Error('Izin penggunaan audio belum dikonfirmasi. Ingestion diblokir.');
  await writeJson(productionFile, production);

  const audioPath = path.join(sourceDir, 'source-audio.mp3');
  await run('yt-dlp', ['--js-runtimes','node','-x','--audio-format','mp3','--no-playlist','-o',audioPath,parsed.url]);
  const stat = await fs.stat(audioPath);
  if (!stat.size) throw new Error('Audio sumber kosong.');
  const audioDuration = await duration(audioPath);
  await writeJson(path.join(sourceDir,'source-metadata.json'), {
    url: parsed.url, shortcode: parsed.shortcode, audioFile: 'source-audio.mp3',
    bytes: stat.size, durationSeconds: audioDuration, downloadedAt: new Date().toISOString()
  });
  await updateJob(jobDir, { status: 'ingested', source: { ...production.source, url: parsed.url, shortcode: parsed.shortcode } });
  return { jobDir, audioPath, audioDuration };
}

export async function analyze({ jobDir, audioPath, audioDuration }) {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY belum tersedia.');
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const audioBase64 = (await fs.readFile(audioPath)).toString('base64');
  const prompt = `Dengarkan audio ini sebagai sumber kebenaran. Kembalikan JSON object murni: {"transcript":"transkrip verbatim lengkap","topic":"tema utama","segments":[{"start":0.0,"end":1.0,"text":"kalimat persis","keyword":"kata kunci visual","imagePrompt":"deskripsi visual relevan"}],"religiousReferences":[{"claim":"klaim agama yang disebut","reference":"rujukan jika terdengar jelas","confidence":"verified|uncertain"}]}. Jangan mengarang kata atau dalil. Jangan menebak nama penceramah. Segmen harus berurutan, tidak overlap, dan berada dalam 0..${audioDuration.toFixed(2)} detik. Jika rujukan tidak jelas, tulis uncertain. Audio target durasi ${audioDuration.toFixed(2)} detik.`;
  const models = (process.env.GEMINI_MODELS || 'gemini-2.5-flash,gemini-2.0-flash').split(',').map(x=>x.trim()).filter(Boolean);
  let raw, modelUsed, lastError;
  for (const model of models) {
    try {
      const response = await ai.models.generateContent({ model, contents: [{ inlineData: { mimeType: 'audio/mp3', data: audioBase64 } }, prompt] });
      raw = String(response.text || '').trim().replace(/^\`\`\`json\s*/i,'').replace(/^\`\`\`\s*/,'').replace(/\s*\`\`\`$/,'');
      modelUsed = model; break;
    } catch (e) { lastError = e; console.warn(`[Hybrid] ${model} failed: ${e.message}`); }
  }
  if (!raw) throw new Error(`Semua model Gemini gagal: ${lastError?.message || 'no response'}`);
  const analysis = JSON.parse(raw);
  if (!analysis.transcript?.trim() || !Array.isArray(analysis.segments) || !analysis.segments.length) throw new Error('Output analisis tidak memenuhi schema minimum.');
  let previousEnd = 0;
  analysis.segments = analysis.segments.map((s,i)=>{
    const start=Number(s.start), end=Number(s.end), text=String(s.text||'').trim();
    if (!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>audioDuration+0.25||start<previousEnd-0.05||!text) throw new Error(`Segmen audio #${i+1} memiliki timestamp tidak valid.`);
    previousEnd=end;
    return { ...s, start, end, text };
  });
  analysis.modelUsed=modelUsed;
  analysis.audioDuration=audioDuration;
  await writeJson(path.join(jobDir,'analysis','sermon-analysis.json'),analysis);
  await fs.writeFile(path.join(jobDir,'analysis','transcript.txt'),analysis.transcript,'utf8');
  const production=await readJson(path.join(jobDir,'production.json'));
  await updateJob(jobDir,{status:'analyzed',analysis:{model:modelUsed,segmentCount:analysis.segments.length}});
  return analysis;
}

export async function createEditorial({ jobDir, analysis }) {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY belum tersedia.');
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const prompt = `Buat editorial video renungan Islam bahasa Indonesia untuk Shorts 115-125 detik. Data sumber: ${JSON.stringify({topic:analysis.topic,transcript:analysis.transcript,references:analysis.religiousReferences})}. Output JSON murni {"hook":"...","commentary":"...","closing":"...","title":"...","description":"...","hashtags":["#shorts"],"factCheckStatus":"needs_review","editorialNotes":"..."}. Jangan menulis ulang seolah-olah ucapan penceramah. Hook/commentary/closing harus original dan jelas terpisah dari kutipan audio. Jangan menambah ayat, hadits, nomor, perawi, atau derajat hadits yang tidak terverifikasi. Jika ada klaim agama yang tidak jelas, tandai needs_review dan gunakan bahasa reflektif tanpa atribusi.`;
  const model=process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const response=await ai.models.generateContent({model,contents:prompt});
  const raw=String(response.text||'').trim().replace(/^\`\`\`json\s*/i,'').replace(/^\`\`\`\s*/,'').replace(/\s*\`\`\`$/,'');
  const editorial=JSON.parse(raw);
  for (const key of ['hook','commentary','closing']) if (!String(editorial[key]||'').trim()) throw new Error(`Editorial ${key} kosong.`);
  editorial.factCheckStatus='needs_review';
  await writeJson(path.join(jobDir,'editorial','editorial.json'),editorial);
  await updateJob(jobDir,{status:'editorial_ready',editorial:{model,factCheckStatus:'needs_review'}});
  return editorial;
}

export async function validateJob({ jobDir, analysis, editorial, audioDuration }) {
  const issues=[];
  if (!analysis?.segments?.length) issues.push('Tidak ada segmen sumber.');
  if (!editorial?.hook || !editorial?.commentary || !editorial?.closing) issues.push('Narasi editorial belum lengkap.');
  if (audioDuration < 1) issues.push('Audio sumber tidak valid.');
  const job=await readJson(path.join(jobDir,'production.json'));
  if (job.source.permissionStatus!=='user_confirmed') issues.push('Izin penggunaan audio belum dikonfirmasi.');
  if (issues.length) throw new Error('Hybrid validation failed: '+issues.join('; '));
  await updateJob(jobDir,{status:'validated',validation:{passed:true,checkedAt:new Date().toISOString(),note:'Religious references remain flagged for human/editorial fact review; publishing is automated after technical checks.'}});
  return true;
}

export { JOB_ROOT, writeJson, readJson, updateJob, duration };
