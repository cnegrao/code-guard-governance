import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {REGISTERED_TA003_RM1B_DEPENDENCY} from './helpers/m17-canonical-migration-chain';
const sql=readFileSync(new URL('../../../supabase/migrations/'+REGISTERED_TA003_RM1B_DEPENDENCY.name,import.meta.url),'utf8').replaceAll('\r\n','\n');
const code=sql.replace(/--[^\n]*/g,'');

test('RM-1b-dep: exact successor receipt, private-only migration, closed kind inventory and comments',()=>{
 assert.equal(createHash('sha256').update(sql).digest('hex'),REGISTERED_TA003_RM1B_DEPENDENCY.sha256_lf);
 const tables=[...code.matchAll(/CREATE TABLE gov_repo\.(\w+) \(([\s\S]*?)\);/g)];assert.equal(tables.length,1);
 for(const [,table,body]of tables){
  assert.equal(table,'hub_rm_dependency');
  assert.ok(code.includes(`COMMENT ON TABLE gov_repo.${table} IS `));
  for(const piece of body.split(',')){const column=piece.trim().match(/^(\w+)\s+(?:uuid|text|bigint|timestamptz)\b/)?.[1];if(column)assert.ok(code.includes(`COMMENT ON COLUMN gov_repo.${table}.${column} IS `),column);}
  for(const [,name,kind]of body.matchAll(/CONSTRAINT (\w+) (PRIMARY KEY|UNIQUE|FOREIGN KEY|CHECK)/g)){
   assert.ok(code.includes(`COMMENT ON CONSTRAINT ${name} ON gov_repo.${table} IS `),name);
   if(kind==='PRIMARY KEY'||kind==='UNIQUE')assert.ok(code.includes(`COMMENT ON INDEX gov_repo.${name} IS `),name);
  }
 }
 for(const [,name]of code.matchAll(/CREATE INDEX (\w+)/g))assert.ok(code.includes(`COMMENT ON INDEX gov_repo.${name} IS `));
 for(const [,name]of code.matchAll(/CREATE (?:OR REPLACE )?FUNCTION gov_repo\.(\w+)\(/g))assert.ok(code.includes(`COMMENT ON FUNCTION gov_repo.${name}(`),name);
 for(const [,name]of code.matchAll(/CREATE TRIGGER (\w+)/g))assert.ok(code.includes(`COMMENT ON TRIGGER ${name} ON gov_repo.hub_rm_dependency IS `));
 assert.match(code,/ENABLE ROW LEVEL SECURITY/);assert.doesNotMatch(code,/CREATE POLICY|GRANT\s+(?:EXECUTE|SELECT|ALL)|CREATE (?:OR REPLACE )?FUNCTION gov_repo\.hub_read_/);
 for(const [,name]of code.matchAll(/ALTER TABLE gov_repo\.(\w+)/g))assert.equal(name,'hub_rm_dependency','no source schema change');
 const kinds=code.match(/hub_rm_dependency_kind_check CHECK\(dependency_kind IN \(([^]*?)\)\)/)![1]!.match(/'([^']+)'/g)!;
 assert.equal(kinds.length,22);assert.equal(new Set(kinds).size,22);
 assert.match(code,/REFERENCES gov_repo.hub_rm_node\(organisation_id,node_key\) DEFERRABLE INITIALLY DEFERRED/);
});
test('RM-1b-dep: backfill is by sets, I2 precedes allocation, no admission rewrite or per-row loader',()=>{
 const loader=code.slice(code.indexOf('CREATE FUNCTION gov_repo.hub_rm_dependency_backfill_v1('));
 assert.ok(loader.indexOf('HUB_RM_DEPENDENCY_LEGACY_REFERENCE')<loader.indexOf('hub_rm_next_v1'));
 assert.doesNotMatch(loader,/hub_rm_source_dependencies_v1|hub_rm_append_source_v1|hub_rm_ensure_v1/);
 assert.match(loader,/row_number\(\) OVER/);assert.match(loader,/'BACKFILL'/);
 assert.match(code,/hub_rm_dependency_project_v1\(p_table,p_row,v_key,v_prev.node_key,p_basis\)/);
 const link=code.slice(code.indexOf('CREATE OR REPLACE FUNCTION gov_repo.hub_rm_link_v1('),code.indexOf('CREATE OR REPLACE FUNCTION gov_repo.hub_rm_append_source_v1('));
 assert.doesNotMatch(link,/FROM gov_repo\.hub_rm_dependency/,'admission append receives no dependency query result');
 assert.match(link,/PERFORM gov_repo.hub_rm_dependency_link_v1/);
});
