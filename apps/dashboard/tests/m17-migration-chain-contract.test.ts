import assert from 'node:assert/strict';
import {REGISTERED_TA003_RM1B_DEPENDENCY,validateCanonicalChainWithTa003Rm1bDependencySuccessor} from './helpers/m17-canonical-migration-chain';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  APPROVED_OPERATOR_INVITATION, APPROVED_E1_TECHNICAL_PROFILE, APPROVED_SEC01_TRANSACTIONAL_WORKSPACE,
  REGISTERED_TA003_S3A_INVENTORY, validateCanonicalChainWithTa003S3aSuccessor, validateFrozenCanonicalChainWithSec01Successor,
  REGISTERED_TA003_S3B_IDENTITY, validateCanonicalChainWithTa003S3bSuccessor,
  REGISTERED_TA003_S3C_SUPPORT, validateCanonicalChainWithTa003S3cSuccessor,
  REGISTERED_TA003_S3C_B1, validateCanonicalChainWithTa003S3cB1Successor,
  REGISTERED_TA003_S3D_FIELDS, validateCanonicalChainWithTa003S3dSuccessor,
  REGISTERED_TA003_S3E_M16, validateCanonicalChainWithTa003S3eSuccessor,
  REGISTERED_TA003_RM0_CAPACITY, validateCanonicalChainWithTa003Rm0Successor,
  REGISTERED_TA003_RM1A_GRAPH, validateCanonicalChainWithTa003Rm1aSuccessor,
  assertCanonicalMigrationSuffix, readApprovedMigrationBaseline,
  validateCanonicalChainWithE1Successors, validateCanonicalChainWithSec01Successor,
  validateCanonicalChainWithOperatorInvitation, validateCanonicalMigrationChain,
  type FrozenDependencyManifest, type MigrationEntry,
} from './helpers/m17-canonical-migration-chain';

// All attacks are in memory. No test edits a repository migration or fixture.
const approved = [
  { name: '20261012200000_m17_s0_authority_policy_l15_extension_v1.sql', contents: '-- original\nSELECT 1;\n' },
  { name: '20261013120000_m17_s2_scenario_methodology_registries_v1.sql', contents: '-- additive successor\nSELECT 2;\n' },
];
const digest = (contents: string) => createHash('sha256').update(contents.replace(/\r\n/g, '\n')).digest('hex');
const fixture = (): FrozenDependencyManifest => ({
  document: { horizon: { through: approved[1]!.name } },
  migrations: approved.map(({ name, contents }) => ({ name, sha256_lf: digest(contents) })),
});
const entries = (): MigrationEntry[] => approved.map(migration => ({ ...migration, kind: 'file' }));
const check = (actual = entries(), frozen = fixture(), anchor = approved[0]!.name) =>
  validateCanonicalMigrationChain(actual, frozen, approved, anchor);
const rejects = (run: () => void, message: RegExp) => assert.throws(run, error =>
  error instanceof assert.AssertionError && message.test(error.message));

test('migration chain: approved additive chain and every suffix pass, including CRLF worktrees', () => {
  for (const migration of approved) check(entries(), fixture(), migration.name);
  check(entries().map(entry => ({ ...entry, contents: entry.contents!.replace(/\n/g, '\r\n') })));
});

test('migration chain: unauthorized append fails the exact inventory control', () => {
  rejects(() => check([...entries(), { name: '99991231235959_unapproved.sql', kind: 'file', contents: 'SELECT 3;' }]), /inventory and order/);
});

test('migration chain: removal fails the exact inventory control', () => {
  rejects(() => check(entries().slice(1)), /inventory and order/);
});

test('migration chain: modified content fails historical immutability', () => {
  const altered = entries();
  altered[0]!.contents += '\n-- unauthorized rewrite';
  rejects(() => check(altered), /unauthorized historical migration mutation/);
});

test('migration chain: reorder fails the exact order control', () => {
  rejects(() => check(entries().reverse()), /inventory and order/);
});

test('migration chain: invalid suffix anchor fails for anchor absence', () => {
  rejects(() => check(entries(), fixture(), '20261012200001_missing.sql'), /anchor must exist/);
});

test('migration chain: fixture digest, inventory, order and horizon mismatches fail independently', () => {
  const wrongHash = fixture();
  wrongHash.migrations[0]!.sha256_lf = '0'.repeat(64);
  rejects(() => check(entries(), wrongHash), /fixture mismatch/);
  const missing = fixture();
  missing.migrations.pop();
  rejects(() => check(entries(), missing), /fixture mismatch/);
  const reordered = fixture();
  reordered.migrations.reverse();
  rejects(() => check(entries(), reordered), /fixture mismatch/);
  const horizon = fixture();
  horizon.document.horizon.through = approved[0]!.name;
  rejects(() => check(entries(), horizon), /fixture horizon/);
});

test('migration chain: coordinated historical rewrite and fixture regeneration cannot self-authorize', () => {
  const altered = entries();
  altered[0]!.contents += '\nGRANT ALL ON SCHEMA gov_repo TO PUBLIC;';
  const regenerated = fixture();
  regenerated.migrations[0]!.sha256_lf = digest(altered[0]!.contents!);
  rejects(() => check(altered, regenerated), /unauthorized historical migration mutation/);
});

test('migration chain: coordinated append and fixture extension cannot authorize a successor', () => {
  const extra = { name: '99991231235959_unapproved.sql', kind: 'file' as const, contents: 'SELECT 3;' };
  const extended = fixture();
  extended.migrations.push({ name: extra.name, sha256_lf: digest(extra.contents) });
  extended.document.horizon.through = extra.name;
  rejects(() => check([...entries(), extra], extended), /inventory and order/);
});

for (const name of ['.hidden.sql', '20261012200000.sql', '20261012200000_.sql', '20261012200000_UPPER.sql',
  '20261012200000_hidden.sql.bak', '2026101220000_short.sql', '20261012200000_bad-name.sql', 'README.md']) {
  test(`migration directory: rejects unexpected filename ${name}`, () => {
    rejects(() => check([...entries(), { name, kind: 'file', contents: '-- hidden or unexpected' }]), /invalid canonical migration filename/);
  });
}

for (const kind of ['directory', 'symlink', 'other'] as const) {
  test(`migration directory: rejects ${kind}, even with an approved SQL name`, () => {
    const actual = entries();
    actual[0]!.kind = kind;
    rejects(() => check(actual), /must be a regular file/);
  });
}

test('migration chain: immutable checkpoint objects are available and the real canonical chain passes', () => {
  const baseline = readApprovedMigrationBaseline();
  assert.equal(baseline.length, 109, 'approved M3 checkpoint inventory');
  assertCanonicalMigrationSuffix(baseline[0]!.name);
});

const invitationEntry = (): MigrationEntry => ({
  name: APPROVED_OPERATOR_INVITATION.name, kind: 'file',
  contents: readFileSync(new URL('../../../supabase/migrations/' + APPROVED_OPERATOR_INVITATION.name, import.meta.url), 'utf8'),
});

test('operational successor: exact approved invitation preserves the frozen checkpoint', () => {
  validateCanonicalChainWithOperatorInvitation([...entries(), invitationEntry()], fixture(), approved, approved[0]!.name);
});

test('operational successor: changed bytes, renamed entry and extra append remain rejected', () => {
  const valid = invitationEntry();
  rejects(() => validateCanonicalChainWithOperatorInvitation([...entries(), { ...valid, contents: valid.contents + '\nSELECT 1;' }], fixture(), approved, approved[0]!.name), /immutable receipt/);
  rejects(() => validateCanonicalChainWithOperatorInvitation([...entries(), { ...valid, name: '99991231235959_unapproved.sql' }], fixture(), approved, approved[0]!.name), /successor inventory/);
  rejects(() => validateCanonicalChainWithOperatorInvitation([...entries(), valid, valid], fixture(), approved, approved[0]!.name), /successor inventory/);
});

test('operational successor: missing invitation, non-file entry and historical mutation remain rejected', () => {
  rejects(() => validateCanonicalChainWithOperatorInvitation(entries(), fixture(), approved, approved[0]!.name), /successor inventory/);
  rejects(() => validateCanonicalChainWithOperatorInvitation([...entries(), { ...invitationEntry(), kind: 'symlink' }], fixture(), approved, approved[0]!.name), /regular file/);
  const historical = entries(); historical[0]!.contents += '\nSELECT 1;';
  rejects(() => validateCanonicalChainWithOperatorInvitation([...historical, invitationEntry()], fixture(), approved, approved[0]!.name), /historical migration mutation/);
});

const technicalEntry = (): MigrationEntry => ({ name: APPROVED_E1_TECHNICAL_PROFILE.name, kind: 'file',
  contents: readFileSync(new URL('../../../supabase/migrations/' + APPROVED_E1_TECHNICAL_PROFILE.name, import.meta.url), 'utf8') });
const e1Entries = () => [...entries(), invitationEntry(), technicalEntry()];
test('E1 successors: exact invitation and applied technical profile preserve the frozen checkpoint',()=>{
  validateCanonicalChainWithE1Successors(e1Entries(),fixture(),approved,approved[0]!.name);
});
test('E1 successors: missing, reordered, duplicate and unapproved entries are rejected',()=>{
  for(const actual of [[...entries(),invitationEntry()],[...entries(),technicalEntry(),invitationEntry()],
    [...e1Entries(),technicalEntry()],[...e1Entries(),{...technicalEntry(),name:'99991231235959_unapproved.sql'}]])
    rejects(()=>validateCanonicalChainWithE1Successors(actual,fixture(),approved,approved[0]!.name),/successor inventory/);
});
test('E1 successors: changed SQL and historical mutation cannot be self-authorized',()=>{
  const changed=e1Entries();changed.at(-1)!.contents+='\nSELECT 1;';
  rejects(()=>validateCanonicalChainWithE1Successors(changed,fixture(),approved,approved[0]!.name),/immutable receipt/);
  const historical=e1Entries();historical[0]!.contents+='\nSELECT 1;';
  rejects(()=>validateCanonicalChainWithE1Successors(historical,fixture(),approved,approved[0]!.name),/historical migration mutation/);
});
test('E1 successors: the technical SQL must be a regular file',()=>{
  for(const kind of ['directory','symlink','other'] as const){const actual=e1Entries();actual.at(-1)!.kind=kind;
    rejects(()=>validateCanonicalChainWithE1Successors(actual,fixture(),approved,approved[0]!.name),/regular file/);}
});
test('E1 successors: canonical SQL is byte-exact with the audited artifact and hosted application receipt',()=>{
  const name=APPROVED_E1_TECHNICAL_PROFILE.name;
  const canonical=readFileSync(new URL('../../../supabase/migrations/'+name,import.meta.url));
  const artifact=readFileSync(new URL('../../../ops/agent-version-profile-v1/'+name,import.meta.url));
  assert.deepEqual(canonical,artifact);
  assert.equal(createHash('sha256').update(canonical).digest('hex'),APPROVED_E1_TECHNICAL_PROFILE.sha256_lf);
  const receipt=JSON.parse(readFileSync(new URL('../../../docs/codex/evidence/2026-11-09-technical-profile-applied.json',import.meta.url),'utf8'));
  assert.equal(receipt.migration.version,name.slice(0,14));assert.equal(receipt.migration.sqlSha256,APPROVED_E1_TECHNICAL_PROFILE.sha256_lf);
  assert.equal(receipt.migration.historyAfter,101);assert.equal(receipt.migration.exactHistorySqlVerified,true);
});

const sec01Entry = (): MigrationEntry => ({
  name: APPROVED_SEC01_TRANSACTIONAL_WORKSPACE.name, kind: 'file',
  contents: readFileSync(new URL('../../../supabase/migrations/' + APPROVED_SEC01_TRANSACTIONAL_WORKSPACE.name, import.meta.url), 'utf8'),
});
const sec01Entries = () => [...e1Entries(), sec01Entry()];
const checkSec01 = (actual = sec01Entries(), frozen = fixture()) =>
  validateCanonicalChainWithSec01Successor(actual, frozen, approved, approved[0]!.name);

test('SEC-01 successor: exact SQL follows both E1 receipts without extending the frozen fixture', () => {
  const actual = sec01Entries();
  assert.deepEqual(actual.map(entry => entry.name), actual.map(entry => entry.name).sort());
  checkSec01(actual);
  checkSec01(actual.map(entry => ({ ...entry, contents: entry.contents!.replace(/\n/g, '\r\n') })));
});

test('SEC-01 successor: receipt matches the implemented SQL hash', () => {
  assert.equal(digest(sec01Entry().contents!), APPROVED_SEC01_TRANSACTIONAL_WORKSPACE.sha256_lf);
});

test('SEC-01 successor: changed SQL and either changed E1 receipt remain rejected', () => {
  for (let index = approved.length; index < sec01Entries().length; index++) {
    const actual = sec01Entries();
    actual[index]!.contents += '\nSELECT 1;';
    rejects(() => checkSec01(actual), /immutable receipt/);
  }
});

test('SEC-01 successor: omission or duplication of any successor remains rejected', () => {
  for (let index = approved.length; index < sec01Entries().length; index++) {
    const missing = sec01Entries(); missing.splice(index, 1);
    rejects(() => checkSec01(missing), /successor inventory/);
    const duplicate = sec01Entries(); duplicate.splice(index, 0, duplicate[index]!);
    rejects(() => checkSec01(duplicate), /successor inventory/);
  }
});

test('SEC-01 successor: every reordered successor permutation remains rejected', () => {
  const [invitation, technical, workspace] = sec01Entries().slice(approved.length);
  for (const reordered of [
    [invitation!, workspace!, technical!], [technical!, invitation!, workspace!],
    [technical!, workspace!, invitation!], [workspace!, invitation!, technical!],
    [workspace!, technical!, invitation!],
  ]) rejects(() => checkSec01([...entries(), ...reordered]), /successor inventory/);
});

test('SEC-01 successor: renamed SQL and unknown later successors remain rejected', () => {
  const unknown: MigrationEntry = { ...sec01Entry(), name: '99991231235959_unapproved.sql' };
  rejects(() => checkSec01([...e1Entries(), unknown]), /successor inventory/);
  rejects(() => checkSec01([...sec01Entries(), unknown]), /successor inventory/);
});

test('SEC-01 successor: non-file entries and missing contents remain rejected', () => {
  for (const kind of ['directory', 'symlink', 'other'] as const)
    rejects(() => checkSec01([...e1Entries(), { ...sec01Entry(), kind }]), /regular file/);
  rejects(() => checkSec01([...e1Entries(), { ...sec01Entry(), contents: undefined }]), /content required/);
});

test('SEC-01 successor: historical rewrite and frozen-manifest changes cannot self-authorize', () => {
  const actual = sec01Entries(); actual[0]!.contents += '\nSELECT 1;';
  rejects(() => checkSec01(actual), /historical migration mutation/);
  const regenerated = fixture(); regenerated.migrations[0]!.sha256_lf = digest(actual[0]!.contents!);
  rejects(() => checkSec01(actual, regenerated), /historical migration mutation/);
  const extended = fixture();
  extended.migrations.push({ name: sec01Entry().name, sha256_lf: APPROVED_SEC01_TRANSACTIONAL_WORKSPACE.sha256_lf });
  extended.document.horizon.through = sec01Entry().name;
  rejects(() => checkSec01(sec01Entries(), extended), /fixture mismatch/);
});

const inventoryEntry = (): MigrationEntry => ({
  name: REGISTERED_TA003_S3A_INVENTORY.name, kind: 'file',
  contents: readFileSync(new URL('../../../supabase/migrations/' + REGISTERED_TA003_S3A_INVENTORY.name, import.meta.url), 'utf8'),
});
const s3aEntries = () => [...sec01Entries(), inventoryEntry()];
const checkS3a = (actual = s3aEntries(), frozen = fixture()) =>
  validateCanonicalChainWithTa003S3aSuccessor(actual, frozen, approved, approved[0]!.name);

test('S3A successor: exact candidate receipt follows SEC-01; frozen checkpoint and old validators unchanged', () => {
  assert.equal(digest(inventoryEntry().contents!), REGISTERED_TA003_S3A_INVENTORY.sha256_lf);
  checkS3a();
  checkS3a(s3aEntries().map(entry => ({ ...entry, contents: entry.contents!.replace(/\r?\n/g, '\r\n') })));
  // The pure historical validator still rejects this new append. Existing
  // callers use the compatible entry point; neither gate permits arbitrary SQL.
  rejects(() => validateFrozenCanonicalChainWithSec01Successor(s3aEntries(), fixture(), approved, approved[0]!.name), /SEC-01 successor inventory/);
});

test('S3A successor: changed SQL in every earlier receipt or new candidate is rejected', () => {
  for (let i = approved.length; i < s3aEntries().length; i++) {
    const actual = s3aEntries(); actual[i]!.contents += '\nSELECT 1;';
    rejects(() => checkS3a(actual), /immutable receipt/);
  }
});

test('S3A successor: omission, duplicate, rename and every swapped successor remain rejected', () => {
  const valid = s3aEntries();
  for (let i = approved.length; i < valid.length; i++) {
    const missing = s3aEntries(); missing.splice(i, 1);
    rejects(() => checkS3a(missing), /successor inventory/);
    const duplicate = s3aEntries(); duplicate.splice(i, 0, duplicate[i]!);
    rejects(() => checkS3a(duplicate), /successor inventory/);
    const renamed = s3aEntries(); renamed[i]!.name = '99991231235959_unapproved.sql';
    rejects(() => checkS3a(renamed), /successor inventory/);
    for (let j = i + 1; j < valid.length; j++) {
      const swapped = s3aEntries(); [swapped[i], swapped[j]] = [swapped[j]!, swapped[i]!];
      rejects(() => checkS3a(swapped), /successor inventory/);
    }
  }
});

test('S3A successor: unknown append, non-file and missing content are rejected', () => {
  rejects(() => checkS3a([...s3aEntries(), { ...inventoryEntry(), name: '99991231235959_unapproved.sql' }]), /successor inventory/);
  for (const kind of ['directory', 'symlink', 'other'] as const)
    rejects(() => checkS3a([...sec01Entries(), { ...inventoryEntry(), kind }]), /regular file/);
  rejects(() => checkS3a([...sec01Entries(), { ...inventoryEntry(), contents: undefined }]), /content required/);
});

test('S3A successor: historical rewrite or regenerated/extended frozen manifest cannot self-authorize', () => {
  const actual = s3aEntries(); actual[0]!.contents += '\nSELECT 1;';
  const regenerated = fixture(); regenerated.migrations[0]!.sha256_lf = digest(actual[0]!.contents!);
  rejects(() => checkS3a(actual), /historical migration mutation/);
  rejects(() => checkS3a(actual, regenerated), /historical migration mutation/);
  const extended = fixture();
  extended.migrations.push({ name: inventoryEntry().name, sha256_lf: REGISTERED_TA003_S3A_INVENTORY.sha256_lf });
  extended.document.horizon.through = inventoryEntry().name;
  rejects(() => checkS3a(s3aEntries(), extended), /fixture mismatch/);
});

test('S3A compatibility entry: unchanged M16 callers accept only exact named/hash-pinned chains', () => {
  const compatible = (actual: MigrationEntry[]) => validateCanonicalChainWithSec01Successor(actual, fixture(), approved, approved[0]!.name);
  compatible(sec01Entries());
  compatible(s3aEntries());
  const changed = s3aEntries(); changed.at(-1)!.contents += '\nGRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA gov_repo TO PUBLIC;';
  rejects(() => compatible(changed), /immutable receipt/);
  rejects(() => compatible([...s3aEntries(), { name: '20990101000000_legacy_rpc_reintroduction.sql', kind: 'file', contents: 'GRANT service_role TO authenticated;' }]), /successor inventory/);
  const missingEarlier = s3aEntries(); missingEarlier.splice(approved.length, 1);
  rejects(() => compatible(missingEarlier), /successor inventory/);
  const tamperedEarlier = s3aEntries(); tamperedEarlier[approved.length]!.contents += '\nSELECT 1;';
  rejects(() => compatible(tamperedEarlier), /immutable receipt/);
});

const identityEntry = (): MigrationEntry => ({ name: REGISTERED_TA003_S3B_IDENTITY.name, kind: 'file',
  contents: readFileSync(new URL('../../../supabase/migrations/' + REGISTERED_TA003_S3B_IDENTITY.name, import.meta.url), 'utf8') });
const s3bEntries = () => [...s3aEntries(), identityEntry()];
const checkS3b = (actual = s3bEntries(), frozen = fixture()) =>
  validateCanonicalChainWithTa003S3bSuccessor(actual, frozen, approved, approved[0]!.name);

const supportEntry = (): MigrationEntry => ({ name: REGISTERED_TA003_S3C_SUPPORT.name, kind: 'file',
  contents: readFileSync(new URL('../../../supabase/migrations/' + REGISTERED_TA003_S3C_SUPPORT.name, import.meta.url), 'utf8') });
const s3cEntries = () => [...s3bEntries(), supportEntry()];
const checkS3c = (actual = s3cEntries(), frozen = fixture()) =>
  validateCanonicalChainWithTa003S3cSuccessor(actual, frozen, approved, approved[0]!.name);

const b1Entry = (): MigrationEntry => ({name:REGISTERED_TA003_S3C_B1.name,kind:'file',
  contents:readFileSync(new URL('../../../supabase/migrations/'+REGISTERED_TA003_S3C_B1.name,import.meta.url),'utf8')});
const b1Entries = () => [...s3cEntries(),b1Entry()];
const fieldsEntry = (): MigrationEntry => ({name:REGISTERED_TA003_S3D_FIELDS.name,kind:'file',
  contents:readFileSync(new URL('../../../supabase/migrations/'+REGISTERED_TA003_S3D_FIELDS.name,import.meta.url),'utf8')});
const fieldsEntries = () => [...b1Entries(),fieldsEntry()];
const checkS3d = (actual=fieldsEntries(),frozen=fixture()) => validateCanonicalChainWithTa003S3dSuccessor(actual,frozen,approved,approved[0]!.name);
test('S3D successor: only exact name/hash after frozen B1; CRLF and compatibility entry preserve every historical validator',()=>{
  assert.equal(digest(fieldsEntry().contents!),REGISTERED_TA003_S3D_FIELDS.sha256_lf);checkS3d();
  checkS3d(fieldsEntries().map(e=>({...e,contents:e.contents!.replace(/\r?\n/g,'\r\n')})));
  validateCanonicalChainWithSec01Successor(fieldsEntries(),fixture(),approved,approved[0]!.name);
  rejects(()=>validateCanonicalChainWithTa003S3cB1Successor(fieldsEntries(),fixture(),approved,approved[0]!.name),/inventory/);
});
test('S3D successor: edits, omission, duplication, reorder, rename, nonfile and unknown append fail closed',()=>{
  for(let i=0;i<fieldsEntries().length;i++){
    const edited=fieldsEntries();edited[i]!.contents+='\nGRANT service_role TO authenticated;';rejects(()=>checkS3d(edited),/historical migration mutation|immutable receipt/);
    const missing=fieldsEntries();missing.splice(i,1);rejects(()=>checkS3d(missing),/inventory/);
    const duplicate=fieldsEntries();duplicate.splice(i,0,duplicate[i]!);rejects(()=>checkS3d(duplicate),/inventory/);
    const renamed=fieldsEntries();renamed[i]!.name='20990101000000_unapproved.sql';rejects(()=>checkS3d(renamed),/inventory/);
    if(i<fieldsEntries().length-1){const swapped=fieldsEntries();[swapped[i],swapped[i+1]]=[swapped[i+1]!,swapped[i]!];rejects(()=>checkS3d(swapped),/inventory/);}
  }
  for(const kind of ['directory','symlink','other'] as const)rejects(()=>checkS3d([...b1Entries(),{...fieldsEntry(),kind}]),/regular file/);
  rejects(()=>checkS3d([...b1Entries(),{...fieldsEntry(),contents:undefined}]),/content required/);
  rejects(()=>checkS3d([...fieldsEntries(),{...fieldsEntry(),name:'20990101000000_unapproved.sql'}]),/inventory/);
});
test('S3D successor: regenerating a historical fixture or extending its horizon never authorizes a mutation',()=>{
  const changed=fieldsEntries();changed[0]!.contents+='\nSELECT 1;';const regenerated=fixture();regenerated.migrations[0]!.sha256_lf=digest(changed[0]!.contents!);
  rejects(()=>checkS3d(changed,regenerated),/historical migration mutation/);
  const extended=fixture();extended.migrations.push({name:fieldsEntry().name,sha256_lf:digest(fieldsEntry().contents!)});extended.document.horizon.through=fieldsEntry().name;
  rejects(()=>checkS3d(fieldsEntries(),extended),/fixture mismatch/);
});
const checkB1 = (actual=b1Entries(),frozen=fixture()) => validateCanonicalChainWithTa003S3cB1Successor(actual,frozen,approved,approved[0]!.name);

test('S3C B1 successor: exact additive correction after byte-frozen published S3C, including compatibility entry',()=>{
  assert.equal(digest(b1Entry().contents!),REGISTERED_TA003_S3C_B1.sha256_lf);checkB1();
  validateCanonicalChainWithSec01Successor(b1Entries(),fixture(),approved,approved[0]!.name);
  rejects(()=>checkS3c(b1Entries()),/inventory/);
});
test('S3C B1 successor: published prefix mutation, omission, duplication, reorder, unknown append and correction edit fail closed',()=>{
  for(let i=0;i<b1Entries().length;i++){
    const edited=b1Entries();edited[i]!.contents+='\nSELECT 1;';rejects(()=>checkB1(edited),/historical migration mutation|immutable receipt/);
    const missing=b1Entries();missing.splice(i,1);rejects(()=>checkB1(missing),/inventory/);
    const duplicate=b1Entries();duplicate.splice(i,0,duplicate[i]!);rejects(()=>checkB1(duplicate),/inventory/);
    if(i<b1Entries().length-1){const swapped=b1Entries();[swapped[i],swapped[i+1]]=[swapped[i+1]!,swapped[i]!];rejects(()=>checkB1(swapped),/inventory/);}
  }
  rejects(()=>checkB1([...b1Entries(),{...b1Entry(),name:'20990101000000_unapproved.sql'}]),/inventory/);
});
test('S3C B1 successor: nonfile, absent bytes and regenerated historical fixture never self-authorize',()=>{
  for(const kind of ['directory','symlink','other'] as const)rejects(()=>checkB1([...s3cEntries(),{...b1Entry(),kind}]),/regular file/);
  rejects(()=>checkB1([...s3cEntries(),{...b1Entry(),contents:undefined}]),/content required/);
  const changed=b1Entries();changed[0]!.contents+='\nSELECT 1;';const regenerated=fixture();regenerated.migrations[0]!.sha256_lf=digest(changed[0]!.contents!);
  rejects(()=>checkB1(changed,regenerated),/historical migration mutation/);
});

test('S3C successor: exact name/hash, historical prefix and unchanged compatibility entry', () => {
  assert.equal(digest(supportEntry().contents!),REGISTERED_TA003_S3C_SUPPORT.sha256_lf);
  checkS3c();checkS3c(s3cEntries().map(e=>({...e,contents:e.contents!.replace(/\r?\n/g,'\r\n')})));
  validateCanonicalChainWithSec01Successor(s3cEntries(),fixture(),approved,approved[0]!.name);
  rejects(()=>checkS3b(s3cEntries()),/inventory/);
});

test('S3C successor: every historical mutation, omission, duplicate, reorder, rename and unknown append rejected', () => {
  for(let i=0;i<s3cEntries().length;i++) {
    const changed=s3cEntries();changed[i]!.contents+='\nGRANT service_role TO authenticated;';
    rejects(()=>checkS3c(changed),/historical migration mutation|immutable receipt/);
    const missing=s3cEntries();missing.splice(i,1);rejects(()=>checkS3c(missing),/inventory/);
    const duplicate=s3cEntries();duplicate.splice(i,0,duplicate[i]!);rejects(()=>checkS3c(duplicate),/inventory/);
    const renamed=s3cEntries();renamed[i]!.name='20990101000000_unknown.sql';rejects(()=>checkS3c(renamed),/inventory/);
    if(i<s3cEntries().length-1){const swapped=s3cEntries();[swapped[i],swapped[i+1]]=[swapped[i+1]!,swapped[i]!];rejects(()=>checkS3c(swapped),/inventory/);}
  }
  rejects(()=>checkS3c([...s3cEntries(),{...supportEntry(),name:'20990101000000_unknown.sql'}]),/inventory/);
});

test('S3C successor: nonfile, absent bytes, historical fixture regeneration and horizon extension fail closed', () => {
  for(const kind of ['directory','symlink','other'] as const)rejects(()=>checkS3c([...s3bEntries(),{...supportEntry(),kind}]),/regular file/);
  rejects(()=>checkS3c([...s3bEntries(),{...supportEntry(),contents:undefined}]),/content required/);
  const changed=s3cEntries();changed[0]!.contents+='\nSELECT 1;';const regenerated=fixture();regenerated.migrations[0]!.sha256_lf=digest(changed[0]!.contents!);
  rejects(()=>checkS3c(changed,regenerated),/historical migration mutation/);
  const extended=fixture();extended.migrations.push({name:supportEntry().name,sha256_lf:digest(supportEntry().contents!)});extended.document.horizon.through=supportEntry().name;
  rejects(()=>checkS3c(s3cEntries(),extended),/fixture mismatch/);
});

test('S3B successor: only exact name/hash after the frozen S3A prefix; unchanged compatibility callers accept it', () => {
  assert.equal(digest(identityEntry().contents!), REGISTERED_TA003_S3B_IDENTITY.sha256_lf);
  checkS3b(); checkS3b(s3bEntries().map(e => ({ ...e, contents: e.contents!.replace(/\r?\n/g, '\r\n') })));
  validateCanonicalChainWithSec01Successor(s3bEntries(), fixture(), approved, approved[0]!.name);
  rejects(() => checkS3a(s3bEntries()), /successor inventory/);
});

test('S3B successor: changed SQL, omissions, duplicates, reorder, rename and unknown append remain rejected', () => {
  for (let i = 0; i < s3bEntries().length; i++) {
    const changed = s3bEntries(); changed[i]!.contents += '\nGRANT service_role TO authenticated;';
    rejects(() => checkS3b(changed), /historical migration mutation|immutable receipt/);
    const missing = s3bEntries(); missing.splice(i, 1); rejects(() => checkS3b(missing), /inventory/);
    const duplicate = s3bEntries(); duplicate.splice(i, 0, duplicate[i]!); rejects(() => checkS3b(duplicate), /inventory/);
    if (i < s3bEntries().length - 1) {
      const swapped = s3bEntries(); [swapped[i], swapped[i+1]] = [swapped[i+1]!, swapped[i]!];
      rejects(() => checkS3b(swapped), /inventory/);
    }
  }
  const extra = { ...identityEntry(), name: '20990101000000_unapproved.sql' };
  rejects(() => checkS3b([...s3aEntries(), extra]), /inventory/);
  rejects(() => checkS3b([...s3bEntries(), extra]), /inventory/);
});

test('S3B successor: non-files, absent bytes and fixture regeneration cannot authorize a change', () => {
  for (const kind of ['directory','symlink','other'] as const)
    rejects(() => checkS3b([...s3aEntries(), { ...identityEntry(), kind }]), /regular file/);
  rejects(() => checkS3b([...s3aEntries(), { ...identityEntry(), contents: undefined }]), /content required/);
  const changed = s3bEntries(); changed[0]!.contents += '\nSELECT 1;';
  const regenerated = fixture(); regenerated.migrations[0]!.sha256_lf = digest(changed[0]!.contents!);
  rejects(() => checkS3b(changed, regenerated), /historical migration mutation/);
  const extended = fixture(); extended.migrations.push({ name: identityEntry().name, sha256_lf: digest(identityEntry().contents!) });
  extended.document.horizon.through = identityEntry().name;
  rejects(() => checkS3b(s3bEntries(), extended), /fixture mismatch/);
});

const m16Entry=():MigrationEntry=>({name:REGISTERED_TA003_S3E_M16.name,kind:'file',contents:readFileSync(new URL('../../../supabase/migrations/'+REGISTERED_TA003_S3E_M16.name,import.meta.url),'utf8')});
const m16Entries=()=>[...fieldsEntries(),m16Entry()];
const checkS3e=(actual=m16Entries(),frozen=fixture())=>validateCanonicalChainWithTa003S3eSuccessor(actual,frozen,approved,approved[0]!.name);

const capacityEntry=():MigrationEntry=>({name:REGISTERED_TA003_RM0_CAPACITY.name,kind:'file',contents:readFileSync(new URL('../../../supabase/migrations/'+REGISTERED_TA003_RM0_CAPACITY.name,import.meta.url),'utf8')});
const capacityEntries=()=>[...m16Entries(),capacityEntry()];
const checkRm0=(actual=capacityEntries(),frozen=fixture())=>validateCanonicalChainWithTa003Rm0Successor(actual,frozen,approved,approved[0]!.name);

const graphEntry=():MigrationEntry=>({name:REGISTERED_TA003_RM1A_GRAPH.name,kind:'file',contents:readFileSync(new URL('../../../supabase/migrations/'+REGISTERED_TA003_RM1A_GRAPH.name,import.meta.url),'utf8')});
const graphEntries=()=>[...capacityEntries(),graphEntry()];
const checkRm1a=(actual=graphEntries())=>validateCanonicalChainWithTa003Rm1aSuccessor(actual,fixture(),approved,approved[0]!.name);
test('RM-1a exact successor preserves the full immutable prefix and rejects omission, mutation, reorder, unknown append and nonfiles',()=>{
 checkRm1a();assert.equal(digest(graphEntry().contents!),REGISTERED_TA003_RM1A_GRAPH.sha256_lf);
 checkRm1a(graphEntries().map(e=>({...e,contents:e.contents!.replace(/\r?\n/g,'\r\n')})));
 validateCanonicalChainWithSec01Successor(graphEntries(),fixture(),approved,approved[0]!.name);
 for(let i=0;i<graphEntries().length;i++){
  const edited=graphEntries();edited[i]!.contents+='\nSELECT 1;';rejects(()=>checkRm1a(edited),/historical migration mutation|immutable receipt/);
  const missing=graphEntries();missing.splice(i,1);rejects(()=>checkRm1a(missing),/inventory/);
  const duplicate=graphEntries();duplicate.splice(i,0,duplicate[i]!);rejects(()=>checkRm1a(duplicate),/inventory/);
  if(i<graphEntries().length-1){const swapped=graphEntries();[swapped[i],swapped[i+1]]=[swapped[i+1]!,swapped[i]!];rejects(()=>checkRm1a(swapped),/inventory/);}
 }
 for(const kind of ['directory','symlink','other'] as const)rejects(()=>checkRm1a([...capacityEntries(),{...graphEntry(),kind}]),/regular file/);
 rejects(()=>checkRm1a([...graphEntries(),{...graphEntry(),name:'20990101000000_unapproved.sql'}]),/inventory/);
 rejects(()=>checkRm1a([...capacityEntries(),{...graphEntry(),contents:undefined}]),/content required/);
});
test('RM-0 exact successor: full immutable prefix, name/hash, CRLF; no omission, append, reorder, mutation or nonfile',()=>{
 checkRm0();assert.equal(digest(capacityEntry().contents!),REGISTERED_TA003_RM0_CAPACITY.sha256_lf);
 checkRm0(capacityEntries().map(e=>({...e,contents:e.contents!.replace(/\r?\n/g,'\r\n')})));
 validateCanonicalChainWithSec01Successor(capacityEntries(),fixture(),approved,approved[0]!.name);
 for(let i=0;i<capacityEntries().length;i++){
  const edited=capacityEntries();edited[i]!.contents+='\nSELECT 1;';rejects(()=>checkRm0(edited),/historical migration mutation|immutable receipt/);
  const missing=capacityEntries();missing.splice(i,1);rejects(()=>checkRm0(missing),/inventory/);
  const duplicate=capacityEntries();duplicate.splice(i,0,duplicate[i]!);rejects(()=>checkRm0(duplicate),/inventory/);
  if(i<capacityEntries().length-1){const swapped=capacityEntries();[swapped[i],swapped[i+1]]=[swapped[i+1]!,swapped[i]!];rejects(()=>checkRm0(swapped),/inventory/);}
 }
 for(const kind of ['directory','symlink','other'] as const)rejects(()=>checkRm0([...m16Entries(),{...capacityEntry(),kind}]),/regular file/);
 rejects(()=>checkRm0([...capacityEntries(),{...capacityEntry(),name:'20990101000000_unapproved.sql'}]),/inventory/);
 rejects(()=>checkRm0([...m16Entries(),{...capacityEntry(),contents:undefined}]),/content required/);
});
test('S3E successor: only exact name/hash after frozen S3D; CRLF and compatibility entry preserve every historical validator',()=>{
  assert.equal(digest(m16Entry().contents!),REGISTERED_TA003_S3E_M16.sha256_lf);checkS3e();
  checkS3e(m16Entries().map(e=>({...e,contents:e.contents!.replace(/\r?\n/g,'\r\n')})));
  validateCanonicalChainWithSec01Successor(m16Entries(),fixture(),approved,approved[0]!.name);
  rejects(()=>validateCanonicalChainWithTa003S3dSuccessor(m16Entries(),fixture(),approved,approved[0]!.name),/inventory/);
});
test('S3E successor: edits, omission, duplication, reorder, rename, nonfile and unknown append fail closed',()=>{
  for(let i=0;i<m16Entries().length;i++){
    const edited=m16Entries();edited[i]!.contents+='\nGRANT service_role TO authenticated;';rejects(()=>checkS3e(edited),/historical migration mutation|immutable receipt/);
    const missing=m16Entries();missing.splice(i,1);rejects(()=>checkS3e(missing),/inventory/);
    const duplicate=m16Entries();duplicate.splice(i,0,duplicate[i]!);rejects(()=>checkS3e(duplicate),/inventory/);
    const renamed=m16Entries();renamed[i]!.name='20990101000000_unapproved.sql';rejects(()=>checkS3e(renamed),/inventory/);
    if(i<m16Entries().length-1){const swapped=m16Entries();[swapped[i],swapped[i+1]]=[swapped[i+1]!,swapped[i]!];rejects(()=>checkS3e(swapped),/inventory/);}
  }
  for(const kind of ['directory','symlink','other'] as const)rejects(()=>checkS3e([...fieldsEntries(),{...m16Entry(),kind}]),/regular file/);
  rejects(()=>checkS3e([...fieldsEntries(),{...m16Entry(),contents:undefined}]),/content required/);
  rejects(()=>checkS3e([...m16Entries(),{...m16Entry(),name:'20990101000000_unapproved.sql'}]),/inventory/);
});
test('S3E successor: regenerating a historical fixture or extending its horizon never authorizes a mutation',()=>{
  const changed=m16Entries();changed[0]!.contents+='\nSELECT 1;';const regenerated=fixture();regenerated.migrations[0]!.sha256_lf=digest(changed[0]!.contents!);
  rejects(()=>checkS3e(changed,regenerated),/historical migration mutation/);
  const extended=fixture();extended.migrations.push({name:m16Entry().name,sha256_lf:digest(m16Entry().contents!)});extended.document.horizon.through=m16Entry().name;
  rejects(()=>checkS3e(m16Entries(),extended),/fixture mismatch/);
});

const dependencyEntry=():MigrationEntry=>({name:REGISTERED_TA003_RM1B_DEPENDENCY.name,kind:'file',contents:readFileSync(new URL('../../../supabase/migrations/'+REGISTERED_TA003_RM1B_DEPENDENCY.name,import.meta.url),'utf8')});
const dependencyEntries=()=>[...graphEntries(),dependencyEntry()];
const checkDependency=(entries=dependencyEntries())=>validateCanonicalChainWithTa003Rm1bDependencySuccessor(entries,fixture(),approved,approved[0]!.name);
test('RM-1b dependency successor accepts only exact ordered name/hash and LF/CRLF equivalents',()=>{
 checkDependency();assert.equal(digest(dependencyEntry().contents!),REGISTERED_TA003_RM1B_DEPENDENCY.sha256_lf);
 checkDependency(dependencyEntries().map(e=>({...e,contents:e.contents!.replace(/\r?\n/g,'\r\n')})));
 validateCanonicalChainWithSec01Successor(dependencyEntries(),fixture(),approved,approved[0]!.name);
});
test('RM-1b dependency receipt rejects mutation, omission, duplication, reorder, rename, nonfile and unapproved append',()=>{
 for(let i=0;i<dependencyEntries().length;i++){
  const edited=dependencyEntries();edited[i]!.contents+='\nSELECT 1;';assert.throws(()=>checkDependency(edited));
  const missing=dependencyEntries();missing.splice(i,1);assert.throws(()=>checkDependency(missing));
  const duplicate=dependencyEntries();duplicate.splice(i,0,duplicate[i]!);assert.throws(()=>checkDependency(duplicate));
  const renamed=dependencyEntries();renamed[i]!.name='20990101000000_unapproved.sql';assert.throws(()=>checkDependency(renamed));
  if(i<dependencyEntries().length-1){const swapped=dependencyEntries();[swapped[i],swapped[i+1]]=[swapped[i+1]!,swapped[i]!];assert.throws(()=>checkDependency(swapped));}
 }
 for(const kind of ['directory','symlink','other'] as const)assert.throws(()=>checkDependency([...graphEntries(),{...dependencyEntry(),kind}]));
 assert.throws(()=>checkDependency([...dependencyEntries(),{...dependencyEntry(),name:'20990101000000_unapproved.sql'}]));
 assert.throws(()=>checkDependency([...graphEntries(),{...dependencyEntry(),contents:undefined}]));
});
