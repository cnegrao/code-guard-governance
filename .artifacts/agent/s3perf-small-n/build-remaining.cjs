const fs=require('node:fs');
const dir='.artifacts/agent/s3perf-small-n/';
const previous=JSON.parse(fs.readFileSync(dir+'measurement.json','utf8'));
if(previous.samples.length!==2||previous.samples[0].size!==250||previous.samples[0].status!=='COMPLETE'||previous.samples[1].size!==500||!previous.error.includes('57014'))throw Error('Unexpected prior state; do not repeat an executed volume');
let src=fs.readFileSync(dir+'run.ts','utf8').replace("const receipt=join(out,'measurement.json');","const receipt=join(out,'remaining.json');");
src=src.replace("async function main(){for(const n of [250,500,1000,2000])await measure(n);record.status='COMPLETE';save();}",`async function main(){
 for(const n of [1000,2000]){
  try{await measure(n);}catch(error){
   if(!String(error).includes('57014'))throw error;
   const point=record.samples.at(-1);point.status='TIMEOUT';point.error=String(error);save();
   note('S3C '+n+' censored at 60s; no retry; continue only to the next explicitly requested independent volume');
  }
 }
 record.status=record.samples.some((s:any)=>s.status==='TIMEOUT')?'COMPLETE_WITH_TIMEOUTS':'COMPLETE';save();
}`);
if(src===fs.readFileSync(dir+'run.ts','utf8'))throw Error('Continuation was not generated');
fs.writeFileSync(dir+'remaining.ts',src);
