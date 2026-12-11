import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { createReadStream } from "node:fs";
import { google } from "googleapis";
import { LONG_DATA_DIR, LONG_OUT_DIR } from "../src/config.js";

const id=String(process.env.LONG_VIDEO_ID||"").replace(/[^a-z0-9-]/gi,"");
if(!id)throw new Error("LONG_VIDEO_ID wajib diisi.");
const targetChannel=String(process.env.TARGET_CHANNEL||"RC").toUpperCase();
if(!["3N","RC"].includes(targetChannel))throw new Error("TARGET_CHANNEL harus 3N atau RC.");
const channelSuffix=targetChannel;

// Safe OAuth diagnostics: report presence only; never print credential values.
const credentialEnvNames = [
  "YOUTUBE_CLIENT_ID_" + channelSuffix,
  "YOUTUBE_CLIENT_SECRET_" + channelSuffix,
  "YOUTUBE_REFRESH_TOKEN_" + channelSuffix
];
console.log("[youtube-upload] OAuth environment diagnostics:");
for (const name of credentialEnvNames) {
  console.log("[youtube-upload] " + name + ": " + (process.env[name] ? "AVAILABLE" : "MISSING"));
}
console.log("[youtube-upload] TARGET_CHANNEL: " + targetChannel);

const credentialMap={
 YOUTUBE_CLIENT_ID:process.env["YOUTUBE_CLIENT_ID_"+channelSuffix],
 YOUTUBE_CLIENT_SECRET:process.env["YOUTUBE_CLIENT_SECRET_"+channelSuffix],
 YOUTUBE_REFRESH_TOKEN_V2:process.env["YOUTUBE_REFRESH_TOKEN_"+channelSuffix]
};
for(const [key,value] of Object.entries(credentialMap))if(!value)throw new Error("GitHub Secret belum diatur untuk "+channelSuffix+": "+key);

const dataDir=path.join(LONG_DATA_DIR,id),outDir=path.join(LONG_OUT_DIR,id);
const videoPath=path.join(outDir,"long-video.mp4"),thumbnailPath=path.join(outDir,"youtube-thumbnail.jpg"),metadataPath=path.join(dataDir,"youtube-metadata.json"),statePath=path.join(dataDir,"youtube-upload-"+targetChannel+".json");
for(const file of [videoPath,thumbnailPath,metadataPath])await fs.access(file);
const metadata=JSON.parse(await fs.readFile(metadataPath,"utf8"));
const mode=String(process.env.LONG_VIDEO_UPLOAD_MODE||"new_video");
if(!["new_video","retry_thumbnail"].includes(mode))throw new Error("Mode upload tidak valid.");
const oauth=new google.auth.OAuth2(credentialMap.YOUTUBE_CLIENT_ID,credentialMap.YOUTUBE_CLIENT_SECRET);
oauth.setCredentials({refresh_token:credentialMap.YOUTUBE_REFRESH_TOKEN_V2});
const youtube=google.youtube({version:"v3",auth:oauth});
const {data:channels}=await youtube.channels.list({part:["snippet"],mine:true});
const channel=channels.items?.[0];if(!channel)throw new Error("OAuth tidak memiliki akses ke channel YouTube.");
const expectedHandle=String(process.env.YOUTUBE_CHANNEL_HANDLE||process.env.YOUTUBE_CHANNEL_NAME||(targetChannel==="3N"?"3n04":"ruangceritaindonesia")).trim().replace(/^@/,"").toLocaleLowerCase("id-ID");
const actualHandle=String(channel.snippet?.customUrl||"").trim().replace(/^@/,"").toLocaleLowerCase("id-ID");
const actualTitle=String(channel.snippet?.title||"").trim();
if(actualHandle!==expectedHandle)throw new Error('Channel tidak cocok. Expected handle "@'+expectedHandle+'", actual handle "'+(actualHandle?"@"+actualHandle:"tidak tersedia") +'", title "'+actualTitle+'", channelId "'+channel.id+'".');
let state={channelId:channel.id,channelTitle:channel.snippet?.title};
try{state={...state,...JSON.parse(await fs.readFile(statePath,"utf8"))};}catch(e){if(e.code!=="ENOENT")throw e;}
if(state.channelId!==channel.id)throw new Error("State upload berasal dari channel berbeda.");
const save=()=>fs.writeFile(statePath,JSON.stringify(state,null,2)+"\n");
function nextJakartaPublishTime(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));
 const [year,month,day]=[Number(values.year),Number(values.month),Number(values.day)];
 const minimumTime=now.getTime()+20*60*1000;
 const candidates=[];
 for(let offset=0;offset<=2;offset++){
  const calendarDate=new Date(Date.UTC(year,month-1,day+offset));
  const date=calendarDate.getUTCFullYear()+"-"+String(calendarDate.getUTCMonth()+1).padStart(2,"0")+"-"+String(calendarDate.getUTCDate()).padStart(2,"0");
  for(const hour of [19]){
   const publishAt=date+"T"+String(hour).padStart(2,"0")+":00:00+07:00";
   const timestamp=Date.parse(publishAt);
   if(timestamp>=minimumTime)candidates.push({publishAt,timestamp,slotLabel:String(hour).padStart(2,"0")+":00 WIB"});
  }
 }
 candidates.sort((a,b)=>a.timestamp-b.timestamp);
 if(!candidates.length)throw new Error("Tidak dapat menentukan jadwal publikasi WIB yang valid.");
 const {publishAt,slotLabel}=candidates[0];
 return {publishAt,slotLabel};
}
async function setThumbnail(){
 if(!state.videoId)throw new Error("Video ID belum tersedia.");
 const result=await youtube.thumbnails.set({videoId:state.videoId,media:{mimeType:"image/jpeg",body:createReadStream(thumbnailPath)}});
 if(!result.data?.items?.length)throw new Error("YouTube tidak mengonfirmasi pemasangan thumbnail.");
 state.thumbnailUploaded=true;state.thumbnailUpdatedAt=new Date().toISOString();state.thumbnailAspectRatio="16:9";await save();
}
if(mode==="retry_thumbnail"){
 if(!state.videoId)throw new Error("Belum ada videoId untuk retry. Jalankan mode new_video terlebih dahulu.");
 await setThumbnail();console.log("Thumbnail berhasil diperbarui:",state.url);process.exit(0);
}
if(state.videoId){
 const {data:existing}=await youtube.videos.list({part:["status","snippet"],id:state.videoId});
 const video=existing.items?.[0];
 const expectedPublishAt=state.actualPublishAt||state.scheduledPublishAt;
 if(video && video.status?.privacyStatus==="private" && video.status?.publishAt && expectedPublishAt && Math.abs(Date.parse(video.status.publishAt)-Date.parse(expectedPublishAt))<=60*1000){
  state.privacyStatus="private";state.actualPublishAt=video.status.publishAt;state.publicationStatus="scheduled_verified";
  if(!state.thumbnailUploaded)await setThumbnail();
  await save();
  console.log("Video yang pernah di-upload sudah terverifikasi; melewati upload ulang:",state.url);
  process.exit(0);
 }
 throw new Error("State sudah memiliki videoId ("+state.videoId+") tetapi status YouTube belum dapat diverifikasi. Upload ulang diblokir untuk mencegah video duplikat; periksa video di YouTube Studio.");
}
const description=String(metadata.description||"").slice(0,4900);
const schedule=nextJakartaPublishTime();
console.log("[youtube] Jadwal publikasi:",schedule.publishAt,"("+schedule.slotLabel+")");
const {data}=await youtube.videos.insert({
 part:["snippet","status"],
 requestBody:{snippet:{title:String(metadata.title||"Video Cerita Indonesia").slice(0,100),description,tags:[...new Set([...(metadata.tags||[]),"cerita indonesia","storytelling"])].slice(0,18),categoryId:"22",defaultLanguage:"id",defaultAudioLanguage:"id"},status:{privacyStatus:"private",publishAt:schedule.publishAt,selfDeclaredMadeForKids:false}},
 media:{body:createReadStream(videoPath)}
});
if(!data.id)throw new Error("YouTube tidak mengembalikan video ID.");
state={...state,videoId:data.id,title:metadata.title,privacyStatus:"private",publicationStatus:"verification_pending",scheduledPublishAt:schedule.publishAt,scheduledPublishLabel:schedule.slotLabel,uploadedAt:new Date().toISOString(),url:"https://www.youtube.com/watch?v="+data.id,thumbnailUploaded:false};
await save();
const {data:verified}=await youtube.videos.list({part:["status","snippet"],id:data.id});
const actualVideo=verified.items?.[0];
if(!actualVideo)throw new Error("Video sudah di-upload, tetapi YouTube API belum mengembalikan detail untuk verifikasi. Video ID: "+data.id);
const actualPrivacy=actualVideo.status?.privacyStatus;
const actualPublishAt=actualVideo.status?.publishAt;
if(actualPrivacy!=="private"){
 state.privacyStatus=actualPrivacy||"unknown";state.publicationStatus="verification_failed";await save();
 throw new Error("Keamanan upload gagal: YouTube mengembalikan privacyStatus="+actualPrivacy+"; video tidak boleh dianggap terjadwal. Video ID: "+data.id);
}
if(!actualPublishAt||Math.abs(Date.parse(actualPublishAt)-Date.parse(schedule.publishAt))>60*1000){
 state.privacyStatus=actualPrivacy;state.actualPublishAt=actualPublishAt||null;state.publicationStatus="verification_failed";await save();
 throw new Error("Verifikasi jadwal gagal. Jadwal diminta: "+schedule.publishAt+"; jadwal aktual YouTube: "+(actualPublishAt||"tidak tersedia")+". Video tetap private. Video ID: "+data.id);
}
state.privacyStatus=actualPrivacy;state.actualPublishAt=actualPublishAt;state.publicationStatus="scheduled_verified";await save();
await setThumbnail();
console.log("Upload Long Video berhasil. Status YouTube terverifikasi PRIVATE dan terjadwal:",state.url,"| Publikasi:",actualPublishAt);
