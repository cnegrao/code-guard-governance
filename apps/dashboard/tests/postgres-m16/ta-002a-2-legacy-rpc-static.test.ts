import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  assertCanonicalMigrationSuffix, readApprovedMigrationBaseline, validateCanonicalChainWithTa003S3aSuccessor,
  type FrozenDependencyManifest, type MigrationEntry,
} from '../helpers/m17-canonical-migration-chain';

// Reuse the existing closed, hash-pinned M16/M17 admission contract rather than a SQL-text parser.
// Every unapproved migration is rejected, including dynamic SQL, broad grants and backdated additions.
// A future legitimate successor needs the same explicit owner admission as the existing repository gate.
const directory = new URL('../../../../supabase/migrations/', import.meta.url);
const entries = (): MigrationEntry[] => readdirSync(directory).sort().map(name => ({
  name, kind: 'file', contents: readFileSync(new URL(name, directory), 'utf8'),
}));
const frozen = JSON.parse(readFileSync(new URL('../fixtures/sr2-dependency-manifest-v4.json', import.meta.url), 'utf8')) as FrozenDependencyManifest;
const approved = readApprovedMigrationBaseline();
const check = (actual: MigrationEntry[]) => validateCanonicalChainWithTa003S3aSuccessor(actual, frozen, approved, approved[0]!.name);

test('TA-002a-2 static: canonical migrations preserve the approved M16 RPC closure', () => {
  assertCanonicalMigrationSuffix(approved[0]!.name);
});

const signature = 'gov_repo.agent_semantic_search(public.vector,uuid,character varying,integer,numeric)';
const hostile: Record<string, string> = {
  coding: "create function gov_repo.coding_memory_search(uuid) returns integer language sql as 'select 1';",
  quotedCoding: `create or replace function "gov_repo"."coding_memory_search"(text) returns integer language sql as 'select 1';`,
  dynamicCoding: `do $$ begin execute 'create function gov_repo.' || 'coding_memory_search(uuid) returns int language sql as ''select 1'''; end $$;`,
  schemaGrant: 'grant execute on all functions in schema gov_repo to public;',
  routineGrant: 'grant all privileges on all routines in schema gov_repo to anon, authenticated;',
  inheritedGrant: 'grant service_role to authenticated;',
  defaults: 'alter default privileges for role postgres grant execute on functions to public;',
};
for (const role of ['PUBLIC', 'anon', 'authenticated']) hostile[`agent_${role}`] = `grant execute on function ${signature} to ${role};`;
for (const [name, contents] of Object.entries(hostile)) {
  test(`TA-002a-2 static: rejects new migration restoring legacy execution (${name})`, () => {
    check(entries());
    assert.throws(() => check([...entries(), { name: '20990101000000_legacy_rpc_reintroduction.sql', kind: 'file', contents }]),
      /successor inventory/);
    assert.throws(() => check([...entries(), { name: '20260930155959_backdated_legacy_rpc.sql', kind: 'file' as const, contents }]
      .sort((a, b) => a.name < b.name ? -1 : 1)), /inventory and order/);
  });
}
