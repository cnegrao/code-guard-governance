// Test fixture adapted from preserved S3-PERF candidate 386c25d; no production SQL imported.
// Complete S3A-E identity provenance for the existing M17 governance writers.
import {canonicalObjectKit,lit} from './m16-governed-write-fixtures';
import type {L14Cluster} from './m16-l14-fixtures';
  export function completeObjectFixture(org:string,label:string,kind='AGENT',parent?:string,support=true) {
    const evidence=`evidence-${label}`,assertion=`assertion-${label}`;
    const k=canonicalObjectKit(org,label,kind,{proposedIdentity:{reference:label},identity:`candidate:${label}`});
    const envelope=lit(JSON.stringify({assertionIds:support?[assertion]:[],evidenceIds:support?[evidence]:[]}));
    let sql=k.sql.replaceAll("'{}'",envelope);
    if(parent)sql=sql.replace('match_method,valid_from)','match_method,valid_from,parent_canonical_object_id)')
      .replace("'MANUAL',now());",`'MANUAL',now(),${lit(parent)});`);
    sql=`insert into gov_repo.discovery_evidence(organisation_id,evidence_id,handling,captured_at,content_hash,contract_version,envelope,envelope_hash)
      values('${org}',${lit(evidence)},'HASH_ONLY',now(),repeat('a',64),'1.0','{}',repeat('a',64));\n`+sql;
    sql+=`insert into gov_repo.source_assertion_evidence values('${org}',${lit(assertion)},${lit(evidence)});
    insert into gov_repo.reconciliation_decision_assertions values('decision-${label}','${org}',${lit(assertion)});
    insert into gov_repo.reconciliation_decision_evidence values('decision-${label}','${org}',${lit(evidence)});
    insert into gov_repo.review_subjects(review_subject_id,organisation_id,finding_id,candidate_kind,source_connection_id,source_external_type,source_external_id,state,detected_at)
      values('review-${label}','${org}','finding-${label}','${kind}',${lit(k.connection)},'source',${lit(k.externalId)},'CERTIFIED',now());
    insert into gov_repo.authorization_decisions(authorization_decision_id,organisation_id,review_subject_id,actor_reference,subject_kind,subject_candidate_id,requested_action,result,evaluated_at,policy_reference)
      values('auth-${label}','${org}','review-${label}','fixture-admin','CANDIDATE',${lit(k.candidate)},'CREATE_NEW','ALLOW',now(),'fixture');
    insert into gov_repo.reconciliation_invocations(invocation_id,command_id,command_fingerprint,organisation_id,review_subject_id,authorization_decision_id,reconciliation_decision_id,requested_action,actor_kind,actor_reference,requested_at,reason_code)
      values('inv-${label}','cmd-${label}','fp-${label}','${org}','review-${label}','auth-${label}','decision-${label}','CREATE_NEW','HUMAN','fixture-admin',now(),'MANUAL_APPROVAL');
    insert into gov_repo.materialization_operations(materialization_operation_id,organisation_id,reconciliation_decision_id,invocation_id,decision_family,outcome,status,idempotency_fingerprint,resulting_canonical_object_id,applied_at)
      select 'op-${label}','${org}','decision-${label}','inv-${label}','OBJECT','CREATE_NEW','APPLIED',repeat('a',64),${lit(k.objectId)},valid_from
      from gov_repo.canonical_normalized_object_mappings where mapping_id='mapping-${label}';
    insert into gov_repo.outbox_events(organisation_id,event_type,payload,payload_hash,occurred_at)
      select '${org}','GOVERNANCE_CANONICAL_OBJECT_MATERIALIZED',p,encode(sha256(convert_to(p::text,'UTF8')),'hex'),now()
      from (select jsonb_build_object('organisationId','${org}','reconciliationDecisionId','decision-${label}','materializationOperationId','op-${label}',
        'canonicalObjectId',${lit(k.objectId)},'outcome','CREATE_NEW','mappingId','mapping-${label}') p) v;
    update gov_repo.acquisition_runs set status='SUCCEEDED',completed_at=clock_timestamp() where run_id='run-${label}';`;
    if(!support)sql=sql.replace(/^\s*insert into gov_repo.reconciliation_decision_(?:assertions|evidence)[^\n]*\n/gm,'\n');
    if(kind==='AGENT_VERSION')sql=sql.replace("'fixture','DECLARED'","'DIRECT_AGENT_EXECUTION_V1','DECLARED'");
    return {...k,label,evidence,assertion,sql};
  }


export function completeRm0FixtureCluster(c:L14Cluster):L14Cluster {
 return {...c,owner:async(sql:string)=>{
  if(sql.includes('insert into gov_repo.acquisition_runs')&&sql.includes('insert into gov_repo.canonical_objects')){
   const objects=[...sql.matchAll(/insert into gov_repo\.canonical_objects[^;]*values\('canonical-object:([^']+)','([^']+)','([^']+)'/g)];
   if(objects.length){
    const parent=(kind:string)=>objects.find(x=>x[3]===kind)?.[1];
    sql=objects.map(m=>completeObjectFixture(m[2]!,m[1]!,m[3]!,m[3]==='AGENT_VERSION'?'canonical-object:'+parent('AGENT'):m[3]==='DATA_ELEMENT'?'canonical-object:'+parent('DATA_ASSET'):undefined).sql).join('\n');
   }
  }
  return c.owner(sql);
 }};
}
