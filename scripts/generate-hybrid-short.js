import path from 'node:path';
import { ingest, analyze, createEditorial, validateJob, updateJob, writeJson, duration } from '../workflows/hybrid/lib/process.js';
import { generateNarration } from '../workflows/hybrid/lib/narration.js';
import { selectSermonSegments } from '../workflows/hybrid/lib/selection.js';
import { buildAudioTimeline } from '../workflows/hybrid/lib/audio-mixer.js';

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
  const {segments,selectedSeconds}=selectSermonSegments(analysis.segments,72);
  const finalAudio=path.join(source.jobDir,'audio','final-audio.mp3');
  await buildAudioTimeline({jobDir:source.jobDir,sourceAudio:source.audioPath,...narration,segments,outputPath:finalAudio});
  const finalDuration=await duration(finalAudio);
  if(finalDuration<115||finalDuration>125) throw new Error(`Durasi final ${finalDuration.toFixed(2)} detik di luar target 115-125 detik. Perlu revisi editorial/segment selection.`);
  await validateJob({jobDir:source.jobDir,analysis,editorial,audioDuration:source.audioDuration});
  await writeJson(path.join(source.jobDir,'audio','timeline.json'),{
    jobId,sourceSegments:segments.map(({start,end,text})=>({start,end,text})),
    selectedSourceSeconds:selectedSeconds,finalAudio:'audio/final-audio.mp3',
    finalDurationSeconds:finalDuration,ttsFiles:Object.fromEntries(Object.entries(narration).map(([k,v])=>[k,path.relative(source.jobDir,v)]))
  });
  await updateJob(source.jobDir,{status:'audio_ready',audio:{file:'audio/final-audio.mp3',durationSeconds:finalDuration}});
  console.log('[Hybrid] Audio production completed:',finalAudio);
  console.log('[Hybrid] Next: scene assets, Remotion composition, render, then automatic upload.');
} catch(error) {
  await updateJob(jobDir,{status:'failed',error:{message:error.message,at:new Date().toISOString()}}).catch(()=>{});
  console.error('[Hybrid] FAILED:',error);
  process.exit(1);
}
