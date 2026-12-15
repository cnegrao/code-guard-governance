import {responsibilityKit} from './m16-l14-responsibility-fixtures';
import {completeObjectFixture,completeRm0FixtureCluster} from './ta003-rm0-fixtures';
import {lit} from './m16-governed-write-fixtures';
import type {L14Cluster} from './m16-l14-fixtures';
/** Real governed M16 fixture plus complete Hub provenance, disposable PG17 only. */
export async function setupRm0(c:L14Cluster){
  const rk=await responsibilityKit(completeRm0FixtureCluster(c)),ctx=await rk.setup();
  const label='rm0-template',object=completeObjectFixture(ctx.org,label,'AGENT'),version=completeObjectFixture(ctx.org,label+'-version','AGENT_VERSION',object.objectId);
  await c.owner(object.sql+version.sql);
  const pin=await rk.party(ctx,'perf'),logical=rk.keyOf('AGENT',object.objectId,'BUSINESS_OWNER',pin.partyId);
  const assignment=await rk.assign(ctx,'perf',logical,pin);
  await c.owner(`begin; insert into gov_repo.agent_version_technical_profile_proposals(organisation_id,proposal_id,agent_version_candidate_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value,contract_version)
    values('${ctx.org}','proposal-${version.label}',${lit(version.candidate)},'sha256','1',repeat('b',64),'1.0');
   insert into gov_repo.agent_version_technical_profiles(organisation_id,canonical_object_id,source_proposal_id,behavior_fingerprint_algorithm,behavior_fingerprint_schema_version,behavior_fingerprint_value)
    values('${ctx.org}',${lit(version.objectId)},'proposal-${version.label}','sha256','1',repeat('b',64));
   insert into gov_repo.agent_version_technical_profile_materializations values('mat-${version.label}','${ctx.org}',${lit(version.objectId)},'proposal-${version.label}','APPLIED',now(),now());
   insert into gov_repo.execution_source_snapshots values('${ctx.org}','exec-${version.label}','scope-${version.label}',${lit(version.candidate)},${lit(version.connection)},'catalog','fixture','source',${lit(version.externalId)},'decl','snapshot-${version.label}',repeat('b',32),'1.0','UNKNOWN',now(),repeat('b',64));
   insert into gov_repo.execution_source_heads values('${ctx.org}','scope-${version.label}','exec-${version.label}');
   insert into gov_repo.execution_source_facts(organisation_id,snapshot_id,ordinal,field_key,scope_reference,resource_reference,assertion_id,evidence_id)
    values('${ctx.org}','exec-${version.label}',0,'REQUESTED_SCOPE','read','resource',${lit(version.assertion)},${lit(version.evidence)});
   insert into gov_repo.execution_field_policies values('${ctx.org}','exec-policy-${version.label}','v1','REQUESTED_SCOPE','catalog','fixture',${lit(version.connection)},'CONTRIBUTING');
   insert into gov_repo.execution_field_policy_heads values('${ctx.org}','exec-policy-${version.label}','v1');
   insert into gov_repo.execution_field_decisions values('${ctx.org}','exec-dec-${version.label}',${lit(version.objectId)},'AGENT_VERSION','exec-${version.label}','REQUESTED_SCOPE',null,'exec-policy-${version.label}','v1','ACCEPT_PROPOSED','fixture-admin',now(),repeat('b',64));
   insert into gov_repo.execution_field_states values('${ctx.org}','exec-state-${version.label}',${lit(version.objectId)},'REQUESTED_SCOPE','exec-${version.label}','exec-dec-${version.label}',null,now()); commit;`);

return {ctx,object,version,assignment,label};
}
