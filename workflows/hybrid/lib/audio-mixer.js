import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileAsync=promisify(execFile);
async function ffmpeg(args){await execFileAsync('ffmpeg',['-y',...args],{maxBuffer:10*1024*1024});}
export async function buildAudioTimeline({jobDir,sourceAudio,hookAudio,commentaryAudio,closingAudio,segments,outputPath}) {
  if (!segments?.length) throw new Error('Tidak ada segmen ceramah yang dipilih.');
  const work=path.join(jobDir,'audio','segments'); await fs.mkdir(work,{recursive:true});
  const inputs=[];
  const append=async(file,name)=>{
    if(!file) throw new Error(`Audio ${name} belum tersedia.`);
    await fs.access(file); inputs.push(file);
  };
  await append(hookAudio,'hook');
  await append(sourceAudio,'source');
  await append(commentaryAudio,'commentary');
  await append(closingAudio,'closing');
  const selected=path.join(work,'selected-sermon.mp3');
  const filters=segments.map((s,i)=>`[0:a]atrim=start=${Number(s.start)}:end=${Number(s.end)},asetpts=PTS-STARTPTS[a${i}]`).join(';');
  const concat=segments.map((_,i)=>`[a${i}]`).join('');
  await ffmpeg(['-i',sourceAudio,'-filter_complex',`${filters};${concat}concat=n=${segments.length}:v=0:a=1[out]`,'-map','[out]','-codec:a','libmp3lame','-q:a','3',selected]);
  const list=path.join(work,'concat.txt');
  const files=[hookAudio,selected,commentaryAudio,closingAudio];
  await fs.writeFile(list,files.map(f=>`file '${path.resolve(f).replace(/'/g,\"'\\\\''\")}'`).join('\\n'));
  await fs.mkdir(path.dirname(outputPath),{recursive:true});
  await ffmpeg(['-f','concat','-safe','0','-i',list,'-c:a','libmp3lame','-q:a','2',outputPath]);
  return outputPath;
}
