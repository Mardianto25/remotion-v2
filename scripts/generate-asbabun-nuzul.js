import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { GoogleGenAI } from '@google/genai';
import { episode001 } from '../src/asbabun-nuzul/episode-001.js';

const execFileAsync = promisify(execFile);
const run = (cmd,args) => execFileAsync(cmd,args,{maxBuffer:20*1024*1024});
const root = process.cwd();
const outDir = path.join(root,'public','asbabun-nuzul','ep001');
const workDir = path.join(root,'data','asbabun-nuzul','ep001');
const fps = 24000;
const secondsPerScene = 9;

function required(name){const value=process.env[name];if(!value)throw new Error(name+' belum diset di GitHub Secrets.');return value;}
async function duration(file){const {stdout}=await run('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file]);return Number(stdout.trim());}
async function writePcmAsMp3(base64,file){
  const bytes=Buffer.from(base64,'base64');
  if(!bytes.length)throw new Error('Gemini TTS mengembalikan audio kosong.');
  const wav=file.replace(/\.mp3$/i,'.wav');
  await fs.writeFile(wav,bytes);
  await run('ffmpeg',['-y','-f','s16le','-ar','24000','-ac','1','-i',wav,'-codec:a','libmp3lame','-q:a','3',file]);
  await fs.rm(wav,{force:true});
}
async function generateVoice(ai,text,file,index){
  const model=process.env.GEMINI_TTS_MODEL||'gemini-2.5-flash-preview-tts';
  const voice=process.env.GEMINI_TTS_VOICE||'Charon';
  const response=await ai.models.generateContent({model,contents:[{parts:[{text:'Bacakan teks bahasa Indonesia berikut dengan suara narator pria dewasa. Karakter suara hangat, tenang, berwibawa, reflektif, artikulasi jelas, tempo natural. Jangan menambahkan atau mengurangi kata. Teks: '+text}]}],config:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:voice}}}}});
  const part=response?.candidates?.[0]?.content?.parts?.find(p=>p.inlineData?.data);
  if(!part)throw new Error('Gemini TTS tidak menghasilkan audio scene '+(index+1));
  await writePcmAsMp3(part.inlineData.data,file);
}
function cloudflareCredentials(){
  const credentials=[];
  for(const suffix of ['', '_v1', '_v2', '_v3', '_v4']){
    const accountId=process.env['CF_ACCOUNT_ID'+suffix];
    const apiToken=process.env['CF_API_TOKEN'+suffix];
    if(accountId&&apiToken)credentials.push({label:suffix||'default',accountId,apiToken});
    else if(accountId||apiToken)console.warn('[Asbabun Nuzul] Cloudflare credential '+(suffix||'default')+' tidak lengkap; dilewati.');
  }
  if(!credentials.length)throw new Error('Set minimal satu pasangan GitHub Secrets: CF_ACCOUNT_ID dan CF_API_TOKEN (opsional _v1 sampai _v4).');
  return credentials;
}
async function generateImage(prompt,file,index){
  const credentials=cloudflareCredentials();
  let lastLimitError;
  for(let attempt=0;attempt<credentials.length;attempt++){
    const credential=credentials[attempt];
    const url='https://api.cloudflare.com/client/v4/accounts/'+credential.accountId+'/ai/run/@cf/black-forest-labs/flux-1-schnell';
    console.log('[Asbabun Nuzul] Cloudflare FLUX scene '+(index+1)+' memakai credential '+credential.label);
    const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+credential.apiToken,'Content-Type':'application/json'},body:JSON.stringify({prompt:'Cinematic historical film still set in 7th-century western Arabia, highly detailed production design, realistic materials, warm natural golden-hour lighting, subtle film grain, atmospheric depth, vertical portrait composition 9:16. '+prompt+' Respectful Islamic historical storytelling. Do not depict Prophet Muhammad or any prophet, do not depict Allah, do not show identifiable sacred figures, no readable text, no Arabic calligraphy, no logo, no watermark.',steps:4})});
    if(!response.ok){
      const detail=(await response.text()).slice(0,700);
      const isRateLimit=response.status===429||/rate.?limit|too many requests|quota exceeded|capacity limit|resource exhausted/i.test(detail);
      if(isRateLimit&&attempt<credentials.length-1){
        lastLimitError='HTTP '+response.status+': '+detail;
        console.warn('[Asbabun Nuzul] Cloudflare '+credential.label+' kena limit. Fallback ke credential berikutnya.');
        continue;
      }
      if(isRateLimit)throw new Error('Semua credential Cloudflare FLUX terkena limit. Credential terakhir '+credential.label+' ('+response.status+'): '+detail+'; limit sebelumnya: '+(lastLimitError||'tidak ada'));
      throw new Error('Cloudflare FLUX scene '+(index+1)+' gagal '+response.status+' pada credential '+credential.label+': '+detail);
    }
    const type=response.headers.get('content-type')||'';
    let bytes;
    if(type.includes('application/json')){const data=await response.json();if(data.success===false){const detail=JSON.stringify(data.errors||data);const isRateLimit=/rate.?limit|too many requests|quota exceeded|capacity limit|resource exhausted/i.test(detail);if(isRateLimit&&attempt<credentials.length-1){lastLimitError=detail;console.warn('[Asbabun Nuzul] Cloudflare '+credential.label+' kena limit. Fallback ke credential berikutnya.');continue;}throw new Error('Cloudflare FLUX scene '+(index+1)+' gagal pada credential '+credential.label+': '+detail);}const image=data.result?.image||data.result?.data?.[0];if(!image)throw new Error('FLUX response tidak memiliki image untuk scene '+(index+1));bytes=Buffer.from(image,'base64');}
    else bytes=Buffer.from(await response.arrayBuffer());
    if(!bytes.length)throw new Error('Image scene '+(index+1)+' kosong.');
    await sharp(bytes).resize(1080,1920,{fit:'cover'}).jpeg({quality:90}).toFile(file);
    return;
  }
}

await fs.mkdir(outDir,{recursive:true});
await fs.mkdir(workDir,{recursive:true});
const ai=new GoogleGenAI({apiKey:required('GEMINI_API_KEY')});
const narrationParts=[];
const sceneManifest=[];
console.log('[Asbabun Nuzul] Produksi satu video: '+episode001.title);
for(let i=0;i<episode001.scenes.length;i++){
  const scene=episode001.scenes[i];
  const number=String(i+1).padStart(2,'0');
  const imageName='scene-'+number+'.jpg';
  const audioName='voice-'+number+'.mp3';
  const imagePath=path.join(outDir,imageName);
  const audioPath=path.join(workDir,audioName);
  console.log('[Asbabun Nuzul] FLUX scene '+(i+1)+'/'+episode001.scenes.length);
  await generateImage(scene.visual,imagePath,i);
  console.log('[Asbabun Nuzul] Male TTS scene '+(i+1)+'/'+episode001.scenes.length);
  await generateVoice(ai,scene.voiceText||scene.text,audioPath,i);
  const seconds=await duration(audioPath);
  if(seconds>secondsPerScene+0.15)console.warn('[Asbabun Nuzul] Scene '+(i+1)+' narration is '+seconds.toFixed(2)+'s and will be gently sped up/capped to '+secondsPerScene+'s.');
  const normalized=path.join(workDir,'normalized-'+number+'.mp3');
  const tempo=Math.max(1,Math.min(1.25,seconds/secondsPerScene));
  await run('ffmpeg',['-y','-i',audioPath,'-af','atempo='+tempo.toFixed(3)+',apad=pad_dur='+secondsPerScene+',atrim=duration='+secondsPerScene,'-ar','24000','-ac','1','-codec:a','libmp3lame','-q:a','3',normalized]);
  narrationParts.push(normalized);
  sceneManifest.push({start:i*secondsPerScene,end:(i+1)*secondsPerScene,text:scene.text,image:'asbabun-nuzul/ep001/'+imageName});
}
const concatFile=path.join(workDir,'concat.txt');
await fs.writeFile(concatFile,narrationParts.map(file=>"file '"+file.replaceAll("'","'\\''")+"'").join('\n'));
const audioOutput=path.join(outDir,'narration.mp3');
await run('ffmpeg',['-y','-f','concat','-safe','0','-i',concatFile,'-c','copy',audioOutput]);
const actualDuration=await duration(audioOutput);
if(Math.abs(actualDuration-episode001.durationSeconds)>1.2)throw new Error('Durasi audio final '+actualDuration.toFixed(2)+'s tidak cocok dengan target composition '+episode001.durationSeconds+'s.');
const thumbnailSvg=Buffer.from('<svg width="1080" height="1920"><rect width="1080" height="1920" fill="rgba(8,13,20,.20)"/><text x="540" y="1450" text-anchor="middle" font-family="Arial" font-size="88" font-weight="bold" fill="#fff4dc" stroke="#352719" stroke-width="4">KETIKA ILMU DICARI</text><text x="540" y="1555" text-anchor="middle" font-family="Arial" font-size="48" fill="#f2c985">SURAH ABASA</text></svg>');
await sharp(path.join(outDir,'scene-01.jpg')).composite([{input:thumbnailSvg}]).jpeg({quality:92}).toFile(path.join(outDir,'thumbnail.jpg'));
await fs.writeFile(path.join(outDir,'subtitles.json'),JSON.stringify(sceneManifest,null,2));
await fs.writeFile(path.join(outDir,'production-manifest.json'),JSON.stringify({episodeId:episode001.id,title:episode001.title,channel:episode001.channel,durationSeconds:actualDuration,fps:30,width:1080,height:1920,narratorVoice:process.env.GEMINI_TTS_VOICE||'Charon',sourceReview:episode001.sourceReview,references:episode001.references,scenes:sceneManifest,generatedAt:new Date().toISOString()},null,2));
const metadata={title:"Ketika Seorang Buta Datang Mencari Ilmu | Asbabun Nuzul Surah Abasa #shorts",description:"Kisah di balik turunnya Surah 'Abasa ayat 1–10 dan pelajaran untuk menghargai siapa pun yang tulus mencari ilmu.\\n\\nRujukan: Al-Qur'an Surah 'Abasa 80:1–10; Al-Muwatta' Imam Malik, Book 15, Hadith 9 (riwayat dari 'Urwah ibn al-Zubayr; jalur ini mursal dan perlu ditinjau bersama jalur pendukung serta penilaian ulama).\\n\\n#AsbabunNuzul #SurahAbasa #RenunganIslam #Shorts",tags:['asbabun nuzul','surah abasa','abdullah bin ummi maktum','kisah islam','sejarah islam','renungan islam','belajar islam','3n04']};
await fs.writeFile(path.join(outDir,'youtube-metadata.json'),JSON.stringify(metadata,null,2));
console.log('[Asbabun Nuzul] Assets complete:',outDir);
