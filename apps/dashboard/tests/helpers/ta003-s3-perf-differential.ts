import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import type {L14Cluster} from './m16-l14-fixtures';
import {lit} from './m16-governed-write-fixtures';
import {REGISTERED_TA003_S3_PERF} from './m17-canonical-migration-chain';

export const perfMigration=REGISTERED_TA003_S3_PERF.name;
const dir=new URL('../../../../supabase/migrations/',import.meta.url);
export const perfReaders=['hub_read_tenant_support_v1','hub_read_tenant_fields_v1','hub_read_tenant_m16_v1'] as const;
const types='uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid';
const args='p_verified_organisation_id,p_verified_actor_user_id,p_verified_session_iat,p_verified_session_exp,p_verified_credential_epoch,p_effective_at,p_recorded_cutoff,p_page_size,p_acquisition_id';

/** Apply through main@eef58f0, then the successor. Test-only reference routines
 * retain the pinned main query verbatim. Their pg_get_functiondef lookup still
 * names the installed production resolver, so both sides use the SAME identity.
 * This proves every output byte including all data/proof hashes without masking
 * arbitrary digest fields. The real deployment identity change is checked apart.
 * Called only after each historical migration's original catalog assertions.
 */
export async function admissionDifferential(c:L14Cluster,after:string):Promise<L14Cluster>{
 for(const f of readdirSync(dir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>after&&n<perfMigration).sort())await c.owner(readFileSync(new URL(f,dir),'utf8'));
 const definitions=await Promise.all(perfReaders.map(n=>c.owner(`select pg_get_functiondef('gov_repo.${n}(${types})'::regprocedure)`)));
 const catalog=()=>c.owner(`select jsonb_build_object('routines',(select jsonb_agg(to_jsonb(p)-'prosrc' order by oid) from pg_proc p where pronamespace='gov_repo'::regnamespace),
 'relations',(select jsonb_agg(to_jsonb(r) order by oid) from pg_class r where relnamespace='gov_repo'::regnamespace),
 'defaults',(select jsonb_agg(to_jsonb(d) order by oid) from pg_default_acl d),'members',(select jsonb_agg(to_jsonb(m) order by roleid,member) from pg_auth_members m))`);
 const before=await catalog();
 await c.owner(readFileSync(new URL(perfMigration,dir),'utf8'));
 assert.equal(await catalog(),before,'same routine identities/config/owner/ACL and every relation/default/membership');
 for(const [i,n] of perfReaders.entries()){
  const current=await c.owner(`select pg_get_functiondef('gov_repo.${n}(${types})'::regprocedure)`);
  assert.notEqual(createHash('sha256').update(current).digest('hex'),createHash('sha256').update(definitions[i]!).digest('hex'),'real resolver identity changes');
  const reference=definitions[i]!.replace(`FUNCTION gov_repo.${n}(`,`FUNCTION gov_repo.${n}_main_reference(`);
  assert.notEqual(reference,definitions[i]);
  await c.owner(reference+`; REVOKE ALL ON FUNCTION gov_repo.${n}_main_reference(${types}) FROM PUBLIC,anon,authenticated,service_role; GRANT EXECUTE ON FUNCTION gov_repo.${n}_main_reference(${types}) TO service_role;`);
  const signature=current.slice(current.indexOf('('),current.indexOf(' RETURNS'));
  await c.owner(`CREATE FUNCTION gov_repo.${n}_perf_check${signature} RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $check$
   DECLARE candidate jsonb; reference jsonb; BEGIN
    candidate:=gov_repo.${n}(${args}); reference:=gov_repo.${n}_main_reference(${args});
    IF candidate IS DISTINCT FROM reference THEN RAISE EXCEPTION 'S3_PERF_DIFFERENTIAL ${n}: %',jsonb_build_object('candidate',candidate,'reference',reference); END IF;
    RETURN candidate; END $check$;
   REVOKE ALL ON FUNCTION gov_repo.${n}_perf_check(${types}) FROM PUBLIC,anon,authenticated,service_role;
   GRANT EXECUTE ON FUNCTION gov_repo.${n}_perf_check(${types}) TO service_role;`);
 }
 return {...c,svc:async(query:string)=>c.svc(query.replace(/gov_repo\.(hub_read_tenant_(?:support|fields|m16)_v1)\(/g,'gov_repo.$1_perf_check('))};
}
