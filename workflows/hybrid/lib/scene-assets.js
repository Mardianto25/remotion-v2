import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';
import { readJson, writeJson, updateJob, duration } from './process.js';

const execFileAsync = promisify(execFile);
const run = (cmd,args) => execFileAsync(cmd,args,{maxBuffer:20*1024*1024});

function cleanJson(text) {
  return String(text||'').trim().replace(/^```json\s*/i,'').replace(/^```\s*/,'').replace(/\s*```$/,'');
}

export async function buildSceneAssets({jobDir, finalAudioPath, analysis, editorial}) {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY belum tersedia.');
  if (!process.env.CF_ACCOUNT_ID || !process.env.CF_API_TOKEN) throw new Error('CF_ACCOUNT_ID dan CF_API_TOKEN wajib tersedia untuk visual Hybrid.');
  const ai = new GoogleGenAI({apiKey:process.env.GEMINI_API_KEY});
  const finalDuration = await duration(finalAudioPath);
  const prompt = `Buat storyboard visual untuk video renungan Islam vertikal 9:16 berdurasi ${finalDuration.toFixed(2)} detik. Buat 8-12 scene berurutan yang menutup seluruh durasi. Output JSON murni array [{ "start":0,"end":10,"text":"subtitle bahasa Indonesia singkat dari narasi yang sesuai rentang waktu","imagePrompt":"prompt gambar cinematic 3D detail dalam bahasa Inggris, satu momen visual, karakter konsisten, modest clothing, no text"}]. Konteks: ${JSON.stringify({topic:analysis.topic,transcript:analysis.transcript,hook:editorial.hook,commentary:editorial.commentary,closing:editorial.closing})}. Dilarang menggambarkan Allah atau nabi. Jangan tambahkan ayat/hadits. Timestamp harus berurutan, tidak overlap, mencakup 0 sampai ${finalDuration.toFixed(2)} detik. Jaga karakter utama sama di semua scene.`;
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const response = await ai.models.generateContent({model,contents:prompt});
  let scenes = JSON.parse(cleanJson(response.text));
  if (!Array.isArray(scenes) || scenes.length < 3) throw new Error('Storyboard Gemini tidak valid.');
  scenes = scenes.map((s,i)=>({...s,start:Number(s.start),end:Number(s.end),text:String(s.text||'').trim(),imagePrompt:String(s.imagePrompt||'').trim()}));
  let prev=0;
  for (let i=0;i<scenes.length;i++) {
    const s=scenes[i];
    if (!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.start<prev-0.05||s.end<=s.start||!s.text||!s.imagePrompt||s.end>finalDuration+0.5) throw new Error(`Storyboard scene ${i+1} memiliki timestamp/prompt tidak valid.`);
    prev=s.end;
  }
  scenes[0].start=0;
  scenes[scenes.length-1].end=finalDuration;
  const imageDir=path.join(jobDir,'visuals');
  await fs.mkdir(imageDir,{recursive:true});
  const endpoint=`https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/ai/run/@cf/black-forest-labs/flux-1-schnell`;
  for (let i=0;i<scenes.length;i++) {
    const s=scenes[i];
    const imagePrompt = `High-end cinematic 3D animated film still, emotionally expressive, realistic detailed 3D characters, volumetric cinematic lighting, vertical 9:16 composition. ${s.imagePrompt}. Respectful Islamic context, modest clothing, no depiction of Allah or prophets, no text, no letters, no logo, no watermark.`;
    const res=await fetch(endpoint,{method:'POST',headers:{Authorization:`Bearer ${process.env.CF_API_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify({prompt:imagePrompt,steps:4})});
    if(!res.ok) throw new Error(`Cloudflare image scene ${i+1} gagal (${res.status}): ${(await res.text()).slice(0,500)}`);
    const type=res.headers.get('content-type')||'';
    let bytes;
    if(type.includes('application/json')) {
      const data=await res.json();
      if(data.success===false) throw new Error(`Cloudflare image scene ${i+1}: ${JSON.stringify(data.errors||data).slice(0,500)}`);
      const b64=data.result?.image || data.result?.data?.[0];
      if(!b64) throw new Error('Response Cloudflare tidak berisi image.');
      bytes=Buffer.from(b64,'base64');
    } else bytes=Buffer.from(await res.arrayBuffer());
    if(!bytes.length) throw new Error(`Image scene ${i+1} kosong.`);
    const fileName=`scene-${String(i+1).padStart(2,'0')}.png`;
    await fs.writeFile(path.join(imageDir,fileName),bytes);
    s.image=`visuals/${fileName}`;
  }
  const subtitles=scenes.map(({start,end,text,image})=>({start,end,text,image}));
  await writeJson(path.join(jobDir,'visuals','subtitles.json'),subtitles);
  await writeJson(path.join(jobDir,'visuals','storyboard.json'),scenes);
  await updateJob(jobDir,{status:'assets_ready',visuals:{sceneCount:scenes.length,subtitles:'visuals/subtitles.json'}});
  return {scenes:subtitles,finalDuration};
}
