import fs from 'node:fs/promises';
import path from 'node:path';
import {GoogleGenAI} from '@google/genai';
import {readJson,updateJob} from '../workflows/hybrid/lib/process.js';
const jobId=process.argv[2];
if(!jobId) throw new Error('Usage: node scripts/youtube-upload-hybrid.js <jobId>');
const root=process.cwd(),jobDir=path.join(root,'data','hybrid-jobs',jobId);
const job=await readJson(path.join(jobDir,'production.json'));
if(job.source?.permissionStatus!=='user_confirmed') throw new Error('Upload diblokir: izin audio belum dikonfirmasi.');
if(job.publishing?.autoUpload!==true||job.publishing?.approvalRequired!==false) throw new Error('Konfigurasi upload otomatis tidak valid.');
const videoPath=path.join(jobDir,'render','video.mp4'),thumbPath=path.join(jobDir,'render','thumbnail.jpg');
const editorial=await readJson(path.join(jobDir,'editorial','editorial.json'));
await fs.access(videoPath); await fs.access(thumbPath);
const required=['YOUTUBE_CLIENT_ID','YOUTUBE_CLIENT_SECRET','YOUTUBE_REFRESH_TOKEN'];
for(const key of required) if(!process.env[key]) throw new Error(`Environment ${key} belum tersedia.`);
const ai=new GoogleGenAI({apiKey:process.env.GEMINI_API_KEY});
const prompt=`Buat metadata YouTube Shorts bahasa Indonesia dalam JSON murni {title,description,tags}. Topik ${editorial.title||editorial.hook}. Isi utama adalah kutipan audio penceramah asli, dengan hook/commentary/closing original. Jangan mengarang nama penceramah atau sumber. Deskripsi harus menyatakan sumber audio digunakan dengan izin pemiliknya tanpa menyebut identitas yang tidak diketahui. title maksimal 90 karakter, tags 8-12 string.`;
const generated=await ai.models.generateContent({model:process.env.GEMINI_MODEL||'gemini-2.5-flash',contents:prompt});
const raw=String(generated.text||'').trim().replace(/^```json\s*/i,'').replace(/^```\s*/,'').replace(/\s*```$/,'');
const meta=JSON.parse(raw);
const tokenRes=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:process.env.YOUTUBE_CLIENT_ID,client_secret:process.env.YOUTUBE_CLIENT_SECRET,refresh_token:process.env.YOUTUBE_REFRESH_TOKEN,grant_type:'refresh_token'})});
const token=await tokenRes.json(); if(!tokenRes.ok||!token.access_token) throw new Error('OAuth refresh gagal: '+JSON.stringify(token));
const now=new Date(),wib=new Date(now.getTime()+7*60*60*1000);
const slots=[[5,0],[11,30],[18,30]];
let chosen=null;
for(const [h,m] of slots){const d=new Date(wib);d.setUTCHours(h,m,0,0);if(d>wib){chosen=d;break;}}
if(!chosen){chosen=new Date(wib);chosen.setUTCDate(chosen.getUTCDate()+1);chosen.setUTCHours(5,0,0,0);}
const publishAt=new Date(chosen.getTime()-7*60*60*1000).toISOString();
const metadata={snippet:{title:String(meta.title||editorial.title||'Renungan Islam').slice(0,95),description:String(meta.description||editorial.description||'Renungan dan motivasi kehidupan.'),categoryId:'22',tags:Array.isArray(meta.tags)?meta.tags.slice(0,15):['shorts','renungan','islam','motivasi']},status:{privacyStatus:'private',publishAt,selfDeclaredMadeForKids:false}};
const boundary='----HybridUpload'+Date.now(),delimiter='\r\n--'+boundary+'\r\n',close='\r\n--'+boundary+'--';
const video=await fs.readFile(videoPath);
const body=Buffer.concat([Buffer.from(delimiter+'Content-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+delimiter+'Content-Type: video/mp4\r\n\r\n'),video,Buffer.from(close)]);
const upload=await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status',{method:'POST',headers:{Authorization:'Bearer '+token.access_token,'Content-Type':`multipart/related; boundary="${boundary}"`,'Content-Length':String(body.length)},body});
const result=await upload.json();if(!upload.ok) throw new Error('YouTube upload gagal: '+JSON.stringify(result));
let processing='processing';
for(let attempt=1;attempt<=30;attempt++){
  const check=await fetch(`https://www.googleapis.com/youtube/v3/videos?part=processingDetails&id=${result.id}`,{headers:{Authorization:'Bearer '+token.access_token}});
  const checkData=await check.json();
  if(!check.ok) throw new Error('Gagal cek processing video: '+JSON.stringify(checkData));
  processing=checkData.items?.[0]?.processingDetails?.processingStatus||'unknown';
  if(processing==='succeeded') break;
  if(processing==='failed'||processing==='terminated') throw new Error('YouTube processing gagal: '+processing);
  await new Promise(resolve=>setTimeout(resolve,10000));
}
if(processing!=='succeeded') throw new Error('YouTube video belum selesai diproses; thumbnail belum diunggah.');
const thumb=await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${result.id}`,{method:'POST',headers:{Authorization:'Bearer '+token.access_token,'Content-Type':'image/jpeg'},body:await fs.readFile(thumbPath)});
const thumbResult=await thumb.json();if(!thumb.ok) throw new Error('Upload thumbnail gagal: '+JSON.stringify(thumbResult));
await updateJob(jobDir,{status:'uploaded',publishing:{...job.publishing,videoId:result.id,privacyStatus:'private',publishAt,watchUrl:`https://youtube.com/watch?v=${result.id}`}});
console.log(JSON.stringify({videoId:result.id,publishAt,privacyStatus:'private',url:`https://youtube.com/watch?v=${result.id}`},null,2));
