import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { createReadStream } from "node:fs";
import { google } from "googleapis";
import { CHANNEL_NAME, DATA_DIR, OUT_DIR } from "../src/config.js";

for (const key of ["YOUTUBE_CLIENT_ID","YOUTUBE_CLIENT_SECRET","YOUTUBE_REFRESH_TOKEN_V2"]) {
  if (!process.env[key]) throw new Error("GitHub Secret belum diatur: " + key);
}
const oauth = new google.auth.OAuth2(process.env.YOUTUBE_CLIENT_ID,process.env.YOUTUBE_CLIENT_SECRET);
oauth.setCredentials({refresh_token:process.env.YOUTUBE_REFRESH_TOKEN_V2});
const youtube=google.youtube({version:"v3",auth:oauth});
const {data:channelData}=await youtube.channels.list({part:["snippet"],mine:true});
const channel=channelData.items?.[0];
if(!channel) throw new Error("Token OAuth tidak memiliki akses ke channel YouTube.");
const channelTitle=channel.snippet?.title||"";
if(!channelTitle.toLocaleLowerCase("id-ID").includes(CHANNEL_NAME.toLocaleLowerCase("id-ID"))) {
  throw new Error(`Channel tujuan tidak cocok. Diharapkan "${CHANNEL_NAME}", token mengarah ke "${channelTitle}". Upload dibatalkan.`);
}
const metadataPath=path.join(DATA_DIR,"shorts-metadata.json");
const targetChannel=String(process.env.TARGET_CHANNEL||"RC").toUpperCase();
if(!["3N","RC"].includes(targetChannel)) throw new Error("TARGET_CHANNEL harus 3N atau RC.");
const statePath=process.env.YOUTUBE_UPLOAD_STATE?path.resolve(process.env.YOUTUBE_UPLOAD_STATE):path.join(DATA_DIR,"shorts-upload-state-"+targetChannel+".json");
const shorts=JSON.parse(await fs.readFile(metadataPath,"utf8"));
let state={channelId:channel.id,channelTitle,uploaded:{}};
try { state={...state,...JSON.parse(await fs.readFile(statePath,"utf8"))}; } catch(e) { if(e.code!=="ENOENT") throw e; }
if(state.channelId!==channel.id) throw new Error("State upload berasal dari channel berbeda. Upload dibatalkan.");

const offsetMs=7*60*60*1000;
const jakartaNow=new Date(Date.now()+offsetMs);
const eligibleDays=new Set([2,4,6]); // Jadwal lama RC: Selasa, Kamis, Sabtu
let researchSchedule={slots:["12:00","19:00"],source:"fallback",confidence:"low"};
if(targetChannel==="3N") {
  const schedulePath=path.join(DATA_DIR,"shorts-publish-schedule-3N.json");
  try {
    const loaded=JSON.parse(await fs.readFile(schedulePath,"utf8"));
    if(Array.isArray(loaded.slots)&&loaded.slots.length>=2) researchSchedule=loaded;
  } catch(error) {
    if(error.code!=="ENOENT") throw error;
    console.warn("Jadwal riset 3N belum tersedia; memakai fallback sementara 12:00 dan 19:00 WIB.");
  }
  console.log("Jadwal 3N:",JSON.stringify({slots:researchSchedule.slots,source:researchSchedule.source,confidence:researchSchedule.confidence,sampleSize:researchSchedule.sampleSize}));
}
function nextShortsSlot(after) {
  const local=new Date(after.getTime()+offsetMs);
  for(let dayOffset=0;dayOffset<15;dayOffset++) {
    const dayBase=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()+dayOffset);
    const candidates=targetChannel==="3N"
      ? researchSchedule.slots.map(slot=>{
          const [hour,minute]=String(slot).split(":").map(Number);
          if(!Number.isInteger(hour)||!Number.isInteger(minute)||hour<0||hour>23||minute<0||minute>59) throw new Error("Format slot riset tidak valid: "+slot);
          return new Date(dayBase+hour*3600000+minute*60000-offsetMs);
        })
      : eligibleDays.has(new Date(dayBase).getUTCDay())?[new Date(dayBase+12*3600000+30*60000-offsetMs)]:[];
    for(const candidate of candidates.sort((a,b)=>a-b)) {
      if(candidate.getTime()>=after.getTime()+2*60*60*1000) return candidate;
    }
  }
  throw new Error("Tidak menemukan slot Shorts dalam 15 hari.");
}
let nextAfter=new Date(Date.now());
for(const item of shorts) {
  if(state.uploaded?.[item.id]?.videoId) {
    console.log(`Shorts ${item.id} sudah pernah di-upload: ${state.uploaded[item.id].videoId}; dilewati.`);
    continue;
  }
  const file=path.join(OUT_DIR,"shorts",item.fileName);
  await fs.access(file);
  const publishAt=nextShortsSlot(nextAfter);
  nextAfter=new Date(publishAt.getTime()+60*1000);
  const hashtags=Array.isArray(item.hashtags)?item.hashtags:[];
  const description=[item.description||"",...(!String(item.description||"").toLowerCase().includes("#shorts")?["#shorts"]:[])].join("\n");
  const result=await youtube.videos.insert({
    part:["snippet","status"],
    requestBody:{
      snippet:{
        title:String(item.title||"Cerita Horor #shorts").slice(0,100),
        description:description.slice(0,4900),
        tags:[...new Set([...(item.tags||[]),"shorts","cerita horor","horor indonesia"])].slice(0,18),
        categoryId:"24",
        defaultLanguage:"id",
        defaultAudioLanguage:"id"
      },
      status:{privacyStatus:"private",publishAt:publishAt.toISOString(),selfDeclaredMadeForKids:false}
    },
    media:{body:createReadStream(file)}
  });
  const videoId=result.data.id;
  if(!videoId) throw new Error(`YouTube tidak mengembalikan video ID untuk Shorts ${item.id}.`);
  state.uploaded[item.id]={videoId,title:item.title,privacyStatus:"private",publishAt:publishAt.toISOString(),url:`https://www.youtube.com/shorts/${videoId}`};
  await fs.writeFile(statePath,JSON.stringify(state,null,2));
  console.log(`Shorts ${item.id} di-upload sebagai private dan dijadwalkan ${publishAt.toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})} WIB: https://www.youtube.com/shorts/${videoId}`);
}
console.log("Selesai upload dan menjadwalkan Shorts. Channel: "+channelTitle+". Semua video diunggah private dengan jadwal publikasi.");
