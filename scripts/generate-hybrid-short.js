import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ingest, analyze, createEditorial, validateJob, updateJob, writeJson } from '../workflows/hybrid/lib/process.js';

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
  await validateJob({jobDir:source.jobDir,analysis,editorial,audioDuration:source.audioDuration});
  await writeJson(path.join(source.jobDir,'analysis','generation-summary.json'),{
    jobId,topic:analysis.topic,sourceDurationSeconds:source.audioDuration,
    sourceSegments:analysis.segments.length,editorialReady:true,
    nextStage:'TTS generation and FFmpeg timeline mix',
    publishing:'automatic upload after render; current uploader schedules private'
  });
  console.log('[Hybrid] Analysis and editorial passed initial validation.');
  console.log(`[Hybrid] Job workspace: ${source.jobDir}`);
} catch(error) {
  await updateJob(jobDir,{status:'failed',error:{message:error.message,at:new Date().toISOString()}}).catch(()=>{});
  console.error('[Hybrid] FAILED:',error);
  process.exit(1);
}
