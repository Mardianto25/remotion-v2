import path from 'node:path';
import sharp from 'sharp';
import {generateTextWithFallback} from '../workflows/hybrid/lib/ai-text.js';
import {readJson,updateJob} from '../workflows/hybrid/lib/process.js';
const jobId=process.argv[2];
if(!jobId) throw new Error('Usage: node scripts/generate-hybrid-thumbnail.js <jobId>');
const root=process.cwd(),jobDir=path.join(root,'data','hybrid-jobs',jobId);
const editorial=await readJson(path.join(jobDir,'editorial','editorial.json'));
const storyboard=await readJson(path.join(jobDir,'visuals','storyboard.json'));
const generated=await generateTextWithFallback({
  geminiModel:process.env.GEMINI_MODEL||'gemini-2.5-flash',
  task:'thumbnail-title',
  prompt:`Buat judul thumbnail YouTube Shorts bahasa Indonesia maksimal 5 kata, kuat tetapi tidak menyesatkan, berdasarkan topik: ${editorial.title||editorial.hook}. Keluarkan judul saja.`
});
const title=String(generated.text||'Renungan Hari Ini').replace(/[\r\n"']/g,' ').trim().slice(0,70);
const first=storyboard[Math.floor(storyboard.length/2)];
const imagePath=path.join(jobDir,first.image);
const output=path.join(jobDir,'render','thumbnail.jpg');
const svg=Buffer.from(`<svg width="1080" height="1920"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".88"/></linearGradient></defs><rect width="1080" height="1920" fill="url(#g)"/><text x="540" y="1510" text-anchor="middle" font-family="Arial" font-size="92" font-weight="bold" fill="white" stroke="#111" stroke-width="3" paint-order="stroke" >${title.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</text></svg>`);
await sharp(imagePath).resize(1080,1920,{fit:'cover'}).composite([{input:svg}]).jpeg({quality:92}).toFile(output);
await updateJob(jobDir,{thumbnail:{file:path.relative(jobDir,output),title,aiProvider:generated.provider,aiModel:generated.model}});
console.log(output);
