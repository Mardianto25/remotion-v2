import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';

const exec = promisify(execFile);
const root = process.cwd();
const work = path.join(root, 'out/long-video');
const framesDir = path.join(work, 'ocr-frames');
const overlaysDir = path.join(work, 'ocr-overlays');
const apiKey = process.env.GEMINI_API_KEY;
const ai = new GoogleGenAI({ apiKey });
const transcribeModel = process.env.GEMINI_TRANSCRIBE_MODEL || 'gemini-3.5-flash';
const translateModel = process.env.GEMINI_TRANSLATE_MODEL || 'gemini-3.5-flash';
const ttsModel = process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts';
const voice = process.env.GEMINI_TTS_VOICE || 'Kore';

function assert(condition, message) { if (!condition) throw new Error(message); }
async function run(command, args, options = {}) {
  const result = await exec(command, args, { maxBuffer: 32 * 1024 * 1024, ...options });
  return result;
}
function cleanJson(text) {
  return String(text || '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
}
function wavHeader(dataLength, sampleRate = 24000, channels = 1) {
  const h = Buffer.alloc(44);
  h.write('RIFF',0); h.writeUInt32LE(36 + dataLength,4); h.write('WAVE',8);
  h.write('fmt ',12); h.writeUInt32LE(16,16); h.writeUInt16LE(1,20);
  h.writeUInt16LE(channels,22); h.writeUInt32LE(sampleRate,24);
  h.writeUInt32LE(sampleRate * channels * 2,28); h.writeUInt16LE(channels * 2,32);
  h.writeUInt16LE(16,34); h.write('data',36); h.writeUInt32LE(dataLength,40);
  return h;
}
function toSrtTime(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const hh = Math.floor(ms / 3600000), mm = Math.floor(ms % 3600000 / 60000);
  const ss = Math.floor(ms % 60000 / 1000), mmm = ms % 1000;
  return [hh,mm,ss].map(x => String(x).padStart(2,'0')).join(':') + ',' + String(mmm).padStart(3,'0');
}
function splitSentences(text) {
  return String(text).match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map(x => x.trim()).filter(Boolean) || [String(text).trim()];
}
function escapeDrawtext(s) {
  return String(s).replace(/\\/g,'\\\\').replace(/:/g,'\\:').replace(/'/g,"\\'").replace(/%/g,'\\%').replace(/,/g,'\\,').replace(/\[/g,'\\[').replace(/\]/g,'\\]');
}
async function geminiText(model, prompt, parts = []) {
  const response = await ai.models.generateContent({
    model,
    contents: [{ role: 'user', parts: [...parts, { text: prompt }] }]
  });
  return response.text || response.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
}
async function transcribeAudio(audioPath) {
  const dir = path.join(work, 'audio-chunks');
  await fs.mkdir(dir, { recursive: true });
  const duration = Number((await run('ffprobe', ['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',audioPath])).stdout.trim());
  const chunks = Math.ceil(duration / 240);
  const texts = [];
  for (let i = 0; i < chunks; i++) {
    const chunkPath = path.join(dir, `chunk-${String(i+1).padStart(3,'0')}.mp3`);
    await run('ffmpeg', ['-y','-ss',String(i*240),'-i',audioPath,'-t','240','-vn','-ac','1','-ar','24000','-b:a','64k',chunkPath]);
    const data = (await fs.readFile(chunkPath)).toString('base64');
    const text = await geminiText(transcribeModel,
      'Transcribe semua ucapan yang terdengar dalam audio ini secara verbatim dalam bahasa sumbernya. Jangan terjemahkan. Jangan merangkum. Pertahankan nama, angka, dan urutan. Keluarkan hanya transkrip teks.',
      [{ inlineData: { mimeType: 'audio/mpeg', data } }]
    );
    assert(text.trim(), `Transkripsi chunk ${i+1} kosong.`);
    texts.push(text.trim());
    console.log(`[ASR] Chunk ${i+1}/${chunks} selesai.`);
  }
  return { text: texts.join('\n\n'), duration };
}
async function translateText(text) {
  return (await geminiText(translateModel,
    'Terjemahkan naskah berikut ke Bahasa Indonesia yang alami dan mudah didengar. Pertahankan seluruh informasi, urutan, nama, angka, dan maksud. Gunakan gaya percakapan natural, bukan terjemahan kaku. Jangan menambah fakta. Keluarkan hanya hasil terjemahan.\n\n' + text
  )).trim();
}
async function generateTts(text, outputPath) {
  const sentences=splitSentences(text);
  const chunks=[];
  let current='';
  for (const sentence of sentences) {
    if (current && (current.length+sentence.length+1)>2400) { chunks.push(current); current=''; }
    current += (current?' ':'') + sentence;
  }
  if (current) chunks.push(current);
  const pcmParts=[];
  for (let i=0;i<chunks.length;i++) {
    const response = await ai.models.generateContent({
      model: ttsModel,
      contents: [{ parts: [{ text: 'Bacakan teks Bahasa Indonesia berikut dengan suara narator natural, jelas, hangat, tempo percakapan wajar, intonasi ekspresif secukupnya. Jangan menambah, mengurangi, atau menerjemahkan ulang kata.\\n\\n' + chunks[i] }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          languageCode: 'id-ID',
          voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } }
        }
      }
    });
    const audio = response.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data)?.inlineData?.data;
    assert(audio, `Gemini TTS tidak menghasilkan audio untuk bagian ${i+1}.`);
    const pcm=Buffer.from(audio,'base64');
    assert(pcm.length>1000,`Audio TTS bagian ${i+1} kosong.`);
    pcmParts.push(pcm);
    console.log(`[TTS] Bagian ${i+1}/${chunks.length} selesai.`);
  }
  const pcm=Buffer.concat(pcmParts);
  await fs.writeFile(outputPath, Buffer.concat([wavHeader(pcm.length), pcm]));
}
async function detectOcr(videoPath, duration) {
  await fs.mkdir(framesDir, { recursive: true });
  await fs.mkdir(overlaysDir, { recursive: true });
  await run('ffmpeg', ['-y','-i',videoPath,'-vf','fps=1/2,scale=1280:-1','-q:v','3',path.join(framesDir,'frame-%05d.jpg')]);
  const files = (await fs.readdir(framesDir)).filter(x => x.endsWith('.jpg')).sort();
  const detections = [];
  const frameInterval = 2;
  const probe = JSON.parse((await run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',videoPath])).stdout);
  const width = probe.streams[0].width, height = probe.streams[0].height;
  for (let i=0;i<files.length;i++) {
    const frame = path.join(framesDir,files[i]);
    const tsv = (await run('tesseract',[frame,'stdout','tsv','-l','eng'])).stdout;
    const lines = tsv.split('\n').slice(1);
    const words = [];
    for (const line of lines) {
      const c = line.split('\t');
      if (c.length < 12 || Number(c[10]) < 55 || !c[11]?.trim()) continue;
      words.push({text:c[11].trim(),x:Number(c[6]),y:Number(c[7]),w:Number(c[8]),h:Number(c[9])});
    }
    const grouped = [];
    for (const word of words) {
      const last = grouped[grouped.length-1];
      if (last && Math.abs(last.y-word.y)<Math.max(12,last.h) && word.x-(last.x+last.w)<45) {
        last.text += ' ' + word.text;
        last.w = Math.max(last.x+last.w,word.x+word.w)-last.x;
        last.h = Math.max(last.h,word.h);
      } else grouped.push({...word});
    }
    for (const item of grouped) {
      if (item.w < 24 || item.h < 9 || item.text.length < 2) continue;
      const sx = width/1280, sy = height/(height*1280/width);
      const x = Math.max(0,Math.round(item.x*sx)), y = Math.max(0,Math.round(item.y*sy));
      const w = Math.min(width-x,Math.round(item.w*sx)), h = Math.min(height-y,Math.round(item.h*sy));
      const start = i*frameInterval, end = Math.min(duration,(i+1)*frameInterval);
      const prior = detections.find(d => d.sourceText.toLowerCase()===item.text.toLowerCase() && Math.abs(d.x-x)<40 && Math.abs(d.y-y)<30 && start-d.end<=2.1);
      if (prior) { prior.end=end; prior.w=Math.max(prior.w,w); prior.h=Math.max(prior.h,h); }
      else detections.push({sourceText:item.text,x,y,w,h,start,end});
    }
  }
  return { detections, width, height };
}
async function translateOcr(detections) {
  const unique = [...new Set(detections.map(d=>d.sourceText))].slice(0,100);
  if (!unique.length) return detections;
  const raw = await geminiText(translateModel,
    'Terjemahkan setiap teks layar ke Bahasa Indonesia. Jawab JSON object dengan key persis teks sumber dan value terjemahannya. Pertahankan nama merek, nama orang, URL, dan username. Jangan menambah penjelasan.\n' + JSON.stringify(unique)
  );
  let map = {};
  try { map = JSON.parse(cleanJson(raw)); }
  catch { console.warn('[OCR] JSON terjemahan tidak valid; teks overlay dilewati.'); return []; }
  return detections.map(d=>({...d, translatedText:String(map[d.sourceText] || d.sourceText)}))
    .filter(d=>d.translatedText && d.translatedText!==d.sourceText);
}
async function createSubtitle(text, duration, file) {
  const sentences = splitSentences(text);
  const weights = sentences.map(s=>Math.max(1,s.replace(/\\s/g,'').length));
  const total = weights.reduce((a,b)=>a+b,0);
  let cursor=0;
  const cues=sentences.map((sentence,i)=>{
    const start=duration*cursor/total; cursor+=weights[i];
    const end=i===sentences.length-1?duration:duration*cursor/total;
    return { index:i+1, start, end, text:sentence };
  });
  const srt=cues.map(c=>`${c.index}\\n${toSrtTime(c.start)} --> ${toSrtTime(c.end)}\\n${c.text}`).join('\\n\\n')+'\\n';
  const vtt='WEBVTT\\n\\n'+cues.map(c=>`${toSrtTime(c.start).replace(',', '.')} --> ${toSrtTime(c.end).replace(',', '.')}\\n${c.text}`).join('\\n\\n')+'\\n';
  await fs.writeFile(file,srt,'utf8');
  await fs.writeFile('public/subtitles-id.vtt',vtt,'utf8');
}
async function renderVideo(sourcePath, audioPath, subtitlePath, ocrItems, duration) {
  const filters=[];
  for (let i=0;i<ocrItems.length;i++) {
    const item=ocrItems[i];
    const textFile=path.join(overlaysDir,`text-${i}.txt`);
    await fs.writeFile(textFile,item.translatedText.replace(/\r?\n/g,' ').slice(0,160),'utf8');
    const enable=`between(t,${item.start.toFixed(2)},${item.end.toFixed(2)})`;
    filters.push(`drawbox=x=${item.x-5}:y=${item.y-4}:w=${item.w+10}:h=${item.h+8}:color=black@0.78:t=fill:enable='${enable}'`);
    filters.push(`drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:textfile='${textFile}':x=${item.x}:y=${item.y}:fontsize=${Math.max(16,Math.min(48,item.h))}:fontcolor=white:fix_bounds=true:enable='${enable}'`);
  }
  filters.push(`subtitles='${subtitlePath.replace(/\\/g,'/').replace(/:/g,'\\:')}'`);
  // Force a landscape 16:9 master so YouTube does not classify a short vertical source as a Short.
  filters.push('scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black,setsar=1');
  const filter = filters.join(',');
  const ttsDuration = Number((await run('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',audioPath])).stdout.trim());
  const speed = Math.max(0.5,Math.min(2,ttsDuration/duration));
  const fittedAudio = path.join(work,'indonesian-audio-fitted.wav');
  await run('ffmpeg',['-y','-i',audioPath,'-filter:a',`atempo=${speed.toFixed(5)},apad,atrim=0:${duration.toFixed(3)}`,'-ar','24000','-ac','1',fittedAudio]);
  await run('ffmpeg',[
    '-y','-i',sourcePath,'-i',fittedAudio,
    '-map','0:v:0','-map','1:a:0',
    '-vf',filter,'-c:v','libx264','-preset','veryfast','-crf','20',
    '-c:a','aac','-b:a','192k','-t',String(duration),'-movflags','+faststart',
    path.join(work,'video.mp4')
  ]);
}
async function main() {
  assert(apiKey,'Secret GEMINI_API_KEY belum diatur.');
  const url=String(process.env.INSTAGRAM_URL||'').trim();
  const parsed=new URL(url);
  assert(['instagram.com','www.instagram.com'].includes(parsed.hostname),'URL harus berasal dari instagram.com.');
  await fs.rm(work,{recursive:true,force:true});
  await fs.mkdir(work,{recursive:true});
  await fs.mkdir('public',{recursive:true});
  const source=path.join(work,'source.mp4');
  console.log('[Download] Mengunduh video Instagram beserta animasi aslinya...');
  const meta=(await run('yt-dlp',['--js-runtimes','node','--no-playlist','--no-warnings','--dump-single-json',url])).stdout;
  const metadata=JSON.parse(meta);
  await run('yt-dlp',['--js-runtimes','node','--no-playlist','--no-warnings','-f','bv*+ba/b','--merge-output-format','mp4','-o',source,url]);
  assert((await fs.stat(source)).size>0,'Video sumber gagal diunduh.');
  const duration=Number((await run('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',source])).stdout.trim());
  assert(duration>0,'Durasi video sumber tidak valid.');
  const audio=path.join(work,'source-audio.mp3');
  await run('ffmpeg',['-y','-i',source,'-vn','-ac','1','-ar','24000','-b:a','64k',audio]);
  console.log('[ASR] Transkripsi audio bahasa sumber...');
  const asr=await transcribeAudio(audio);
  await fs.writeFile('public/source-transcript-en.txt',asr.text,'utf8');
  console.log('[Translate] Menerjemahkan transkrip ke Bahasa Indonesia...');
  const translated=await translateText(asr.text);
  assert(translated.length>0,'Terjemahan audio kosong.');
  await fs.writeFile('public/transcript.txt',translated,'utf8');
  await fs.writeFile(path.join(work,'translation-id.json'),JSON.stringify({sourceLanguage:'auto-detected',targetLanguage:'id-ID',sourceTranscript:asr.text,translatedTranscript:translated},null,2));
  const ttsPath=path.join(work,'indonesian-audio.wav');
  console.log('[TTS] Membuat dubbing Bahasa Indonesia natural...');
  await generateTts(translated,ttsPath);
  console.log('[OCR] Mendeteksi teks yang tertanam di dalam video...');
  const ocr=await detectOcr(source,duration);
  const translatedOcr=await translateOcr(ocr.detections);
  console.log('[OCR] Teks yang berhasil diterjemahkan:',translatedOcr.length);
  await createSubtitle(translated,duration,'public/subtitles-id.srt');
  await fs.mkdir('public/images',{recursive:true});
  await run('ffmpeg',['-y','-ss',String(Math.min(2,duration/4)),'-i',source,'-frames:v','1','-q:v','2','public/images/thumbnail-frame.jpg']);
  await fs.writeFile('public/subtitles.json',JSON.stringify([{start:0,end:duration,text:translated.slice(0,500),image:'images/thumbnail-frame.jpg'}],null,2));
  await renderVideo(source,ttsPath,path.resolve('public/subtitles-id.srt'),translatedOcr,duration);
  await fs.writeFile(path.join(work,'source-info.json'),JSON.stringify({
    sourceUrl:url,originalTitle:metadata.title||'Instagram video',originalDescription:metadata.description||'',
    durationSeconds:duration,visualStyle:'original-source-video',sceneCount:ocr.detections.length,
    ocrItems:translatedOcr.length,sourceVideoPreserved:true,audioPolicy:'Replace source audio with Indonesian Gemini TTS',
    textPolicy:'OCR-detected on-screen text covered and replaced with Indonesian overlay'
  },null,2));
  await fs.writeFile(path.join(work,'ocr-translation.json'),JSON.stringify(translatedOcr,null,2));
  await fs.copyFile('public/subtitles-id.srt',path.join(work,'subtitles-id.srt'));
  console.log(JSON.stringify({success:true,durationSeconds:duration,translatedTextCharacters:translated.length,ocrItems:translatedOcr.length,video:path.join(work,'video.mp4')},null,2));
}
main().catch(error=>{console.error('[Localization failed]',error);process.exit(1);});
