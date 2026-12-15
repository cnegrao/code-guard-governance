import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readTenantSupport,TENANT_SUPPORT_UNKNOWN_REASON_CODES} from '../../../packages/assurance-hub-contracts/src/tenant-support';
import {readTenantFields,TENANT_FIELDS_UNKNOWN_REASON_CODES} from '../../../packages/assurance-hub-contracts/src/tenant-fields';
import {readTenantM16,TENANT_M16_UNKNOWN_REASON_CODES} from '../../../packages/assurance-hub-contracts/src/tenant-m16';

const principal={organisationId:'abcdefab-1111-2222-3333-123456abcdef',actorUserId:'fedcbafe-1111-2222-3333-fedcba654321',issuedAtSeconds:1,expiresAtSeconds:2,credentialEpoch:'2026-10-01T00:00:00.123456Z'};
const request={effective_at:principal.credentialEpoch,recorded_cutoff:principal.credentialEpoch,page_size:1};
const cases=[
 {read:readTenantSupport,type:'HUB_TENANT_SUPPORT_UNKNOWN_V1',codes:TENANT_SUPPORT_UNKNOWN_REASON_CODES,fallback:'SUPPORT_ACQUISITION_UNPROVEN'},
 {read:readTenantFields,type:'HUB_TENANT_FIELDS_UNKNOWN_V1',codes:TENANT_FIELDS_UNKNOWN_REASON_CODES,fallback:'FIELDS_ACQUISITION_UNPROVEN'},
 {read:readTenantM16,type:'HUB_TENANT_M16_UNKNOWN_V1',codes:TENANT_M16_UNKNOWN_REASON_CODES,fallback:'M16_ACQUISITION_UNPROVEN'},
] as const;
for(const c of cases){
 test(`RM-0 ${c.type}: closed capacity envelope is UNKNOWN, never complete`,async()=>{
  assert.deepEqual(c.codes,[c.fallback,'CAPACITY_UNVERIFIED']);
  const envelope={type:c.type,snapshot:{state:'UNKNOWN',reason_codes:['CAPACITY_UNVERIFIED']}};
  let calls=0;
  const actual=await c.read({async rpc(){calls++;return {data:envelope,error:null};}},principal,request);
  assert.equal(calls,1);assert.deepEqual(actual,envelope);assert.ok(Object.isFrozen(actual));assert.ok(Object.isFrozen(actual.snapshot));
  assert.ok(!('complete'in actual));assert.ok(!('members'in actual));assert.ok(!('support'in actual));
 });
 test(`RM-0 ${c.type}: complete=true and volume oracle forgeries are rejected`,async()=>{
  const envelope={type:c.type,snapshot:{state:'UNKNOWN',reason_codes:['CAPACITY_UNVERIFIED']}};
  for(const forged of [
   {...envelope,complete:true}, {...envelope,pages_complete:true}, {...envelope,count:42},
   {...envelope,snapshot:{...envelope.snapshot,complete:true}},
   {...envelope,snapshot:{state:'PROVEN',reason_codes:['CAPACITY_UNVERIFIED']}},
   {...envelope,snapshot:{state:'UNKNOWN',reason_codes:['CAPACITY_UNVERIFIED','CAPACITY_UNVERIFIED']}},
   {...envelope,snapshot:{state:'UNKNOWN',reason_codes:['UNREGISTERED_REASON']}},
  ]){
   const actual=await c.read({async rpc(){return {data:forged,error:null};}},principal,request);
   assert.deepEqual(actual,{type:c.type,snapshot:{state:'UNKNOWN',reason_codes:[c.fallback]}});
   assert.ok(!('complete'in actual));assert.ok(!('members'in actual));
  }
 });
}
