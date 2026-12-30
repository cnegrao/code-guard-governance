import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type Migration = { name: string; contents: string };
export type MigrationEntry = { name: string; kind: 'file' | 'directory' | 'symlink' | 'other'; contents?: string };
export type FrozenDependencyManifest = {
  document: { horizon: { through: string } };
  migrations: { name: string; sha256_lf: string }[];
};

// Owner-supplied PASS checkpoint for GOVIA_M17_5_CI_HARDENING_S1, never a moving ref.
// CI explicitly fetches this SHA; local/historical runs require this commit and its blobs.
// An unavailable object fails closed. Tests never fetch or regenerate an authority fixture.
export const APPROVED_MIGRATION_CHECKPOINT = '5cb86faa9130ec5df3429b69c8d87652b59000a6';
// Carlos explicitly authorized reconciliation of this legitimate E1 successor
// on 2026-11-09. The frozen 109-file M3 checkpoint and V4 fixture stay unchanged.
// This is an exact additional receipt, not a generic append/suffix exception.
export const APPROVED_OPERATOR_INVITATION = {
  name: '20261108002618_governance_operator_invitation_v1.sql',
  sha256_lf: '2aa8821a4e3b01043f907a1b38b8ed2a2d862cc44ce752ef3d85845674173878',
} as const;
// 2026-11-10: owner-approved source registration of SQL already applied to the E1 test project.
export const APPROVED_E1_TECHNICAL_PROFILE = {
  name: '20261109191942_agent_version_technical_profile_governed_mapping_v1.sql',
  sha256_lf: '9c22c983eb1cd9cd48329b7d153b555de48ba2c4475ffe7b5eb70f55726e60a6',
} as const;
// 2026-11-11: Carlos authorized this exact SEC-01 successor for integration.
// Receipt of the SQL in 76e5676a1ca085f0d9448d4ef3e32bba0b51417e;
// no hosted application, frozen-checkpoint change or future append authority.
export const APPROVED_SEC01_TRANSACTIONAL_WORKSPACE = {
  name: '20261111123119_sec01_transactional_workspace_acquisition_v1.sql',
  sha256_lf: '0e97a5bfbb3330f66a765224883a0ace12fdc07b0af40e20b144d94ce0faebfc',
} as const;
// Carlos authorized the additive S3A candidate in PR #121. Register ONLY the
// exact SQL first published at d81c7f9ed103ef2e7a0352c98ac54f35de177c7f.
// This receipt does not accept its security review or authorize hosted use.
// The 109-file checkpoint, V4 fixture and all three earlier receipts stay frozen.
export const REGISTERED_TA003_S3A_INVENTORY = {
  name: '20261203210000_ta003_s3a_tenant_subject_inventory_v1.sql',
  sha256_lf: 'dca6284fc54ef0127965c85615e4e9ac3ef95d4343833caf3d454b93aff3a6e9',
} as const;
// Carlos authorized precisely the S3B successor and additive S3A corrections.
// Receipt admits local/CI replay only, not security acceptance or hosted use.
export const REGISTERED_TA003_S3B_IDENTITY = {
  name: '20261205010000_ta003_s3b_tenant_identity_lookup_v1.sql',
  sha256_lf: '3c8d3565fc2d623ef940170b11cc621425f4c910f69a9ee13e3a67843d096840',
} as const;
const root = new URL('../../../../', import.meta.url);
const migrationsRoot = new URL('supabase/migrations/', root);
const migrationName = /^\d{14}_[a-z0-9_]+\.sql$/;
const sha256Lf = (contents: string) => createHash('sha256').update(contents.replace(/\r\n/g, '\n')).digest('hex');

/** Load identities and actual contents from immutable Git objects, independently of the live fixture. */
export const readApprovedMigrationBaseline = (): Migration[] => {
  const git = (args: string[], input?: string) => execFileSync('git', args, {
    cwd: fileURLToPath(root), input, maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' },
  });
  try {
    const tree = git(['ls-tree', '-z', `${APPROVED_MIGRATION_CHECKPOINT}:supabase/migrations`])
      .toString('utf8').split('\0').filter(Boolean).map(entry => {
        const match = entry.match(/^100644 blob ([a-f0-9]{40})\t(.+)$/);
        assert.ok(match, `approved migration tree: unexpected entry ${entry}`);
        return { oid: match[1]!, name: match[2]! };
      });
    assert.ok(tree.length > 0, 'approved migration tree must not be empty');
    const blobs = git(['cat-file', '--batch'], tree.map(entry => entry.oid).join('\n') + '\n');
    let offset = 0;
    const baseline = tree.map(({ oid, name }) => {
      const end = blobs.indexOf(10, offset);
      assert.ok(end >= offset, `${name}: missing Git blob header`);
      const header = blobs.subarray(offset, end).toString('utf8').match(/^([a-f0-9]{40}) blob (\d+)$/);
      assert.ok(header && header[1] === oid, `${name}: approved Git blob unavailable`);
      const size = Number(header[2]);
      offset = end + 1;
      const contents = blobs.subarray(offset, offset + size).toString('utf8');
      offset += size;
      assert.equal(blobs[offset++], 10, `${name}: truncated Git blob`);
      return { name, contents };
    });
    assert.equal(offset, blobs.length, 'approved Git blob stream must be exact');
    return baseline;
  } catch (cause) {
    throw new Error(`Approved migration checkpoint ${APPROVED_MIGRATION_CHECKPOINT} unavailable or invalid; fetch this exact commit and its blobs before running tests`, { cause });
  }
};

/** Pure validation: every direct entry is explicit; callers supply canonical lexical order. */
export const validateCanonicalMigrationChain = (
  actual: readonly MigrationEntry[], frozen: FrozenDependencyManifest,
  approved: readonly Migration[], anchor: string,
) => {
  const approvedNames = approved.map(migration => migration.name);
  assert.ok(approvedNames.length > 0 && approvedNames.every(name => migrationName.test(name)), 'approved migration names');
  assert.deepEqual(approvedNames, [...new Set(approvedNames)].sort(), 'approved migration order and uniqueness');
  for (const entry of actual) {
    assert.equal(entry.kind, 'file', `${entry.name}: canonical migration entry must be a regular file`);
    assert.match(entry.name, migrationName, `${entry.name}: invalid canonical migration filename`);
  }
  assert.deepEqual(actual.map(entry => entry.name), approvedNames, 'canonical migration inventory and order must match the approved Git checkpoint');
  actual.forEach((entry, index) => {
    assert.equal(typeof entry.contents, 'string', `${entry.name}: migration content required`);
    assert.equal(sha256Lf(entry.contents!), sha256Lf(approved[index]!.contents), `${entry.name}: unauthorized historical migration mutation`);
  });
  assert.deepEqual(frozen.migrations, approved.map(({ name, contents }) => ({ name, sha256_lf: sha256Lf(contents) })),
    'fixture mismatch against the approved Git migration checkpoint');
  assert.equal(frozen.document.horizon.through, approvedNames.at(-1), 'fixture horizon must name the approved final migration');
  const anchorIndex = approvedNames.indexOf(anchor);
  assert.notEqual(anchorIndex, -1, `${anchor}: anchor must exist in the approved canonical chain`);
  assert.deepEqual(actual.slice(anchorIndex).map(entry => entry.name), approvedNames.slice(anchorIndex), `${anchor}: exact ordered successors`);
};

export const validateCanonicalChainWithOperatorInvitation = (
  actual: readonly MigrationEntry[], frozen: FrozenDependencyManifest,
  approved: readonly Migration[], anchor: string,
) => {
  validateCanonicalMigrationChain(actual.slice(0, approved.length), frozen, approved, anchor);
  const successors = actual.slice(approved.length);
  assert.deepEqual(successors.map(entry => entry.name), [APPROVED_OPERATOR_INVITATION.name],
    'operational successor inventory must match the exact owner-approved invitation');
  const invitation = successors[0]!;
  assert.equal(invitation.kind, 'file', 'operator invitation must be a regular file');
  assert.equal(typeof invitation.contents, 'string', 'operator invitation content required');
  assert.equal(sha256Lf(invitation.contents!), APPROVED_OPERATOR_INVITATION.sha256_lf,
    'operator invitation differs from its owner-approved immutable receipt');
};

export const assertCanonicalMigrationSuffix = (anchor: string) => {
  const actual: MigrationEntry[] = readdirSync(migrationsRoot, { withFileTypes: true }).map(entry => ({
    name: entry.name,
    kind: entry.isFile() ? 'file' : entry.isDirectory() ? 'directory' : entry.isSymbolicLink() ? 'symlink' : 'other',
    contents: entry.isFile() && migrationName.test(entry.name) ? readFileSync(new URL(entry.name, migrationsRoot), 'utf8') : undefined,
  }));
  actual.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const frozen = JSON.parse(readFileSync(new URL('../fixtures/sr2-dependency-manifest-v4.json', import.meta.url), 'utf8')) as FrozenDependencyManifest;
  validateCanonicalChainWithTa003Rm1bDependencySuccessor(actual, frozen, readApprovedMigrationBaseline(), anchor);
};

export const validateCanonicalChainWithE1Successors = (
  actual: readonly MigrationEntry[], frozen: FrozenDependencyManifest,
  approved: readonly Migration[], anchor: string,
) => {
  validateCanonicalChainWithOperatorInvitation(actual.slice(0, approved.length + 1), frozen, approved, anchor);
  const successors = actual.slice(approved.length + 1);
  assert.deepEqual(successors.map(entry => entry.name), [APPROVED_E1_TECHNICAL_PROFILE.name],
    'E1 technical profile successor inventory must match the exact applied migration');
  const technical = successors[0]!;
  assert.equal(technical.kind, 'file', 'technical profile successor must be a regular file');
  assert.equal(typeof technical.contents, 'string', 'technical profile successor content required');
  assert.equal(sha256Lf(technical.contents!), APPROVED_E1_TECHNICAL_PROFILE.sha256_lf,
    'technical profile successor differs from its applied immutable receipt');
};

export const validateFrozenCanonicalChainWithSec01Successor = (
  actual: readonly MigrationEntry[], frozen: FrozenDependencyManifest,
  approved: readonly Migration[], anchor: string,
) => {
  validateCanonicalChainWithE1Successors(actual.slice(0, approved.length + 2), frozen, approved, anchor);
  const successors = actual.slice(approved.length + 2);
  assert.deepEqual(successors.map(entry => entry.name), [APPROVED_SEC01_TRANSACTIONAL_WORKSPACE.name],
    'SEC-01 successor inventory must match the exact owner-approved migration');
  const workspace = successors[0]!;
  assert.equal(workspace.kind, 'file', 'SEC-01 successor must be a regular file');
  assert.equal(typeof workspace.contents, 'string', 'SEC-01 successor content required');
  assert.equal(sha256Lf(workspace.contents!), APPROVED_SEC01_TRANSACTIONAL_WORKSPACE.sha256_lf,
    'SEC-01 successor differs from its owner-approved immutable receipt');
};

export const validateCanonicalChainWithTa003S3aSuccessor = (
  actual: readonly MigrationEntry[], frozen: FrozenDependencyManifest,
  approved: readonly Migration[], anchor: string,
) => {
  validateFrozenCanonicalChainWithSec01Successor(actual.slice(0, approved.length + 3), frozen, approved, anchor);
  const successors = actual.slice(approved.length + 3);
  assert.deepEqual(successors.map(entry => entry.name), [REGISTERED_TA003_S3A_INVENTORY.name],
    'TA-003-S3A successor inventory must match the exact registered candidate migration');
  const inventory = successors[0]!;
  assert.equal(inventory.kind, 'file', 'TA-003-S3A successor must be a regular file');
  assert.equal(typeof inventory.contents, 'string', 'TA-003-S3A successor content required');
  assert.equal(sha256Lf(inventory.contents!), REGISTERED_TA003_S3A_INVENTORY.sha256_lf,
    'TA-003-S3A successor differs from its registered immutable receipt');
};

// Compatibility entry point used by existing M16 callers. Their test source
// and hostile-append assertions need not change when a named successor is
// registered. Only the exact S3A receipt can select the current closed chain;
// both the historical prefix and every other append remain strictly checked.
export const validateCanonicalChainWithSec01Successor = (
  actual: readonly MigrationEntry[], frozen: FrozenDependencyManifest,
  approved: readonly Migration[], anchor: string,
) => {
  if (actual.some(entry => entry.name === REGISTERED_TA003_RM1B_DEPENDENCY.name)) {
    validateCanonicalChainWithTa003Rm1bDependencySuccessor(actual, frozen, approved, anchor); return;
  }
  if (actual.some(entry => entry.name === REGISTERED_TA003_RM1A_GRAPH.name)) {
    validateCanonicalChainWithTa003Rm1aSuccessor(actual, frozen, approved, anchor);
    return;
  }
  if (actual.some(entry => entry.name === REGISTERED_TA003_RM0_CAPACITY.name)) {
    validateCanonicalChainWithTa003Rm0Successor(actual, frozen, approved, anchor);
  } else if (actual.some(entry => entry.name === REGISTERED_TA003_S3E_M16.name)) {
    validateCanonicalChainWithTa003S3eSuccessor(actual, frozen, approved, anchor);
  } else if (actual.some(entry => entry.name === REGISTERED_TA003_S3D_FIELDS.name)) {
    validateCanonicalChainWithTa003S3dSuccessor(actual, frozen, approved, anchor);
  } else if (actual.some(entry => entry.name === REGISTERED_TA003_S3C_B1.name)) {
    validateCanonicalChainWithTa003S3cB1Successor(actual, frozen, approved, anchor);
  } else if (actual.some(entry => entry.name === REGISTERED_TA003_S3C_SUPPORT.name)) {
    validateCanonicalChainWithTa003S3cSuccessor(actual, frozen, approved, anchor);
  } else if (actual.some(entry => entry.name === REGISTERED_TA003_S3B_IDENTITY.name)) {
    validateCanonicalChainWithTa003S3bSuccessor(actual, frozen, approved, anchor);
  } else if (actual.some(entry => entry.name === REGISTERED_TA003_S3A_INVENTORY.name)) {
    validateCanonicalChainWithTa003S3aSuccessor(actual, frozen, approved, anchor);
  } else {
    validateFrozenCanonicalChainWithSec01Successor(actual, frozen, approved, anchor);
  }
};

export const validateCanonicalChainWithTa003S3bSuccessor = (
  actual: readonly MigrationEntry[], frozen: FrozenDependencyManifest,
  approved: readonly Migration[], anchor: string,
) => {
  validateCanonicalChainWithTa003S3aSuccessor(actual.slice(0, approved.length + 4), frozen, approved, anchor);
  const successors = actual.slice(approved.length + 4);
  assert.deepEqual(successors.map(entry => entry.name), [REGISTERED_TA003_S3B_IDENTITY.name],
    'TA-003-S3B successor inventory must match the exact registered candidate migration');
  const entry = successors[0]!;
  assert.equal(entry.kind, 'file', 'TA-003-S3B successor must be a regular file');
  assert.equal(typeof entry.contents, 'string', 'TA-003-S3B successor content required');
  assert.equal(sha256Lf(entry.contents!), REGISTERED_TA003_S3B_IDENTITY.sha256_lf,
    'TA-003-S3B successor differs from its registered immutable receipt');
};

// Closed S3C successor. Every older receipt and validator remains frozen.
export const REGISTERED_TA003_S3C_SUPPORT = { name: '20261207021500_ta003_s3c_evidence_profiles_v1.sql', sha256_lf: 'c4819ec4c69d0922ffc6b3b5bfa4453864b64abd5cd1008520f28d1d14c98a5c' } as const;
export const validateCanonicalChainWithTa003S3cSuccessor = (
 actual: readonly MigrationEntry[], frozen: FrozenDependencyManifest, approved: readonly Migration[], anchor: string,
) => {
 validateCanonicalChainWithTa003S3bSuccessor(actual.slice(0, approved.length+5), frozen, approved, anchor);
 const successors = actual.slice(approved.length+5);
 assert.deepEqual(successors.map(e=>e.name), [REGISTERED_TA003_S3C_SUPPORT.name], 'TA-003-S3C exact successor inventory/order');
 const entry = successors[0]!;
 assert.equal(entry.kind,'file','TA-003-S3C regular file required');
 assert.equal(typeof entry.contents,'string','TA-003-S3C content required');
 assert.equal(sha256Lf(entry.contents!),REGISTERED_TA003_S3C_SUPPORT.sha256_lf,'TA-003-S3C immutable receipt mismatch');
};

// Exact additive successor correcting the blocking S3C admission-path finding.
export const REGISTERED_TA003_S3C_B1 = {name:'20261207190000_ta003_s3c_admission_paths_v2.sql',sha256_lf:'6627833ac72955655b4d46ab0b6412970ff0516e2cc620befa4e2b535a9943af'} as const;
export const validateCanonicalChainWithTa003S3cB1Successor = (
 actual: readonly MigrationEntry[], frozen: FrozenDependencyManifest, approved: readonly Migration[], anchor: string,
) => {
 validateCanonicalChainWithTa003S3cSuccessor(actual.slice(0,approved.length+6),frozen,approved,anchor);
 const successors=actual.slice(approved.length+6);
 assert.deepEqual(successors.map(e=>e.name),[REGISTERED_TA003_S3C_B1.name],'TA-003-S3C-B1 exact successor inventory/order');
 const entry=successors[0]!;
 assert.equal(entry.kind,'file','TA-003-S3C-B1 regular file required');
 assert.equal(typeof entry.contents,'string','TA-003-S3C-B1 content required');
 assert.equal(sha256Lf(entry.contents!),REGISTERED_TA003_S3C_B1.sha256_lf,'TA-003-S3C-B1 immutable receipt mismatch');
};

// Owner-authorized S3D local/CI successor. No generic append and no hosted authorization.
export const REGISTERED_TA003_S3D_FIELDS = {name:'20261208152355_ta003_s3d_technical_execution_v1.sql',sha256_lf:'8b0be5cbdacf5084050ccf76ae82d077522e8c06014255551b7aa0af0e4ba58a'} as const;
export const validateCanonicalChainWithTa003S3dSuccessor = (
 actual: readonly MigrationEntry[], frozen: FrozenDependencyManifest, approved: readonly Migration[], anchor: string,
) => {
 validateCanonicalChainWithTa003S3cB1Successor(actual.slice(0,approved.length+7),frozen,approved,anchor);
 const successors=actual.slice(approved.length+7);
 assert.deepEqual(successors.map(e=>e.name),[REGISTERED_TA003_S3D_FIELDS.name],'TA-003-S3D exact successor inventory/order');
 const entry=successors[0]!;
 assert.equal(entry.kind,'file','TA-003-S3D regular file required');
 assert.equal(typeof entry.contents,'string','TA-003-S3D content required');
 assert.equal(sha256Lf(entry.contents!),REGISTERED_TA003_S3D_FIELDS.sha256_lf,'TA-003-S3D immutable receipt mismatch');
};

// S3E exact local/CI successor, no generic append or hosted authority.
export const REGISTERED_TA003_S3E_M16={name:'20261209023402_ta003_s3e_m16_passport_v1.sql',sha256_lf:'6fa6ca24db0dc75c8fe73d4d846d6d1643e96ffc7cccd3d3074d1e65825cc97d'} as const;
export const validateCanonicalChainWithTa003S3eSuccessor=(actual:readonly MigrationEntry[],frozen:FrozenDependencyManifest,approved:readonly Migration[],anchor:string)=>{
 validateCanonicalChainWithTa003S3dSuccessor(actual.slice(0,approved.length+8),frozen,approved,anchor);
 const successors=actual.slice(approved.length+8);
 assert.deepEqual(successors.map(e=>e.name),[REGISTERED_TA003_S3E_M16.name],'TA-003-S3E exact successor inventory/order');
 const entry=successors[0]!;assert.equal(entry.kind,'file','TA-003-S3E regular file required');
 assert.equal(typeof entry.contents,'string','TA-003-S3E content required');
 assert.equal(sha256Lf(entry.contents!),REGISTERED_TA003_S3E_M16.sha256_lf,'TA-003-S3E immutable receipt mismatch');
};

// Carlos-authorized RM-0 exact local/CI receipt. No generic append or hosted authority.
export const REGISTERED_TA003_RM0_CAPACITY={name:'20261215010000_ta003_rm0_tenant_capacity_guard_v1.sql',sha256_lf:'362413cb6a8168dd6112451b76f6fbb7ebeeab863e69c6ca118b7f4e50bd4bf3'} as const;
export const validateCanonicalChainWithTa003Rm0Successor=(actual:readonly MigrationEntry[],frozen:FrozenDependencyManifest,approved:readonly Migration[],anchor:string)=>{
 validateCanonicalChainWithTa003S3eSuccessor(actual.slice(0,approved.length+9),frozen,approved,anchor);
 const successors=actual.slice(approved.length+9);
 assert.deepEqual(successors.map(e=>e.name),[REGISTERED_TA003_RM0_CAPACITY.name],'TA-003-RM-0 exact successor inventory/order');
 const entry=successors[0]!;assert.equal(entry.kind,'file','TA-003-RM-0 regular file required');
 assert.equal(typeof entry.contents,'string','TA-003-RM-0 content required');
 assert.equal(sha256Lf(entry.contents!),REGISTERED_TA003_RM0_CAPACITY.sha256_lf,'TA-003-RM-0 immutable receipt mismatch');
};

// Carlos-authorized option-B successor; exact local/CI receipt, no generic append or hosted authority.
export const REGISTERED_TA003_RM1A_GRAPH={name:'20261216010000_ta003_rm1a_s3c_bitemporal_graph_v1.sql',sha256_lf:'16d1c68b6ed528f9568d46135b4f9d89017831a137fabd7128ac8bc7ecbf39b9'} as const;
export const validateCanonicalChainWithTa003Rm1aSuccessor=(actual:readonly MigrationEntry[],frozen:FrozenDependencyManifest,approved:readonly Migration[],anchor:string)=>{
 validateCanonicalChainWithTa003Rm0Successor(actual.slice(0,approved.length+10),frozen,approved,anchor);
 const successors=actual.slice(approved.length+10);
 assert.deepEqual(successors.map(e=>e.name),[REGISTERED_TA003_RM1A_GRAPH.name],'TA-003-RM-1a exact successor inventory/order');
 const entry=successors[0]!;
 assert.equal(entry.kind,'file','TA-003-RM-1a regular file required');
 assert.equal(typeof entry.contents,'string','TA-003-RM-1a content required');
 assert.equal(sha256Lf(entry.contents!),REGISTERED_TA003_RM1A_GRAPH.sha256_lf,'TA-003-RM-1a immutable receipt mismatch');
};

// Carlos-authorized RM-1b dependency-only exact successor.
export const REGISTERED_TA003_RM1B_DEPENDENCY={name:'20261230010000_ta003_rm1b_dependency_projection_v1.sql',sha256_lf:'353c9e289b470d9196ee4aa5154cdc16b0576433235e1a108fba65e890b0711d'} as const;
export const validateCanonicalChainWithTa003Rm1bDependencySuccessor=(actual:readonly MigrationEntry[],frozen:FrozenDependencyManifest,approved:readonly Migration[],anchor:string)=>{
 validateCanonicalChainWithTa003Rm1aSuccessor(actual.slice(0,approved.length+11),frozen,approved,anchor);
 const successors=actual.slice(approved.length+11);
 assert.deepEqual(successors.map(e=>e.name),[REGISTERED_TA003_RM1B_DEPENDENCY.name],'RM-1b dependency exact successor inventory/order');
 const entry=successors[0]!;assert.equal(entry.kind,'file');assert.equal(typeof entry.contents,'string');
 assert.equal(sha256Lf(entry.contents!),REGISTERED_TA003_RM1B_DEPENDENCY.sha256_lf,'RM-1b dependency receipt mismatch');
};
