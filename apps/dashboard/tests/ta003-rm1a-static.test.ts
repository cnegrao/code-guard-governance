import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {REGISTERED_TA003_RM1A_GRAPH} from './helpers/m17-canonical-migration-chain';
const migration='20261216010000_ta003_rm1a_s3c_bitemporal_graph_v1.sql';
const sql=readFileSync(new URL('../../../supabase/migrations/'+migration,import.meta.url),'utf8').replaceAll('\r\n','\n');
const code=sql.replace(/--[^\n]*/g,'');
test('RM-1a migration is pinned to its exact successor name and LF SHA-256',()=>{
 assert.equal(migration,REGISTERED_TA003_RM1A_GRAPH.name);
 assert.equal(createHash('sha256').update(sql).digest('hex'),REGISTERED_TA003_RM1A_GRAPH.sha256_lf);
});
test('RM-1a: every new relation, column, constraint, index, function and trigger has a glossary comment',()=>{
 const tables=[...code.matchAll(/CREATE TABLE gov_repo\.(\w+) \(([\s\S]*?)\);/g)];
 assert.equal(tables.length,4);
 for(const [,table,body] of tables){
  assert.ok(code.includes(`COMMENT ON TABLE gov_repo.${table} IS `),table);
  for(const piece of body.split(',')){
   const column=piece.trim().match(/^(\w+)\s+(?:uuid|text|bigint|jsonb|regclass|timestamptz)\b/)?.[1];
   if(column)assert.ok(code.includes(`COMMENT ON COLUMN gov_repo.${table}.${column} IS `),table+'.'+column);
  }
  for(const [,constraint,kind] of body.matchAll(/CONSTRAINT (\w+) (PRIMARY KEY|UNIQUE|FOREIGN KEY|CHECK)/g)){
   assert.ok(code.includes(`COMMENT ON CONSTRAINT ${constraint} ON gov_repo.${table} IS `),constraint);
   if(kind==='PRIMARY KEY'||kind==='UNIQUE')assert.ok(code.includes(`COMMENT ON INDEX gov_repo.${constraint} IS `),constraint);
  }
  assert.ok(code.includes(`ALTER TABLE gov_repo.${table} OWNER TO postgres;`));
  assert.ok(code.includes(`ALTER TABLE gov_repo.${table} ENABLE ROW LEVEL SECURITY;`));
  assert.ok(code.includes(`REVOKE ALL ON TABLE gov_repo.${table} FROM PUBLIC,anon,authenticated,service_role;`));
 }
 for(const [,index,schema] of code.matchAll(/CREATE INDEX (\w+) ON (\w+)\./g))assert.ok(code.includes(`COMMENT ON INDEX ${schema}.${index} IS `),schema+'.'+index);
 for(const [,signature] of code.matchAll(/CREATE FUNCTION (gov_repo\.\w+\([^)]*\))/g)){
  assert.ok(code.includes(`COMMENT ON FUNCTION ${signature} IS `),signature);
  assert.ok(code.includes(`REVOKE ALL ON FUNCTION ${signature} FROM PUBLIC,anon,authenticated,service_role;`),signature);
 }
 for(const [,trigger,table] of code.matchAll(/CREATE (?:CONSTRAINT )?TRIGGER (\w+) [^;]*? ON gov_repo\.(\w+) [^;]*?EXECUTE FUNCTION/g))assert.ok(code.includes(`COMMENT ON TRIGGER ${trigger} ON gov_repo.${table} IS `),table+'.'+trigger);
});
test('RM-1a: exact deferred source coverage; option B has no stored admission or reader replacement',()=>{
 const triggers=[...code.matchAll(/CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo\.(\w+) DEFERRABLE INITIALLY DEFERRED FOR EACH ROW/g)];
 assert.equal(triggers.length,24);assert.equal(new Set(triggers.map(m=>m[1])).size,24);
 assert.doesNotMatch(code,/CREATE (?:OR REPLACE )?FUNCTION gov_repo\.hub_read_/);
 assert.doesNotMatch(code,/hub_rm_node_admission|CREATE POLICY|\bGRANT\b/);
 for(const [,signature,body] of code.matchAll(/CREATE FUNCTION (gov_repo\.\w+\([^)]*\)) RETURNS [\s\S]*?AS \$fn\$([\s\S]*?)\$fn\$;/g)){
  const start=code.indexOf('CREATE FUNCTION '+signature),end=code.indexOf('AS $fn$',start);
  assert.match(code.slice(start,end),/SECURITY DEFINER SET search_path=pg_catalog,pg_temp/);
 }
 const loader=code.match(/CREATE FUNCTION gov_repo\.hub_rm_backfill_v1\(\)[\s\S]*?AS \$fn\$([\s\S]*?)\$fn\$;/)![1];
 assert.match(loader,/WITH RECURSIVE members/);assert.match(loader,/'BACKFILL'/);
 assert.doesNotMatch(loader,/\bEXISTS\s*\(|\bLATERAL\b|hub_rm_append_source_v1/);
 assert.match(code,/hub_rm_next_v1\(p_org uuid,p_count bigint\)/);
 assert.match(code,/NEW.last_seq<=OLD.last_seq/);
});
test('DEC-ALLOCATOR: direct row append, ordered private head scope and no projection batch machinery',()=>{
 assert.doesNotMatch(code,/hub_rm_(?:events|stage_|work_|flush_batch|queue_source|prepare_batch)/);
 assert.match(code,/FROM pg_temp\.hub_rm_lock_scope WHERE NOT locked ORDER BY organisation_id/);
 assert.match(code,/hub_rm_append_source_v1\(TG_RELID,to_jsonb\(NEW\),'LIVE',TG_OP\)/);
 assert.match(code,/p_operation='UPDATE' AND v_prev\.state_digest=/);
 assert.match(code,/v_base:='RELATIONSHIP:'\|\|\(p_row->>'relationship_id'\)/);
 assert.match(code,/SELECT gov_repo\.hub_rm_validate_legacy_v1\(\);\nSELECT gov_repo\.hub_rm_backfill_v1\(\)/);
});
