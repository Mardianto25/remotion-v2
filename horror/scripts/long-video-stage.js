import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { generateStory } from "../src/ai/storyGenerator.js";
import { generateSeo } from "../src/ai/seoGenerator.js";
import { getSceneImage } from "../src/visual/providers.js";
import { createSceneDirection, VIDEO_RUNTIME_RULES } from "../src/video/videoDirection.js";
import { generateTts, getTtsProfile } from "../src/audio/ttsService.js";
import { buildLongAudioDesign } from "../src/audio/longAudioDesign.js";
import { generateLongThumbnail } from "../src/visual/thumbnail.js";
import { ROOT, LONG_PUBLIC_DIR, LONG_DATA_DIR, LONG_OUT_DIR } from "../src/config.js";

const [stage, ...args] = process.argv.slice(2);
const arg = (name, fallback = "") => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] || fallback : fallback; };
const durationMinutes = Number(arg("--duration", "10"));
if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > 15) throw new Error("--duration harus 1 sampai 15 menit.");
const storyFile = arg("--story-file");
const topic = arg("--topic");
const id = String(arg("--output-id", topic || path.basename(storyFile || "single-video", ".json"))).toLowerCase().normalize("NFKD").replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "long-video";
if (!id.startsWith("long-")) throw new Error("output_id wajib diawali long- agar tidak tertukar dengan Shorts.");
const dataDir = path.join(LONG_DATA_DIR, id);
const assetsDir = path.join(LONG_PUBLIC_DIR, id, "assets");
const audioDir = path.join(LONG_PUBLIC_DIR, id, "audio");
const outDir = path.join(LONG_OUT_DIR, id);
const storyPath = path.join(dataDir, "story.json");
const readJson = async file => JSON.parse(await fs.readFile(file, "utf8"));
const writeJson = async (file, value) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, JSON.stringify(value, null, 2) + "\n"); };
const requireFile = async file => { try { await fs.access(file); } catch { throw new Error("File belum tersedia: " + file + ". Jalankan workflow tahap sebelumnya."); } };
const run = (cmd, argv) => new Promise((resolve, reject) => { const p = spawn(cmd, argv, { stdio: "inherit" }); p.on("error", reject); p.on("close", code => code === 0 ? resolve() : reject(new Error(cmd + " exit code " + code))); });
const ensureSoundEffects = async () => {
 const sfxDir=path.join(LONG_PUBLIC_DIR,id,"sfx");
 await fs.mkdir(sfxDir,{recursive:true});
 const sounds=[
  ["whoosh.wav","anoisesrc=color=white:sample_rate=44100:duration=0.55:amplitude=0.24","highpass=f=450,lowpass=f=9000,afade=t=in:st=0:d=0.04,afade=t=out:st=0.12:d=0.43,volume=0.22"],
  ["impact.wav","sine=frequency=72:sample_rate=44100:duration=0.42","afade=t=in:st=0:d=0.01,afade=t=out:st=0.08:d=0.34,volume=0.32"],
  ["tick.wav","sine=frequency=1250:sample_rate=44100:duration=0.11","afade=t=in:st=0:d=0.005,afade=t=out:st=0.025:d=0.08,volume=0.16"]
 ];
 for(const [name,source,filter] of sounds){
  const target=path.join(sfxDir,name);
  try{const st=await fs.stat(target);if(st.size>1000)continue;}catch{}
  await run("ffmpeg",["-y","-f","lavfi","-i",source,"-af",filter,"-ac","2","-ar","44100",target]);
 }
 return path.basename(LONG_PUBLIC_DIR)+"/"+id+"/sfx";
};
const splitVisualBeats = (text,maxChars=180) => {
 const sentences=String(text||"").replace(/\r/g,"").split(/(?<=[.!?…])\s+/);
 const beats=[];let current="";
 for(const sentence of sentences){const part=sentence.trim();if(!part)continue;
  if(current&&current.length+part.length+1>maxChars){beats.push(current);current=part;}
  else current=current?current+" "+part:part;
 }
 if(current)beats.push(current);
 return beats;
};
const durationOf = file => new Promise((resolve, reject) => { const p = spawn("ffprobe", ["-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",file]); let out=""; p.stdout.on("data", c => out += c); p.on("error",reject); p.on("close",code => code === 0 ? resolve(Number(out.trim())) : reject(new Error("ffprobe gagal: "+file))); });
const stamp = seconds => { const ms=Math.max(0,Math.round(Number(seconds)*1000)); const h=Math.floor(ms/3600000); const m=Math.floor((ms%3600000)/60000); const s=Math.floor((ms%60000)/1000); const milli=ms%1000; return String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")+":"+String(s).padStart(2,"0")+"."+String(milli).padStart(3,"0"); };
function parseVtt(vtt) {
 const raw=vtt.replace(/\r/g,"").split(/\n\n+/).flatMap(block => {
  const lines=block.split("\n"), line=lines.find(x=>x.includes("-->")); if(!line)return [];
  const [start,end]=line.split("-->").map(x=>x.trim().split(" ")[0]);
  const seconds=v=>{const p=v.replace(",",".").split(":").map(Number);return p.length===3?p[0]*3600+p[1]*60+p[2]:p[0]*60+p[1];};
  const text=lines.slice(lines.indexOf(line)+1).join(" ").replace(/<[^>]+>/g,"").trim();
  return text?[{start:seconds(start),end:seconds(end),text}]:[];
 });
 return raw.flatMap(cue=>{
  const words=cue.text.split(/\s+/).filter(Boolean), chunks=[];let line="";
  for(const word of words){
   if(line && (line+" "+word).length>42){chunks.push(line);line=word;}
   else line=line?line+" "+word:word;
  }
  if(line)chunks.push(line);
  const weights=chunks.map(chunk=>Math.max(1,chunk.split(/\s+/).length));
  const total=weights.reduce((a,b)=>a+b,0);let elapsed=0;
  return chunks.map((text,index)=>{
   const start=cue.start+(cue.end-cue.start)*elapsed/total;elapsed+=weights[index];
   const end=index===chunks.length-1?cue.end:cue.start+(cue.end-cue.start)*elapsed/total;
   return {start:Number(start.toFixed(3)),end:Number(end.toFixed(3)),text};
  });
 });
}
await Promise.all([dataDir,assetsDir,audioDir,outDir].map(p=>fs.mkdir(p,{recursive:true})));
const getStory = async () => { await requireFile(storyPath); return readJson(storyPath); };

if (stage === "story") {
 let story;
 if (storyFile) story = await readJson(path.resolve(ROOT, storyFile));
 else {
  if (!topic) throw new Error('Tahap story membutuhkan --topic "topik cerita".');
  story = await generateStory(topic,{durationMinutes,longVideo:true,genre:process.env.STORY_GENRE||"mystery"});
 }
 if (!story.narration || !Array.isArray(story.scenes) || !story.scenes.length) throw new Error("Naskah tidak memiliki narration/scenes.");
 story.outputId=id;
 story.contentId=id;
 story.format="long";
 await writeJson(storyPath,story);
 await writeJson(path.join(dataDir,"stage-state.json"),{story:"completed",updatedAt:new Date().toISOString()});
 console.log("[long-video] Naskah tersimpan:",storyPath);
} else if (stage === "images") {
 const story=await getStory();
 process.env.STORY_GENRE=String(story.genre||story.category||"mystery");
 const narrationBeats=splitVisualBeats(story.narration||"");
 if(!narrationBeats.length)throw new Error("Tidak ada beat narasi dari naskah.");
 const sceneWeights=story.scenes.map(scene=>Math.max(1,String(scene.narration||"").trim().split(/\s+/).filter(Boolean).length));
 const totalSceneWords=sceneWeights.reduce((a,b)=>a+b,0)||1;
 const totalBeatWords=narrationBeats.reduce((sum,text)=>sum+text.split(/\s+/).filter(Boolean).length,0)||1;
 let consumedBeatWords=0;
 const beats=narrationBeats.map((narration,index)=>{
  const midpoint=(consumedBeatWords+narration.split(/\s+/).filter(Boolean).length/2)/totalBeatWords*totalSceneWords;
  consumedBeatWords+=narration.split(/\s+/).filter(Boolean).length;
  let cumulative=0,sceneIndex=sceneWeights.findIndex(weight=>{cumulative+=weight;return midpoint<=cumulative;});
  if(sceneIndex<0)sceneIndex=story.scenes.length-1;
  return {scene:story.scenes[sceneIndex],sceneIndex,narration};
 });
 const manifest=[];
 const previousManifest=await readJson(path.join(dataDir,"image-manifest.json")).catch(()=>[]);
 for(let i=0;i<beats.length;i++){
  const beat=beats[i],fileName="beat-"+String(i+1).padStart(3,"0")+".jpg",file=path.join(assetsDir,fileName);
  try{const st=await fs.stat(file);const previous=previousManifest[i];if(st.size>1024&&previous?.fileName===fileName&&previous?.narration===beat.narration){manifest.push({id:"beat-"+(i+1),fileName,narration:beat.narration,sceneIndex:beat.sceneIndex});continue;}}catch{}
  const visualScene={...beat.scene,narration:beat.narration,visualPrompt:String(beat.scene.visualPrompt||"").slice(0,900)+". Specific visual moment: "+beat.narration+". Distinct cinematic shot with a changed camera angle or character action."};
  console.log("[images] Generate beat",i+1,"/",beats.length);
  await getSceneImage(visualScene,i,assetsDir,story.characters||[],{aspectRatio:"16:9"});
  await fs.rename(path.join(assetsDir,"scene-"+String(i+1).padStart(3,"0")+".jpg"),file);
  manifest.push({id:"beat-"+(i+1),fileName,narration:beat.narration,sceneIndex:beat.sceneIndex});
  // Persist every completed beat so a retry after a later visual failure reuses prior images.
  await writeJson(path.join(dataDir,"image-manifest.json"),manifest);
  await writeJson(path.join(dataDir,"image-progress.json"),{completed:i+1,total:beats.length,updatedAt:new Date().toISOString()});
 }
 await writeJson(path.join(dataDir,"image-manifest.json"),manifest);
} else if (stage === "audio") {
 const story=await getStory(), audio=path.join(audioDir,"narration.mp3"), vtt=path.join(audioDir,"narration.vtt");
 const imageManifest=await readJson(path.join(dataDir,"image-manifest.json"));
 if(!imageManifest.length)throw new Error("Image manifest kosong. Jalankan tahap images terlebih dahulu.");
 const ttsProfile=getTtsProfile("gemini");
 const expectedVoice=String(ttsProfile.voice||"").toLowerCase();
 const expectedTier=ttsProfile.tier == null ? null : String(ttsProfile.tier).toLowerCase();
 const expectedSpeed=ttsProfile.speed == null ? null : Number(ttsProfile.speed);
 const previous=await readJson(path.join(dataDir,"audio-manifest.json")).catch(()=>null);
 const [audioStat,vttStat]=await Promise.all([fs.stat(audio).catch(()=>null),fs.stat(vtt).catch(()=>null)]);
 const matchesBeats=previous?.beatCount===imageManifest.length&&imageManifest.every((item,index)=>previous?.beats?.[index]?.fileName===item.fileName&&previous?.beats?.[index]?.narration===item.narration);
 const matchesProfile=previous?.profileKey===ttsProfile.cacheKey&&previous?.provider===ttsProfile.provider&&String(previous?.voice||"").toLowerCase()===expectedVoice&&(expectedTier===null?previous?.tier==null:String(previous?.tier||"").toLowerCase()===expectedTier)&&(expectedSpeed===null?previous?.speed==null:Number(previous?.speed)===expectedSpeed);
 const valid=audioStat?.size>1024&&vttStat?.size>0&&previous?.alignmentMode==="whisperx-forced-word-level"&&matchesProfile&&matchesBeats;
 const reusableNarration=audioStat?.size>1024&&vttStat?.size>0&&previous?.alignmentMode==="one-audio-per-visual-beat"&&matchesProfile&&matchesBeats;
 if(!valid && reusableNarration){
  console.log("[audio] Narasi TTS yang tersimpan valid; hanya mengulang WhisperX alignment.");
  const audioManifest=previous;
  const wordTimingPath=path.join(dataDir,"word-timings.json");
  await run("python3",[path.join(ROOT,"scripts","align-indonesian-words.py"),audio,path.join(dataDir,"audio-manifest.json"),wordTimingPath]);
  const aligned=await readJson(wordTimingPath);
  if(!Array.isArray(aligned?.words)||!aligned.words.length)throw new Error("WhisperX tidak menghasilkan word timings.");
  const wordCaptions=[];
  for(let i=0;i<aligned.words.length;i+=5){const words=aligned.words.slice(i,i+5);wordCaptions.push({start:words[0].start,end:words[words.length-1].end,text:words.map(w=>w.text).join(" "),words});}
  audioManifest.alignmentMode="whisperx-forced-word-level";audioManifest.alignmentModel=aligned.model;audioManifest.wordCount=aligned.words.length;audioManifest.captions=wordCaptions;
  await writeJson(path.join(dataDir,"audio-manifest.json"),audioManifest);
  const alignedVtt="WEBVTT\\n\\n"+aligned.words.map(w=>stamp(w.start)+" --> "+stamp(w.end)+"\\n"+w.text).join("\\n\\n")+"\\n";
  await fs.writeFile(vtt,alignedVtt,"utf8");
 } else if(!valid){
  const temp=path.join(dataDir,".tmp-beat-audio-"+process.pid+"-"+Date.now());
  await fs.mkdir(temp,{recursive:true});
  const concatParts=[],captions=[],beatTimings=[];
  let offset=0;
  try{
   for(let i=0;i<imageManifest.length;i++){
    const beat=imageManifest[i],part=path.join(temp,"beat-"+String(i+1).padStart(4,"0")+".mp3"),partVtt=path.join(temp,"beat-"+String(i+1).padStart(4,"0")+".vtt");
    console.log("[audio] Generate beat",i+1,"/",imageManifest.length,beat.narration);
    await generateTts(beat.narration,part,partVtt,{defaultProvider:"gemini"});
    // Normalize narration pacing slightly before measuring and aligning, regardless of selected TTS provider.
    const pacedPart=path.join(temp,"paced-"+String(i+1).padStart(4,"0")+".mp3");
    await run("ffmpeg",["-y","-i",part,"-filter:a","atempo=0.88","-c:a","libmp3lame","-b:a","192k",pacedPart]);
    await fs.rename(pacedPart,part);
    const beatDuration=await durationOf(part);
    beatTimings.push({id:beat.id,fileName:beat.fileName,start:offset,end:offset+beatDuration,duration:beatDuration,narration:beat.narration});
    const cues=parseVtt(await fs.readFile(partVtt,"utf8"));
    for(const cue of cues)captions.push({start:Number((offset+cue.start).toFixed(3)),end:Number((offset+cue.end).toFixed(3)),text:cue.text});
    concatParts.push(part);
    offset+=beatDuration;
    if(i<imageManifest.length-1){
     const pause=path.join(temp,"pause-"+String(i+1).padStart(4,"0")+".mp3");
     await run("ffmpeg",["-y","-f","lavfi","-i","anullsrc=r=44100:cl=stereo","-t","0.45","-c:a","libmp3lame","-b:a","192k",pause]);
     concatParts.push(pause);
     offset+=0.45;
    }
   }
   const concat=path.join(temp,"concat.txt");
   await fs.writeFile(concat,concatParts.map(file=>"file '"+file.replace(/'/g,"'\\''")+"'").join("\n")+"\n");
   await fs.mkdir(path.dirname(audio),{recursive:true});
   await run("ffmpeg",["-y","-f","concat","-safe","0","-i",concat,"-c:a","libmp3lame","-b:a","192k",audio]);
   const vttText="WEBVTT\n\n"+captions.map(cue=>stamp(cue.start)+" --> "+stamp(cue.end)+"\n"+cue.text).join("\n\n")+"\n";
   await fs.writeFile(vtt,vttText,"utf8");
   const duration=await durationOf(audio);
   if(duration>930)throw new Error("Audio melebihi 15 menit 30 detik: "+duration.toFixed(1)+" detik.");
   const audioManifestPath=path.join(dataDir,"audio-manifest.json");
   const audioManifest={durationSeconds:Number(duration.toFixed(3)),captions,beats:beatTimings,beatCount:imageManifest.length,alignmentMode:"one-audio-per-visual-beat",profileKey:ttsProfile.cacheKey,provider:ttsProfile.provider,model:ttsProfile.model||null,voice:expectedVoice,tier:expectedTier,speed:expectedSpeed,audio:"audio/narration.mp3",subtitles:"audio/narration.vtt"};
   await writeJson(audioManifestPath,audioManifest);
   const wordTimingPath=path.join(dataDir,"word-timings.json");
   await run("python3",[path.join(ROOT,"scripts","align-indonesian-words.py"),audio,audioManifestPath,wordTimingPath]);
   const aligned=await readJson(wordTimingPath);
   const wordCaptions=[];
   for(let i=0;i<aligned.words.length;i+=5){
    const words=aligned.words.slice(i,i+5);
    wordCaptions.push({start:words[0].start,end:words[words.length-1].end,text:words.map(w=>w.text).join(" "),words});
   }
   audioManifest.alignmentMode="whisperx-forced-word-level";
   audioManifest.alignmentModel=aligned.model;
   audioManifest.wordCount=aligned.words.length;
   audioManifest.captions=wordCaptions;
   await writeJson(audioManifestPath,audioManifest);
   const alignedVtt="WEBVTT\\n\\n"+aligned.words.map(w=>stamp(w.start)+" --> "+stamp(w.end)+"\\n"+w.text).join("\\n\\n")+"\\n";
   await fs.writeFile(vtt,alignedVtt,"utf8");
   console.log("[audio] TTS + WhisperX:",aligned.words.length,"kata tersinkronisasi per kata,",duration.toFixed(1),"detik.");
  }finally{await fs.rm(temp,{recursive:true,force:true});}
 }else console.log("[audio] Reuse audio beat yang sudah sinkron.");
} else if (stage === "thumbnail") {
 const story=await getStory();process.env.STORY_GENRE=String(story.genre||story.category||"mystery");
 const seo=await generateSeo(story,topic||story.title,{format:"long"});
 seo.contentId=id;seo.format="long";
 await writeJson(path.join(dataDir,"youtube-metadata.json"),seo);
 const thumbnail=await generateLongThumbnail(story,seo,topic||story.title,outDir);
 await writeJson(path.join(dataDir,"thumbnail-manifest.json"),{path:thumbnail.landscapePath,updatedAt:new Date().toISOString()});
 console.log("[thumbnail] Thumbnail landscape dan metadata SEO siap.");
} else if (stage === "render") {
 const story=await getStory();
 const audioManifest=await readJson(path.join(dataDir,"audio-manifest.json"));
 const imageManifest=await readJson(path.join(dataDir,"image-manifest.json"));
 await requireFile(path.join(audioDir,"narration.mp3"));

 if(!imageManifest.length)throw new Error("Image manifest kosong.");
 const fps=30,duration=Number(audioManifest.durationSeconds),totalFrames=Math.ceil(duration*fps);
 if(audioManifest.alignmentMode!=="whisperx-forced-word-level"||!Array.isArray(audioManifest.beats)||audioManifest.beats.length!==imageManifest.length){
   throw new Error("Audio belum memiliki alignment per visual beat. Jalankan ulang workflow Audio & Subtitles setelah Images.");
 }
 const scenes=imageManifest.map((item,index)=>{
   const timing=audioManifest.beats[index];
   if(timing.fileName!==item.fileName||timing.narration!==item.narration)throw new Error("Visual beat dan audio beat tidak cocok pada index "+index);
   const startFrame=Math.min(totalFrames-1,Math.max(0,Math.round(Number(timing.start)*fps)));
   const nextStart=index<imageManifest.length-1?Number(audioManifest.beats[index+1].start):duration;
   const endFrame=Math.min(totalFrames,Math.max(startFrame+1,Math.round(nextStart*fps)));
   const sourceScene=story.scenes[Number(item.sceneIndex)||0]||{};
   const beatWords=new Set(String(item.narration||"").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]);
   const beatCues=(Array.isArray(sourceScene.audioCues)?sourceScene.audioCues:[]).filter(cue=>{
     const actionWords=String(cue.action||"").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[];
     if(!actionWords.length)return index===0 || Number(item.sceneIndex)!==Number(imageManifest[index-1]?.sceneIndex);
     const overlap=actionWords.filter(word=>beatWords.has(word)).length;
     return overlap>0 || actionWords.some(word=>String(item.narration||"").toLowerCase().includes(word));
   });
   return {id:item.id,fileName:item.fileName,startFrame,durationInFrames:endFrame-startFrame,narration:item.narration,heading:sourceScene.heading||"",mood:sourceScene.mood||"",cameraMotion:createSceneDirection({...sourceScene,narration:item.narration},index),audioCues:beatCues};
 });
 await run("node",[path.join(ROOT,"scripts","download-free-sfx.js"),id]);
 const audioDesign=await buildLongAudioDesign({id,scenes,durationSeconds:duration,genre:story.genre||story.category||"",fps,totalFrames});
 const manifest={assetPrefix:path.basename(LONG_PUBLIC_DIR)+"/"+id,title:story.title,description:story.description||"",disclaimer:story.disclaimer||"",durationInFrames:totalFrames,fps,videoDirectionGuidance:VIDEO_RUNTIME_RULES,scenes,captions:audioManifest.captions,...audioDesign};
 await fs.writeFile(path.join(ROOT,"remotion","generatedLongStory.js"),"export const generatedLongStory = "+JSON.stringify(manifest,null,2)+";\n");
 const video=path.join(outDir,"long-video.mp4");
 await run("npx",["remotion","render","remotion/index.jsx","LongVideo",video,"--codec=h264","--crf=22"]);
 const actual=await durationOf(video);if(actual>930.5)throw new Error("Render melebihi 15:30.");
 await writeJson(path.join(dataDir,"production-manifest.json"),{outputId:id,targetDurationMinutes:durationMinutes,durationSeconds:Number(actual.toFixed(2)),aspectRatio:"16:9",contentId:id,format:"long",visualStyle:process.env.HORROR_VISUAL_STYLE||"cinematic-3d",video,thumbnail:path.join(outDir,"youtube-thumbnail.jpg"),sceneCount:scenes.length});
 console.log("[render] Selesai:",video,actual.toFixed(1),"detik, 1920x1080.");
} else throw new Error("Stage harus story|images|audio|thumbnail|render.");
