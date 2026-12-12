const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const dir='.artifacts/agent/s3perf-small-n',sizes=[250,500,1000,2000];
function parseLog(text){
 const plans=[];let start=0;
 while((start=text.indexOf('\n{',start))>=0){
  start++;let depth=0,quoted=false,escape=false,end=start;
  for(;end<text.length;end++){
   const c=text[end];if(quoted){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')quoted=false;}
   else if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&!--depth){end++;break;}
  }
  try{const p=JSON.parse(text.slice(start,end));p.duration_ms=Number(text.slice(Math.max(0,start-150),start).match(/duration: ([\d.]+) ms/)?.[1]??0);plans.push(p);}catch{}
  start=end;
 }return plans;
}
const all=new Map(),plansBySize={};
for(const size of sizes){
 const nested=path.join(dir,'nested-'+size+'.log');if(!fs.existsSync(nested))continue;
 const plans=parseLog(fs.readFileSync(nested,'utf8'));
 fs.writeFileSync(path.join(dir,'nested-plans-'+size+'.json'),JSON.stringify(plans,null,2));
 plansBySize[size]=plans.map(p=>({duration_ms:p.duration_ms,query:p['Query Text']?.slice(0,150)}));
 const outer=path.join(dir,'outer-'+size+'.json');
 if(fs.existsSync(outer))try{const p=JSON.parse(fs.readFileSync(outer,'utf8'));for(const entry of p)plans.push({...entry,_label:'outer'});}catch{}
 const occurrences=new Map();
 for(const plan of plans){
  const query=plan['Query Text']??'';
  const statement=plan._label??(query.startsWith('WITH RECURSIVE objects AS MATERIALIZED')?'assembly':crypto.createHash('sha256').update(query).digest('hex').slice(0,12));
  const occurrence=occurrences.get(statement)??0;occurrences.set(statement,occurrence+1);
  const statementId=statement+':'+occurrence;
  function walk(n,rawPath,parentKey,anchor){
   if(!n)return;
   const label=[n['Subplan Name'],n['Node Type'],n['CTE Name']&&'CTE='+n['CTE Name'],n['Relation Name']&&'rel='+n['Relation Name'],n.Alias&&'alias='+n.Alias,n['Index Name']&&'index='+n['Index Name'],n['Join Type']&&'join='+n['Join Type']].filter(Boolean).join(' / ');
   const key=parentKey+' > '+rawPath.split('/').at(-1)+' '+label;
   const currentAnchor=n['Subplan Name']??anchor;
   const item=all.get(key)??{key,statement:statementId,path:rawPath,label,anchor:currentAnchor,volumes:{}};
   const loops=n['Actual Loops']??0,rows=n['Actual Rows']??0,removed=n['Rows Removed by Filter']??0,joinRemoved=n['Rows Removed by Join Filter']??0;
   item.volumes[size]={loops,rows_per_loop:rows,filter_removed_per_loop:removed,join_removed_per_loop:joinRemoved,
    returned_work:loops*rows,tuple_work:loops*(rows+removed+joinRemoved),ms_per_loop:n['Actual Total Time']??0,total_ms:(n['Actual Total Time']??0)*loops,
    estimated_total_cost:n['Total Cost'],shared_hits:n['Shared Hit Blocks']??0,shared_reads:n['Shared Read Blocks']??0,temp_read:n['Temp Read Blocks']??0,temp_written:n['Temp Written Blocks']??0};
   all.set(key,item);for(const [i,c]of(n.Plans??[]).entries())walk(c,rawPath+'/'+i,key,currentAnchor);
  }walk(plan.Plan,'root',statementId,statementId);
 }
}
const ratio=(a,b)=>a===undefined||b===undefined?null:a===0?(b===0?null:'INF'):b/a;
const fmt=x=>x===null?'—':x==='INF'?'∞':Number(x).toFixed(3);
const high=x=>x==='INF'||typeof x==='number'&&x>2;
const records=[...all.values()].map((r,index)=>{
 r.id='N'+String(index+1).padStart(4,'0');r.ratios={};
 for(let i=1;i<sizes.length;i++){
  const a=r.volumes[sizes[i-1]],b=r.volumes[sizes[i]];
  r.ratios[sizes[i-1]+'-'+sizes[i]]=Object.fromEntries(['loops','rows_per_loop','returned_work','tuple_work','total_ms','estimated_total_cost'].map(k=>[k,ratio(a?.[k],b?.[k])]));
 }
 r.flag=Object.values(r.ratios).some(v=>high(v.tuple_work)||high(v.total_ms));return r;
});
fs.writeFileSync(path.join(dir,'nodes.json'),JSON.stringify(records,null,2));
fs.writeFileSync(path.join(dir,'statements.json'),JSON.stringify(plansBySize,null,2));
const columns=['id','statement','anchor','path','label',...sizes.flatMap(n=>['loops','rows_per_loop','filter_removed_per_loop','join_removed_per_loop','returned_work','tuple_work','total_ms','estimated_total_cost','shared_hits','shared_reads','temp_read','temp_written'].map(k=>n+'_'+k)),...['250-500','500-1000','1000-2000'].flatMap(p=>['loops','rows_per_loop','returned_work','tuple_work','total_ms','estimated_total_cost'].map(k=>p+'_'+k)), 'over_2x_work_or_time'];
const csv=[columns];
for(const r of records)csv.push([r.id,r.statement,r.anchor,r.path,r.label,...sizes.flatMap(n=>['loops','rows_per_loop','filter_removed_per_loop','join_removed_per_loop','returned_work','tuple_work','total_ms','estimated_total_cost','shared_hits','shared_reads','temp_read','temp_written'].map(k=>r.volumes[n]?.[k]??'')),...['250-500','500-1000','1000-2000'].flatMap(p=>['loops','rows_per_loop','returned_work','tuple_work','total_ms','estimated_total_cost'].map(k=>r.ratios[p][k]??'')),r.flag]);
fs.writeFileSync(path.join(dir,'nodes.csv'),csv.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\n')+'\n');
const mark=x=>high(x)?'**'+fmt(x)+'×**':fmt(x)+(x===null?'':'×');
let md='# S3C — tabela completa por nó\n\nCada célula N contém `loops × linhas por loop`. W é trabalho de tuplas: loops × (linhas + removidas por filtro + removidas por join). T é tempo inclusivo por loop × loops. Razões >2 em W ou T estão em negrito, inclusive nós com tempo muito pequeno. ∞ indica zero→positivo, não uma razão finita; — significa ausente/não executado/0÷0. Não se somam tempos ou buffers de pais e filhos. O CSV contém também as razões separadas de loops, linhas por loop, custo estimado e todos os buffers. Mudanças na árvore produzem linhas distintas em vez de alinhar nós diferentes.\n\n';
md+='| ID / nó / caminho | 250 L×R | 500 L×R | 1000 L×R | 2000 L×R | W 250→500 | W 500→1000 | W 1000→2000 | T 250→500 | T 500→1000 | T 1000→2000 |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|\n';
for(const r of records)md+='| '+[r.id+' '+r.label+' ('+r.statement+' '+r.path+')',...sizes.map(n=>r.volumes[n]?r.volumes[n].loops+' × '+r.volumes[n].rows_per_loop:'—'),...['tuple_work','total_ms'].flatMap(k=>['250-500','500-1000','1000-2000'].map(p=>mark(r.ratios[p][k])))].map(v=>String(v).replaceAll('|','\\|')).join(' | ')+' |\n';
fs.writeFileSync(path.join(dir,'nodes.md'),md);
const top=records.filter(r=>r.statement==='assembly:0').sort((a,b)=>(b.volumes[500]?.total_ms??b.volumes[250]?.total_ms??0)-(a.volumes[500]?.total_ms??a.volumes[250]?.total_ms??0)).slice(0,20);
const report={nodes:records.length,flagged:records.filter(r=>r.flag).length,plans:plansBySize,top:top.map(r=>({id:r.id,label:r.label,anchor:r.anchor,volumes:r.volumes,ratios:r.ratios}))};
fs.writeFileSync(path.join(dir,'top.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({nodes:report.nodes,flagged_computable:report.flagged,plans:report.plans}));
