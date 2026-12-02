import path from 'node:path';
import { ingest, analyze, createEditorial, validateJob, updateJob, writeJson, duration } from '../workflows/hybrid/lib/process.js';
import { generateNarration } from '../workflows/hybrid/lib/narration.js';
import { selectSermonSegments } from '../workflows/hybrid/lib/selection.js';
import { buildAudioTimeline } from '../workflows/hybrid/lib/audio-mixer.js';
import { buildSceneAssets } from '../workflows/hybrid/lib/scene-assets.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileAsync=promisify(execFile);

const args=Object.fromEntries(process.argv.slice(2).map((arg,i,all)=>arg.startsWith('--')?[arg.slice(2),all[i+1]]:null).filter(Boolean));
const instagramUrl=args['instagram-url'];
const jobId=args['job-id'] || `hybrid-${Date.now()}`;
if (!instagramUrl) {
  console.error('Usage: node scripts/generate-hybrid-short.js --instagram-url <url> [--job-id <id>]');
  process.exit(2);
}
const jobDir=path.join(process.cwd(),'data','hybrid-jobs',jobId);
try {
  console.log(`[Hybrid] Starting job ${jobId}`);
  const source=await ingest({jobId,instagramUrl});
  const analysis=await analyze({jobDir:source.jobDir,audioPath:source.audioPath,audioDuration:source.audioDuration});
  const editorial=await createEditorial({jobDir:source.jobDir,analysis});
  const narration=await generateNarration({jobDir:source.jobDir,editorial});

  // Target 120 seconds overall; calculate the sermon allowance from the actual TTS files.
  const ttsDurations = {
    hook: await duration(narration.hook),
    commentary: await duration(narration.commentary),
    closing: await duration(narration.closing)
  };
  const totalTtsSeconds = Object.values(ttsDurations).reduce((sum,value)=>sum+value,0);
  const targetSermonSeconds = 120 - totalTtsSeconds;
  if (targetSermonSeconds <= 0) {
    throw new Error(`Total TTS ${totalTtsSeconds.toFixed(2)} detik sudah melebihi target total 120 detik.`);
  }
  console.log(`[Hybrid] TTS ${totalTtsSeconds.toFixed(2)}s; memilih segmen ceramah hingga ${targetSermonSeconds.toFixed(2)}s.`);
  const {segments,selectedSeconds}=selectSermonSegments(analysis.segments,targetSermonSeconds);
  const finalAudio=path.join(source.jobDir,'audio','final-audio.mp3');
  await buildAudioTimeline({
    jobDir:source.jobDir,
    sourceAudio:source.audioPath,
    hookAudio:narration.hook,
    commentaryAudio:narration.commentary,
    closingAudio:narration.closing,
    segments,
    outputPath:finalAudio
  });
  const finalDuration=await duration(finalAudio);
  if(finalDuration<115||finalDuration>125) {
    throw new Error(`Durasi final ${finalDuration.toFixed(2)} detik di luar target 115-125 detik. TTS=${totalTtsSeconds.toFixed(2)}s, segmen ceramah terpilih=${selectedSeconds.toFixed(2)}s, target ceramah=${targetSermonSeconds.toFixed(2)}s. Periksa cakupan timestamp segmen Gemini atau durasi editorial.`);
  }
  await validateJob({jobDir:source.jobDir,analysis,editorial,audioDuration:source.audioDuration});
  await writeJson(path.join(source.jobDir,'audio','timeline.json'),{
    jobId,sourceSegments:segments.map(({start,end,text})=>({start,end,text})),
    selectedSourceSeconds:selectedSeconds,
    targetSermonSeconds,
    ttsDurations,
    finalAudio:'audio/final-audio.mp3',
    finalDurationSeconds:finalDuration,
    ttsFiles:Object.fromEntries(Object.entries(narration).map(([k,v])=>[k,path.relative(source.jobDir,v)]))
  });
  await updateJob(source.jobDir,{status:'audio_ready',audio:{file:'audio/final-audio.mp3',durationSeconds:finalDuration}});
  console.log('[Hybrid] Audio production completed:',finalAudio);
  const visual=await buildSceneAssets({jobDir:source.jobDir,finalAudioPath:finalAudio,analysis,editorial});
  await updateJob(source.jobDir,{status:'validated',validation:{passed:true,checkedAt:new Date().toISOString()}});
  await execFileAsync('node',['scripts/render-hybrid-short.js',jobId],{maxBuffer:20*1024*1024});
  await execFileAsync('node',['scripts/generate-hybrid-thumbnail.js',jobId],{maxBuffer:20*1024*1024});
  await execFileAsync('node',['scripts/youtube-upload-hybrid.js',jobId],{maxBuffer:20*1024*1024,env:{...process.env,YOUTUBE_CLIENT_ID:process.env.YOUTUBE_CLIENT_ID||process.env.YOUTUBE_CLIENT_ID_3N,YOUTUBE_CLIENT_SECRET:process.env.YOUTUBE_CLIENT_SECRET||process.env.YOUTUBE_CLIENT_SECRET_3N,YOUTUBE_REFRESH_TOKEN:process.env.YOUTUBE_REFRESH_TOKEN||process.env.YOUTUBE_REFRESH_TOKEN_3N}});
  console.log('[Hybrid] End-to-end production completed. Scenes:',visual.scenes.length);
} catch(error) {
  await updateJob(jobDir,{status:'failed',error:{message:error.message,at:new Date().toISOString()}}).catch(()=>{});
  console.error('[Hybrid] FAILED:',error);
  process.exit(1);
}
