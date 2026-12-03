import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { createReadStream } from "node:fs";
import { google } from "googleapis";
import { LONG_DATA_DIR, LONG_OUT_DIR } from "../src/config.js";

const id=String(process.env.LONG_VIDEO_ID||"").replace(/[^a-z0-9-]/gi,"");
if(!id)throw new Error("LONG_VIDEO_ID wajib diisi.");
for(const key of ["YOUTUBE_CLIENT_ID","YOUTUBE_CLIENT_SECRET","YOUTUBE_REFRESH_TOKEN_V2"])if(!process.env[key])throw new Error("GitHub Secret belum diatur: "+key);
const dataDir=path.join(LONG_DATA_DIR,id),outDir=path.join(LONG_OUT_DIR,id);
const targetChannel=String(process.env.TARGET_CHANNEL||"RC").toUpperCase();
if(!["3N","RC"].includes(targetChannel))throw new Error("TARGET_CHANNEL harus 3N atau RC.");
const videoPath=path.join(outDir,"long-video.mp4"),thumbnailPath=path.join(outDir,"youtube-thumbnail.jpg"),metadataPath=path.join(dataDir,"youtube-metadata.json"),statePath=path.join(dataDir,"youtube-upload-"+targetChannel+".json");
for(const file of [videoPath,thumbnailPath,metadataPath])await fs.access(file);
const metadata=JSON.parse(await fs.readFile(metadataPath,"utf8"));
const mode=String(process.env.LONG_VIDEO_UPLOAD_MODE||"new_video");
if(!["new_video","retry_thumbnail"].includes(mode))throw new Error("Mode upload tidak valid.");
const oauth=new google.auth.OAuth2(process.env.YOUTUBE_CLIENT_ID,process.env.YOUTUBE_CLIENT_SECRET);
oauth.setCredentials({refresh_token:process.env.YOUTUBE_REFRESH_TOKEN_V2});
const youtube=google.youtube({version:"v3",auth:oauth});
const {data:channels}=await youtube.channels.list({part:["snippet"],mine:true});
const channel=channels.items?.[0];if(!channel)throw new Error("OAuth tidak memiliki akses ke channel YouTube.");
const expected=(process.env.YOUTUBE_CHANNEL_NAME||"Ruang Cerita Indonesia").trim().toLocaleLowerCase("id-ID");
const actual=String(channel.snippet?.title||"").trim().toLocaleLowerCase("id-ID");
if(!actual.includes(expected))throw new Error('Channel tidak cocok. Expected "'+expected+'", actual "'+actual+'".');
let state={channelId:channel.id,channelTitle:channel.snippet?.title};
try{state={...state,...JSON.parse(await fs.readFile(statePath,"utf8"))};}catch(e){if(e.code!=="ENOENT")throw e;}
if(state.channelId!==channel.id)throw new Error("State upload berasal dari channel berbeda.");
const save=()=>fs.writeFile(statePath,JSON.stringify(state,null,2)+"\n");
function nextJakartaPublishTime(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now);
 const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));
 const date=values.year+"-"+values.month+"-"+values.day;
 const hour=Number(values.hour);
 const minute=Number(values.minute);
 const slot=hour<6?6:(hour<19?19:30);
 const dayOffset=slot===30?1:0;
 const publishHour=slot===30?6:slot;
 const jakartaDate=new Date(date+"T00:00:00+07:00");
 jakartaDate.setUTCDate(jakartaDate.getUTCDate()+dayOffset);
 const y=jakartaDate.getUTCFullYear();
 const m=String(jakartaDate.getUTCMonth()+1).padStart(2,"0");
 const d=String(jakartaDate.getUTCDate()).padStart(2,"0");
 return {publishAt:y+"-"+m+"-"+d+"T"+String(publishHour).padStart(2,"0")+":00:00+07:00",slotLabel:String(publishHour).padStart(2,"0")+":00 WIB"};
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
const description=String(metadata.description||"").slice(0,4900);
const {data}=await youtube.videos.insert({
 part:["snippet","status"],
 requestBody:(()=>{const schedule=nextJakartaPublishTime();state.scheduledPublishAt=schedule.publishAt;state.scheduledPublishLabel=schedule.slotLabel;return {snippet:{title:String(metadata.title||"Video Cerita Indonesia").slice(0,100),description,tags:[...new Set([...(metadata.tags||[]),"cerita indonesia","storytelling"])].slice(0,18),categoryId:"22",defaultLanguage:"id",defaultAudioLanguage:"id"},status:{privacyStatus:"private",publishAt:schedule.publishAt,selfDeclaredMadeForKids:false}};})(),
 media:{body:createReadStream(videoPath)}
});
if(!data.id)throw new Error("YouTube tidak mengembalikan video ID.");
state={...state,videoId:data.id,title:metadata.title,privacyStatus:"private",publicationStatus:"scheduled",uploadedAt:new Date().toISOString(),url:"https://www.youtube.com/watch?v="+data.id,thumbnailUploaded:false};
await save();
await setThumbnail();
console.log("Upload Long Video berhasil dan dijadwalkan:",state.url,"| Publikasi:",state.scheduledPublishAt,"(WIB)");
