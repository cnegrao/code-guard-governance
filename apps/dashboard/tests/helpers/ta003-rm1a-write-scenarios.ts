// Same business workload and server clock used by the 22/12 diagnostic.
import assert from 'node:assert/strict';
import type {L14Cluster} from './m16-l14-fixtures';
import {producerCorpus,provisionS3} from './discovery-machine-s3-fixtures';
import {reviewedObjectKit,governedReconciliationArgs,named,lit} from './m16-governed-write-fixtures';
import * as scanner from '../../../../packages/scanner/src/discovery/index';
export {producerCorpus};
export const rm1aWriteProfiles=[{name:'discovery_4',keys:4},{name:'discovery_52',keys:52},{name:'human_decision',keys:1}] as const;
export type Rm1aWriteProfile=typeof rm1aWriteProfiles[number];
export async function prepareRm1aWrite(c:L14Cluster,corpus:Awaited<ReturnType<typeof producerCorpus>>,profile:Rm1aWriteProfile,label:string){
 let org:string,role:string,commands:string[],business:number,expect:number;
 if(profile.name==='human_decision'){
  org=await c.newOrg();const actor=await c.mkUser(org,[c.adminRole]);const kit=reviewedObjectKit(org,label,'CERTIFIED');await c.owner(kit.sql);role='service_role';
  commands=[`select to_json(r) from gov_repo.record_authorized_reconciliation_governed_v1(${named({...c.principal(actor),...governedReconciliationArgs(label,org,kit,actor.id)})}) r;`];business=1;expect=1;
 }else{
  const pg={...c,login:(sql:string,r:string)=>c.sql(sql,r as never)};const m=await provisionS3(pg as never);org=m.org;role=m.role;
  const sorted=[...corpus.result.candidates].filter(x=>x.finding.candidateKind!=='RELATIONSHIP').sort((a,b)=>Number(a.finding.candidateKind==='DATA_ELEMENT')-Number(b.finding.candidateKind==='DATA_ELEMENT')).slice(0,profile.keys);assert.equal(sorted.length,profile.keys);
  commands=[`select gov_repo.discovery_machine_open_run_v1('${m.binding}','Acme/Producer-Fixtures','main','github','1.0','123','commit:${'a'.repeat(40)}','2026-10-02T12:00:00Z') AS opened \\gset`, `select (:'opened'::jsonb#>>'{provenance,run_id}') AS run \\gset`];
  for(const item of sorted){const normalized=scanner.normalizeObjectCandidate(item,{candidates:corpus.result.candidates});const candidate=normalized.status==='NORMALIZED'?normalized.candidate:null;const marker='__RM1A_RUN__';
   commands.push(`select gov_repo.discovery_machine_admit_observation_v1(:'run',${lit(JSON.stringify([item.evidence]))}::jsonb,replace(${lit(JSON.stringify({...item.assertion,runId:marker}))},${lit(marker)},:'run')::jsonb);`,
    `select gov_repo.discovery_machine_admit_finding_v1(:'run',${lit(JSON.stringify(item.finding))}::jsonb,${candidate?lit(JSON.stringify(candidate))+'::jsonb':'null'});`,
    `select gov_repo.discovery_machine_create_subject_v1(:'run',${lit(item.finding.findingId)});`);
  }
  const counts={artifactsScanned:corpus.files.size,findingsDetected:profile.keys,objectCandidates:profile.keys,relationshipCandidates:0,reviewSubjectsCreated:profile.keys,proposalsCreated:0,alreadyGoverned:0,itemFailures:0};
  commands.push(`select gov_repo.discovery_machine_complete_run_v1(:'run','SUCCEEDED',${lit(JSON.stringify(counts))}::jsonb,clock_timestamp(),null);`);business=profile.keys*3+2;expect=profile.keys*3+1;
 }
 return {org,role,commands,business,expect,profile:profile.name};
}
export async function runRm1aWrite(c:L14Cluster,scenario:Awaited<ReturnType<typeof prepareRm1aWrite>>,label:string){
 const s=c.session(scenario.role as never);
 try{
  assert.equal((await s.run(`set application_name=${lit(label.slice(0,63))};`)).err,'');
  const out=await s.run([`select extract(epoch from clock_timestamp()) AS diag_start \\gset`,...scenario.commands,`select 'RM1A_DIAG_MS:'||((extract(epoch from clock_timestamp())-:diag_start)*1000)::text;`].join('\n'),240_000);assert.equal(out.err,'',out.err);
  const outcomes=out.out.split('\n').filter(x=>x.startsWith('{')).map(x=>JSON.parse(x));assert.equal(outcomes.length,scenario.expect);
  if(scenario.profile==='human_decision')assert.equal(outcomes[0].replay,false);else assert.ok(outcomes.every(x=>x.outcome==='APPLIED'));
  return Number(out.out.match(/RM1A_DIAG_MS:([0-9.]+)/)![1]);
 }finally{await s.close();}
}
