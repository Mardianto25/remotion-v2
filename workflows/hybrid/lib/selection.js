export function selectSermonSegments(segments,maxSeconds=72){
  const chosen=[]; let total=0;
  for(const segment of segments){
    const length=Number(segment.end)-Number(segment.start);
    if(!Number.isFinite(length)||length<=0) continue;
    if(total+length>maxSeconds) break;
    chosen.push(segment); total+=length;
  }
  if(!chosen.length) throw new Error('Tidak ada segmen ceramah yang muat dalam batas durasi hybrid.');
  return {segments:chosen,selectedSeconds:Number(total.toFixed(2))};
}
