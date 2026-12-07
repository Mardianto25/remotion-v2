import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'../..');
const channel=String(process.env.TARGET_CHANNEL||'3N').toUpperCase();
if(!['3N','RC'].includes(channel)) throw new Error('TARGET_CHANNEL harus 3N atau RC.');
const input=path.join(root,'data','viral-shorts',channel,'viral-candidates.json');
const output=path.join(root,'horror','data','shorts-publish-schedule-'+channel+'.json');
const timezone='Asia/Jakarta';
const fallbackSlots=['12:00','19:00'];

function hourInJakarta(iso) {
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date(iso));
  return Number(parts.find(part=>part.type==='hour')?.value);
}
function percentile(values,p) {
  if(!values.length) return 0;
  const sorted=[...values].sort((a,b)=>a-b);
  return sorted[Math.min(sorted.length-1,Math.floor((sorted.length-1)*p))];
}
function buildSchedule(candidates) {
  const exact=candidates.filter(item=>
    item.publishedAtPrecision==='timestamp' &&
    Number.isFinite(Date.parse(item.publishedAt||'')) &&
    Number(item.views||0)>=1000
  );
  const unique=new Map(exact.map(item=>[item.sourceVideoId||item.id,item]));
  const sample=[...unique.values()];
  if(sample.length<12) {
    return {
      generatedAt:new Date().toISOString(),timezone,slots:fallbackSlots,
      source:'fallback_insufficient_timestamped_competitor_sample',
      confidence:'low',sampleSize:sample.length,minimumSampleSize:12,
      explanation:'Belum cukup video kompetitor dengan jam publikasi yang presisi. Slot ini hanya jadwal sementara, bukan hasil riset jam terbaik.',
      channelAnalyticsIncluded:false
    };
  }

  const scores=sample.map(item=>Number(item.viralScore||0));
  const threshold=percentile(scores,0.60);
  const strong=sample.filter(item=>Number(item.viralScore||0)>=threshold);
  const windows=Array.from({length:24},(_,start)=>{
    const members=strong.filter(item=>{
      const hour=hourInJakarta(item.publishedAt);
      return ((hour-start+24)%24)<2;
    });
    const weight=members.reduce((sum,item)=>{
      const views=Math.max(1,Number(item.views||0));
      const score=Math.max(1,Number(item.viralScore||1));
      return sum+Math.log1p(views)*(0.5+score/100);
    },0);
    return {start,slot:`${String((start+1)%24).padStart(2,'0')}:00`,count:members.length,weight};
  }).sort((a,b)=>b.weight-a.weight||b.count-a.count);

  let chosen=[];
  for(const candidate of windows) {
    if(chosen.every(item=>Math.min((candidate.start-item.start+24)%24,(item.start-candidate.start+24)%24)>=6)) chosen.push(candidate);
    if(chosen.length===2) break;
  }
  if(chosen.length<2) {
    return {
      generatedAt:new Date().toISOString(),timezone,slots:fallbackSlots,
      source:'fallback_insufficient_time_window_distribution',
      confidence:'low',sampleSize:sample.length,minimumSampleSize:12,
      explanation:'Data jam publikasi belum tersebar cukup untuk memilih dua slot yang berbeda secara andal. Slot sementara bukan klaim hasil riset.',
      channelAnalyticsIncluded:false
    };
  }
  const confidence=sample.length>=30?'medium':'low';
  return {
    generatedAt:new Date().toISOString(),timezone,
    slots:chosen.map(item=>item.slot),
    source:'timestamped_public_competitor_shorts_proxy',
    confidence,sampleSize:sample.length,scoredSampleSize:strong.length,
    method:'Mengelompokkan jam publikasi video kompetitor dengan timestamp presisi ke jendela dua jam; bobot memakai views dan viralScore dari snapshot riset.',
    windows:chosen.map(({start,slot,count,weight})=>({startHour:start,slot,videoCount:count,weightedScore:Number(weight.toFixed(2))})),
    explanation:'Rekomendasi berbasis pola publik kompetitor, bukan data YouTube Analytics channel '+channel+'.',
    channelAnalyticsIncluded:false
  };
}

let candidates=[];
try { candidates=JSON.parse(fs.readFileSync(input,'utf8')); }
catch(error) { throw new Error(`Tidak dapat membaca kandidat riset: ${error.message}`); }
if(!Array.isArray(candidates)) throw new Error('Format viral-candidates.json harus berupa array.');
const schedule=buildSchedule(candidates);
schedule.targetChannel=channel;
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,JSON.stringify(schedule,null,2)+'\n');
console.log(JSON.stringify(schedule,null,2));
