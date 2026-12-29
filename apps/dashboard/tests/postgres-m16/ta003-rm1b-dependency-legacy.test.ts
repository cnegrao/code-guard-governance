import assert from 'node:assert/strict';
import {test} from 'node:test';
import {l14Cluster} from '../helpers/m16-l14-fixtures';
import {completeObjectFixture} from '../helpers/ta003-rm0-fixtures';
import {lit} from '../helpers/m16-governed-write-fixtures';
import {replayRm1a,installRm1bDependency} from '../helpers/ta003-rm1b-dependency-fixtures';

test('RM-1b-dep I2: locked legacy reference rejection, count-only error and atomic DDL rollback',{timeout:300_000},async t=>{
 const c=await l14Cluster(s=>t.diagnostic(s),{horizon:'M17S7B'});t.after(()=>c.stop());await replayRm1a(c);
 const org=await c.newOrg(),parent=completeObjectFixture(org,'dep-legacy-parent','AGENT'),version=completeObjectFixture(org,'dep-legacy-version','AGENT_VERSION',parent.objectId);
 await c.owner(parent.sql+version.sql);
 const table='gov_repo.canonical_normalized_object_mappings';
 const restore=await c.owner(`select string_agg(format('alter table ${table} %s trigger %I;',case tgenabled when 'A' then 'enable always' when 'R' then 'enable replica' when 'D' then 'disable' else 'enable' end,tgname),' ') from pg_trigger where tgrelid='${table}'::regclass`);
 const rules=await c.owner(`select coalesce(string_agg(format('alter table ${table} disable rule %I;',rulename),' '),'') from pg_rewrite where ev_class='${table}'::regclass and rulename<>'_RETURN'`);
 // Deliberately malformed legacy fixture, only in owned bootstrap PG. Restore
 // every original source guard before executing the successor migration.
 await c.sql(`begin;alter table ${table} disable trigger all;${rules}
 update ${table} set parent_canonical_object_id='DEP_LEGACY_MISSING' where mapping_id='mapping-${version.label}';
 ${rules.replaceAll('disable rule','enable rule')}${restore}commit;`,'m16_bootstrap');
 const oldAppend=await c.owner("select prosrc from pg_proc where oid='gov_repo.hub_rm_append_source_v1(regclass,jsonb,text,text)'::regprocedure");
 const head=await c.owner(`select last_seq from gov_repo.hub_rm_ledger_head where organisation_id='${org}'`);
 let error='';await assert.rejects(installRm1bDependency(c),e=>{error=String(e);return /HUB_RM_DEPENDENCY_LEGACY_REFERENCE count=1/.test(error);});
 for(const secret of [org,parent.objectId,version.objectId,'DEP_LEGACY_MISSING'])assert.ok(!error.includes(secret),'count-only diagnostic');
 assert.equal(await c.owner("select to_regclass('gov_repo.hub_rm_dependency') is null"),'t');
 assert.equal(await c.owner("select prosrc from pg_proc where oid='gov_repo.hub_rm_append_source_v1(regclass,jsonb,text,text)'::regprocedure"),oldAppend);
 assert.equal(await c.owner(`select last_seq from gov_repo.hub_rm_ledger_head where organisation_id='${org}'`),head);
 assert.equal(await c.owner("select to_regprocedure('gov_repo.hub_rm_dependency_link_v1(uuid,text,text,text,text)') is null"),'t');
});
