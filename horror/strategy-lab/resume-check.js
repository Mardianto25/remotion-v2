import fs from "node:fs/promises";
import path from "node:path";
const root=process.cwd(), strategyRoot=path.join(root,"horror","data","strategy-lab"), longRoot=path.join(root,"horror","data","long-video");
const read=async file=>{try{return JSON.parse(await fs.readFile(file,"utf8"));}catch{return null;}};
const dirs=async dir=>{try{return (await fs.readdir(dir,{withFileTypes:true})).filter(x=>x.isDirectory()).map(x=>x.name).sort().reverse();}catch{return [];}};
let pending=null;
for(const date of await dirs(strategyRoot)){
 const dir=path.join(strategyRoot,date), selected=await read(path.join(dir,"selected-for-production.json"));
 if(!selected||selected.status!=="production_failed"||!/^long-[a-z0-9-]+$/i.test(String(selected.outputId||"")))continue;
 const dataDir=path.join(longRoot,selected.outputId), upload=await read(path.join(dataDir,"youtube-upload-3N.json"));
 if(upload?.publicationStatus==="scheduled_verified"&&upload.videoId)continue;
 if(!(await read(path.join(dir,"research-report.json"))))continue;
 pending={date,outputId:selected.outputId,topic:selected.topic||selected.idea?.workingTitle||selected.idea?.titleOptions?.[0]||"",duration:selected.durationMinutes||10};break;
}
if(process.env.GITHUB_OUTPUT){
 await fs.appendFile(process.env.GITHUB_OUTPUT,"pending="+(pending?"true":"false")+"\n");
 if(pending){for(const [key,value] of Object.entries({date:pending.date,output_id:pending.outputId,topic:String(pending.topic).replace(/[\r\n]/g," "),duration:pending.duration}))await fs.appendFile(process.env.GITHUB_OUTPUT,key+"="+value+"\n");}
}
console.log(pending?"[resume] Melanjutkan "+pending.outputId+" | "+pending.topic:"[resume] Tidak ada produksi tertunda; riset baru dijalankan.");