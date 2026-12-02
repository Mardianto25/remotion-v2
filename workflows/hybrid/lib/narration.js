import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';
const execFileAsync=promisify(execFile);

async function toMp3(pcmBase64,outputPath){
  const raw=Buffer.from(pcmBase64,'base64');
  if(!raw.length) throw new Error('Gemini TTS mengembalikan audio kosong.');
  const dir=path.dirname(outputPath); await fs.mkdir(dir,{recursive:true});
  const wavPath=outputPath.replace(/\.mp3$/i,'.wav');
  await fs.writeFile(wavPath,raw);
  await execFileAsync('ffmpeg',['-y','-f','s16le','-ar','24000','-ac','1','-i',wavPath,'-codec:a','libmp3lame','-q:a','3',outputPath]);
  await fs.unlink(wavPath).catch(()=>{});
}

export async function generateNarration({jobDir,editorial}){
  const apiKeys=[...new Set([process.env.GEMINI_API_KEY,process.env.GEMINI_API_KEY_V2].filter(Boolean))];
  if(!apiKeys.length) throw new Error('GEMINI_API_KEY atau GEMINI_API_KEY_V2 belum tersedia.');
  const clients=apiKeys.map(apiKey=>new GoogleGenAI({apiKey}));
  const dir=path.join(jobDir,'narration'); await fs.mkdir(dir,{recursive:true});
  const model=process.env.GEMINI_TTS_MODEL||'gemini-2.5-flash-preview-tts';
  const voice=process.env.GEMINI_TTS_VOICE||'Kore';
  const outputs={};

  for(const role of ['hook','commentary','closing']){
    const text=String(editorial[role]||'').trim();
    if(!text) throw new Error(`Teks ${role} kosong.`);
    const request={
      model,
      contents:[{parts:[{text:`Bacakan dalam bahasa Indonesia dengan suara narator pria dewasa, hangat, tenang, reflektif, artikulasi jelas dan tempo natural. Jangan menambahkan kata. Teks: ${text}`}]}],
      config:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:voice}}}}
    };
    let response=null;
    const failures=[];
    for(let i=0;i<clients.length;i++){
      try{
        console.log(`[Hybrid] TTS ${role}: mencoba Gemini API key ${i+1} (model ${model}).`);
        response=await clients[i].models.generateContent(request);
        break;
      }catch(error){
        failures.push(`key ${i+1}: ${error.message}`);
        console.warn(`[Hybrid] TTS ${role} gagal dengan API key ${i+1}: ${error.message}`);
        if(i===clients.length-1) throw new Error(`Semua API key Gemini gagal untuk TTS ${role}. ${failures.join(' | ')}`);
        console.warn(`[Hybrid] Beralih ke API key Gemini ${i+2}.`);
      }
    }
    const part=response?.candidates?.[0]?.content?.parts?.find(p=>p.inlineData?.data);
    if(!part) throw new Error(`Gemini TTS tidak menghasilkan audio untuk ${role}.`);
    const outputPath=path.join(dir,`${role}.mp3`);
    await toMp3(part.inlineData.data,outputPath,part.inlineData.mimeType);
    outputs[role]=outputPath;
  }
  return outputs;
}
