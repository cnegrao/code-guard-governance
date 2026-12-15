import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import type {L14Cluster} from './m16-l14-fixtures';
import {REGISTERED_TA003_RM0_CAPACITY} from './m17-canonical-migration-chain';

export const rm0Readers=['hub_read_tenant_support_v1','hub_read_tenant_fields_v1','hub_read_tenant_m16_v1'] as const;
export const rm0Types='uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid';
const args='p_verified_organisation_id,p_verified_actor_user_id,p_verified_session_iat,p_verified_session_exp,p_verified_credential_epoch,p_effective_at,p_recorded_cutoff,p_page_size,p_acquisition_id';
const dir=new URL('../../../../supabase/migrations/',import.meta.url);

/** Run each existing fixture through the real service_role candidate, then
 * compare private STABLE copies of main/candidate in one owner SELECT, sharing
 * that statement's MVCC snapshot (no new application grant). Production remains
 * VOLATILE/READ COMMITTED. Separate volatile calls could see autovacuum/new XIDs
 * between them and falsely disagree only on database_snapshot/proof digests.
 * Reference bodies still look up the installed production resolver identity.
 * Thus derived digests match exactly; actual resolver body changes are listed
 * separately. Test-only reference/check routines are owner-private.
 */
export async function rm0Differential(c:L14Cluster,after:string,report?:(pins:unknown)=>void):Promise<L14Cluster>{
 for(const f of readdirSync(dir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>after&&n<REGISTERED_TA003_RM0_CAPACITY.name).sort())await c.owner(readFileSync(new URL(f,dir),'utf8'));
 const originals=await Promise.all(rm0Readers.map(n=>c.owner(`select pg_get_functiondef('gov_repo.${n}(${rm0Types})'::regprocedure)`)));
 const identities=()=>c.owner(`select jsonb_object_agg(proname,encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')) from pg_proc where oid in (${rm0Readers.map(n=>`'gov_repo.${n}(${rm0Types})'::regprocedure`).join(',')})`);
 const originalIdentities=await identities();
 const catalog=()=>c.owner(`select jsonb_build_object('routines',(select jsonb_agg(to_jsonb(p)-'prosrc' order by oid) from pg_proc p where pronamespace='gov_repo'::regnamespace),'relations',(select jsonb_agg(to_jsonb(c) order by oid) from pg_class c where relnamespace='gov_repo'::regnamespace),'defaults',(select jsonb_agg(to_jsonb(d) order by oid) from pg_default_acl d),'members',(select jsonb_agg(to_jsonb(m) order by roleid,member) from pg_auth_members m))`);
 const before=await catalog();
 await c.owner(readFileSync(new URL(REGISTERED_TA003_RM0_CAPACITY.name,dir),'utf8'));
 assert.equal(await catalog(),before,'CREATE OR REPLACE changes only the three bodies; all metadata, owners, ACLs and relations preserved');
 report?.({before:JSON.parse(originalIdentities),after:JSON.parse(await identities())});
 for(const [i,n]of rm0Readers.entries()){
  const original=originals[i]!;
  const current=await c.owner(`select pg_get_functiondef('gov_repo.${n}(${rm0Types})'::regprocedure)`);
  assert.notEqual(current,original,'resolver body identity must change');
  const stable=(ddl:string)=>ddl.replace(/\bLANGUAGE plpgsql(?:\s+VOLATILE)?/,'LANGUAGE plpgsql STABLE');
  const reference=stable(original.replace(`FUNCTION gov_repo.${n}(`,`FUNCTION gov_repo.${n}_rm0_reference(`));
  const candidateCopy=stable(current.replace(`FUNCTION gov_repo.${n}(`,`FUNCTION gov_repo.${n}_rm0_candidate(`));
  assert.notEqual(reference,original);
  assert.ok(reference.includes('LANGUAGE plpgsql STABLE')&&candidateCopy.includes('LANGUAGE plpgsql STABLE'));
  const signature=current.slice(current.indexOf('('),current.indexOf(' RETURNS'));
  await c.owner(`${reference}; REVOKE ALL ON FUNCTION gov_repo.${n}_rm0_reference(${rm0Types}) FROM PUBLIC,anon,authenticated,service_role;
   ${candidateCopy}; REVOKE ALL ON FUNCTION gov_repo.${n}_rm0_candidate(${rm0Types}) FROM PUBLIC,anon,authenticated,service_role;
   CREATE FUNCTION gov_repo.${n}_rm0_check${signature} RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $check$
   DECLARE candidate jsonb; reference jsonb; BEGIN
    SELECT gov_repo.${n}_rm0_candidate(${args}),gov_repo.${n}_rm0_reference(${args}) INTO candidate,reference;
    IF candidate IS DISTINCT FROM reference THEN RAISE EXCEPTION 'RM0_DIFFERENTIAL ${n}: %',jsonb_build_object('candidate',candidate,'reference',reference); END IF;
    RETURN candidate; END $check$;
   REVOKE ALL ON FUNCTION gov_repo.${n}_rm0_check(${rm0Types}) FROM PUBLIC,anon,authenticated,service_role;`);
 }
 return {...c,svc:async(query:string)=>{
  const actual=await c.svc(query);
  if(/^\s*select gov_repo\.(hub_read_tenant_(?:support|fields|m16)_v1)\(/i.test(query)){
   await c.owner(query.replace(/gov_repo\.(hub_read_tenant_(?:support|fields|m16)_v1)\(/g,'gov_repo.$1_rm0_check('));
  }
  return actual;
 }};
}
