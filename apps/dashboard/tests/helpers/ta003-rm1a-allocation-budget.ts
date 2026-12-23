import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import type {L14Cluster} from './m16-l14-fixtures';
export async function installRm1aAllocationProbe(c:L14Cluster){
 await c.owner(`create table gov_repo.rm1a_test_allocations(txid xid8 not null,organisation_id uuid not null,positions bigint not null,fixture text not null,command text not null);
 revoke all on table gov_repo.rm1a_test_allocations from public,anon,authenticated,service_role;
 comment on table gov_repo.rm1a_test_allocations is 'Test-only append probe of ledger positions per transaction, installed after backfill; never a product object or part of timed acceptance.';
 create function gov_repo.rm1a_test_allocation_probe() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$begin
 insert into gov_repo.rm1a_test_allocations values(pg_current_xact_id(),new.organisation_id,new.last_seq-old.last_seq,current_setting('application_name'),coalesce(substring(current_query() from 'gov_repo[.]([a-z_0-9]+)'),'fixture_sql'));
 return new;end$$;
 revoke all on function gov_repo.rm1a_test_allocation_probe() from public,anon,authenticated,service_role;
 comment on function gov_repo.rm1a_test_allocation_probe() is 'Test-only positive ledger delta capture, no probe UPDATE and no production algorithm change.';
 create trigger rm1a_test_allocation_probe after update on gov_repo.hub_rm_ledger_head for each row execute function gov_repo.rm1a_test_allocation_probe();
 alter table gov_repo.hub_rm_ledger_head enable always trigger rm1a_test_allocation_probe;
 comment on trigger rm1a_test_allocation_probe on gov_repo.hub_rm_ledger_head is 'Test-only transaction allocation budget instrumentation.';`);
}
export async function assertRm1aAllocationBudget(c:L14Cluster,artifact:string){
 const value=JSON.parse(await c.owner(`with transactions as(
 select txid::text txid,string_agg(distinct fixture,' | ' order by fixture) fixture,string_agg(distinct command,' | ' order by command) command,
 sum(positions) positions,count(*) head_updates,count(distinct organisation_id) organisations from gov_repo.rm1a_test_allocations group by txid
 ),flows as(select fixture,command,count(*) transactions,max(positions) max_positions,max(head_updates) max_head_updates from transactions group by fixture,command)
 select jsonb_build_object('limit',1000,'max_positions',coalesce((select max(positions) from transactions),0),
 'flows',(select coalesce(jsonb_agg(to_jsonb(f) order by fixture,command),'[]') from flows f),
 'violations',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from transactions t where positions>1000))`));
 const dir=new URL('../../../../.artifacts/agent/',import.meta.url);mkdirSync(dir,{recursive:true});writeFileSync(new URL(artifact,dir),JSON.stringify(value,null,2)+'\n');
 assert.ok(value.flows.length>0&&value.max_positions>0,'allocation budget requires non-empty observed writes');
 assert.deepEqual(value.violations,[],'DEC-TA-003-RM1A-ALLOCATOR: existing fixture exceeded 1,000 ledger positions in one transaction');
 return value;
}
