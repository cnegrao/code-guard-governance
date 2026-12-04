# TA-003-S3A — exact principal-bound tenant subject inventory

Base: `3cbc41b8f4d81f660f18ee549b7b8868a88d72a5` (PR #120 merged).
Branch/worktree: `ta-003-s3a-tenant-reads` /
`.worktrees/ta-003-s3a-tenant-reads`.
Authorization, the complete 37-ID TENANT inventory and ordered one-PR S3A–H
proposal are recorded in [GOVIA_MASTER.md](../../../GOVIA_MASTER.md#ta-003-s3a--inventário-exato-tenant-vinculado-ao-principal--03122026).
This is technical evidence, not a second management plan.

S3A is a candidate component. **S3 remains OPEN / NOT READY.**
Independent adversarial review required by DEC-ADV-REVIEW: **PENDING**,
one independent PASS/FAIL round, before merge. No self-approval.
TEST application is reserved to Carlos under separate explicit authorization.

## Read boundary and objects

Only one new database function:

```sql
gov_repo.hub_read_tenant_subject_inventory_v1(
  p_verified_organisation_id uuid,
  p_verified_actor_user_id uuid,
  p_verified_session_iat bigint,
  p_verified_session_exp bigint,
  p_verified_credential_epoch timestamptz,
  p_effective_at timestamptz,
  p_recorded_cutoff timestamptz,
  p_page_size integer,
  p_acquisition_id uuid
) RETURNS jsonb
```

New migration:
`supabase/migrations/20261203210000_ta003_s3a_tenant_subject_inventory_v1.sql`.
Postgres owner, VOLATILE SECURITY DEFINER, `search_path=pg_catalog, pg_temp`,
UTC, 5-second lock timeout. Exact function ACL:
`{postgres=X/postgres,service_role=X/postgres}`. Explicit REVOKE ALL from
PUBLIC/anon/authenticated/service_role followed by EXECUTE to service_role
only; the owner retains its inherent rights. **No other new function, table,
policy, role, type, canonical vocabulary, family or helper grant.**
The live catalog comparison proves previous routine bodies/config/owners/ACL,
relation catalog, default ACL and role memberships unchanged.

All identity rows are organization-bound in SQL through the verified session
organization. There is no separate target organization argument or arbitrary
target-ID selector. Valid IDs from a foreign organization cannot override
the principal. The unchanged owner-only M16 eligibility chain revalidates
organization, user status/role membership, iat/exp and exact credential epoch,
holding its existing organization/user/role SHARE locks through transaction end.
This is the existing trusted-ingress contract: the five claims come from the
verified server session, not request JSON. The RPC does not verify JWT signatures
and service_role possession is not authority to choose another session.

Read-ID bindings: R-SESSION, R-TENANT-SCOPE (identity population component),
R-IDENTITY (no source mappings yet), R-RELATIONSHIP, R-RECONCILIATION (creation
decision pins only), R-ATOMIC (inventory snapshot only). No hidden hop.
The historical 40-category JSON and S2 catalog remain byte-for-byte unchanged;
the new bindings do not reclassify the old app-filtered routes as authorized.

Objects carry exact organization/kind/canonical ID, persisted creation revision
`0`, row digest and creating decision ID/contract version/envelope digest.
`AGENT_VERSION` is included as its own canonical identity; no parent inheritance
or guessed version label. Relationships carry exact relationship/state IDs,
type and source/target typed canonical identities, persisted revision and
creating decision pins. Subject values conform to the S2 `HubSubject` union.
No decision payload is interpreted or treated as evidence truth: only creation
metadata is pinned. Evidence, attributes, source mappings and authority state
resolution remain future separately authorized components.

## Temporal and atomicity proof

M16 session eligibility explicitly rejects isolation other than READ COMMITTED.
S3A preserves that rule. Eligibility is checked before the inventory SELECT
and again after its materialized result is ready; the second check uses the
current clock and rejects expiry during the read. Revocation is serialized by
the existing SHARE locks, not ignored because the inventory has a snapshot.

All mutable inventory reads — canonical objects, relationships, endpoints and
creating decisions — occur in **one plain SELECT**. MATERIALIZED CTEs produce
the selected set, row hashes, every page and proof in that same statement.
There are no nested volatile table-reading resolvers in the data statement.
The unchanged session checks are separate current-access operations, not
inventory reads reused across snapshots.

PostgreSQL 17 defines one consistent snapshot for a plain SELECT in READ
COMMITTED; a volatile function obtains a new snapshot for each statement
it executes. The proof is therefore the single data statement, not the
outer function's volatility or timestamp equality. See the primary
[transaction-isolation documentation](https://www.postgresql.org/docs/17/transaction-iso.html#XACT-READ-COMMITTED)
and [function-volatility documentation](https://www.postgresql.org/docs/17/xfunc-volatility.html).
The lock-observed PG17 race below tests the implementation, not just this claim.

Object effective membership begins at its immutable creating decision's
`decided_at`; recording requires both the object's materialization `created_at`
and the creating decision's `recorded_at` at/before cutoff. Object identity
has no independently invented effective interval. A relationship uses its
persisted half-open `[valid_from, valid_to)` interval and requires its
materialization, recorded time and creating decision recording at/before cutoff.
Its endpoints must exist with the exact kinds and satisfy the same object
coordinates in the same snapshot. Nonzero unsupported revisions, incoherence
or unresolved endpoint/decision metadata invalidate the entire population.
No latest/head selection rule is introduced.

Both coordinates are mandatory and finite, with no now/default substitution.
Future coordinates are explicitly unsupported/UNKNOWN. The adapter requires
UTC ISO strings with six fractional digits; it never round-trips through
JavaScript Date. PostgreSQL receives the exact instants and outputs microseconds.

The proof hashes its exact wire bytes, including organization, fresh acquisition
nonce, both coordinates, PG snapshot, resolver version/body/config digest,
page size, opaque session binding and ordered membership digest. It contains
no raw credential/epoch, signature, role claim or cookie. A fresh nonce rejects
cached/replayed results. Digests prove integrity/completeness relative to the
trusted RPC transport; they do not authenticate attacker-supplied JSON or an
arbitrary transport. The private injected transport must invoke this exact RPC.

## Pagination and failure contract

The acquisition returns one JSON value with internally paged immutable members,
ordered by `C:<canonical_object_id>` / `R:<relationship_id>` using PostgreSQL
`COLLATE "C"`. Keys are unique and independent of evidence, names and offsets
in mutable tables. Page size is explicit, 1–1000. There is **no multi-request
continuation endpoint**: independent acquisitions have independent snapshots and
cannot be combined. Pages are complete chunks of the same materialized set.
This bounded first slice intentionally does not implement network streaming,
snapshot persistence or cross-request revalidation infrastructure.

The adapter verifies proof bytes, request/organization/nonce/time binding,
page ordinals, page lengths, strictly increasing UTF-8 keys, member bytes,
the full ordered digest and exact same-org typed relationship endpoints.
Truncated/reordered/duplicate/mixed/failed pages, wrong nonce, malformed wire,
NON_ATOMIC/UNKNOWN input or transport exception discard **all** acquired members.
Only a target-free UNKNOWN envelope escapes; no smaller count or partial set.
One scalar JSON RPC result avoids treating PostgREST's set-returning row cap
as a population bound. Real hosted HTTP/PostgREST behavior is **not evaluated**.
Response/statement/memory/resource limits are not a license to return partial
members. Capacity beyond this first slice is unqualified; failures remain UNKNOWN.

Denied eligibility returns precisely S2 `HUB_ACCESS_DENIED_V1`, mode TENANT,
state ACCESS_DENIED. No organization, target, reason, existence, count, page
or source-dependent detail. The adapter validates this distinct closed envelope.
Successful empty inventory has `inventory_complete=true`, zero members and
an atomic inventory snapshot, but **evaluation UNKNOWN, global acquisition
PARTIAL_ACQUISITION and exposure HOLD**. No complete SCOPE_V1 assurance
manifest or positive axis is asserted by this component.

## Predicate → test

`PG` below means `apps/dashboard/tests/postgres-m16/ta003-s3a-tenant-inventory.test.ts`;
`contract` means `apps/dashboard/tests/ta003-s3a-contract.test.ts`.
The existing M16 workflow automatically includes the new PG file through
`tests/postgres-m16/*.test.ts`; Dashboard tests includes the new contract file.
No CI workflow or frozen historical harness horizon was changed.

| Predicate | Discriminating test / oracle |
|---|---|
| W-V1-01: no new authority/catalog/grants | contract static: one CREATE FUNCTION/one service grant, historical migration diff; PG full prior catalog/ACL/default/member equality |
| W-V1-02: exactly one tenant | PG all eleven kinds + relation; valid populated/empty foreign organization IDs paired with original actor both return identical denied envelope |
| W-V1-03/11: explicit admitted reads, original routes remain rejected | master 37-ID inventory; new binding allowlist; S2 frozen-boundary and S4 suites unchanged |
| W-V1-04: SQL authorization, no app filter fallback | actual service_role RPC calls use M16 eligibility; no target-org selector or unbound table transport |
| W-V1-05: forged/revoked/expired principal | PG wrong organization/actor/epoch, stale epoch and expired session; suspended user denied; concurrent suspension commits before reader eligibility resolves |
| W-V1-06: exact identity/version/endpoints | PG 11 kinds, relationship/state/creating-decision IDs, typed source/target, foreign IDs excluded; adapter rechecks endpoint membership |
| W-V1-07: atomic explicit as-of | PG RC acquisition; repeatable-read transaction rejects GV005; backdated objects AND relation commit while reader blocked; result must be complete old or complete new set, never torn |
| W-V1-07: equal timestamps not a shared snapshot | PG subsequent independent call at identical coordinates observes new rows/different PG snapshot; original pages immutable after a later insertion |
| W-V1-07: current eligibility before release | PG data SELECT blocked under table lock, DB clock passes exp, reader returns only denial after release |
| W-V1-08: no partial population/count | contract middle/last page missing, partial page, duplicate/reordered member, digest corruption, replay/wrong-org proof, NON_ATOMIC/UNKNOWN wire, exception; PG truncates actual wire |
| W-V1-08: complete empty ≠ green | PG and contract: empty complete identity inventory, evaluation UNKNOWN/acquisition partial/exposure HOLD; failure envelope has no subjects/count |
| W-V1-08: denial does not leak | PG populated foreign vs empty foreign vs absent actor vs revoked/expired all identical; contract rejects denial with extra count |
| W-V1-11: private helpers stay private | PG helper service-role EXECUTE false; anon/authenticated 42501; exact new RPC ACL; malicious pg_temp domains cannot alter execution |
| Historical migrations intact | preflight baseline 134 historical paths; contract git diff against exact base; verify/handoff repeat the safety guard |

## Validation and retained limits

Preflight PASS. Existing PG17 binaries and workspace lockfile dependencies used;
`npm ci --ignore-scripts --offline` prepared only this worktree.
Focused adapter/static tests: **4 PASS**; Hub package typecheck PASS.
PG17.11 + real pgvector: **8 subtests plus parent PASS** after one fixture-only
correction from nonexistent `inactive` to existing `suspended`. The failed first
attempt is retained, including the consequent absent-lock assertion in the
second revocation fixture; the writer now asserts success before lock probing.
No production migration/function change was needed for those failures.

Candidate integration: **33 S2/S4 package tests + 4 adapter/static tests +
9 reported PG tests PASS**, including the stronger object+relationship
cutoff race. The 9 reported PG tests include the parent test. Reuse those
results when their inputs remain unchanged; no repeated full local regression.
Local ignored logs: integration run `2f295cec-7e37-4665-80f9-d1ae74f04924`.

Final global typechecks, affected checks, build and four CI checks are recorded
below/on the published PR. Independent adversarial review remains pending.
No hosted access, TEST/PRD application, db push/link, deployment, UI, LLM,
real data, new canonical authority, S5 execution or merge. All prior HOLDs remain.

### Final local verification — PASS

Final runner `0d326214-090f-4031-ad12-814bed4b3f2f`, executed once:

| Check | Result | Local evidence |
|---|---|---|
| Global dashboard/scanner/graphos + canonical/governance-review/Hub typechecks | Six PASS | run logs `-0` through `-5` |
| New adapter/static contract suite | 4 PASS | log `-6` |
| PG17 S3A inventory, including exact ACL and cross-source cutoff race | 9 reported PASS (8 subtests + parent) | log `-7` |
| Existing M16 transactional eligibility regression | 33 PASS | log `-8` |
| Existing M16 read-projection ACL regression | 4 PASS | log `-9` |
| Isolated dashboard build | PASS, 43,185.8722 ms | `.artifacts/agent/ta003-s3a-build.{json,log}` |

Together with the unchanged S2/S4 integration suite, **83 reported selected
tests PASS**, including the PG parent. No repeat of the full local dashboard,
M15 or M16 suites; their four CI checks are the independent repository gates.
The earlier handoff's external annotation “46 Hub tests” was a transcription
error: the actual S2/S4 package log reports **33**. The integration total was
46 including adapter/static and PG tests; logs retain the exact evidence.

Build inherited no application credentials: environment allowlist, synthetic
keys/secret, `example.invalid`, telemetry disabled. No server or database
connection was started by the build. The existing multiple-lockfile warning
remains; no configuration change. Generated tracked `tsconfig.tsbuildinfo`
was restored; tested production/test source bytes remained unchanged.

Pre-publication check on explicit user resume confirmed all seven scoped files
present and intact, with the migration/RPC, adapter, PG tests and master retained.
`git diff --check` PASS. Final documentation-only result additions do not rerun
the passing tests. CI status and exact published HEAD will be attached to the
open PR; no merge, deployment or hosted application is authorized here.

### CI correction — 04/12/2026

The workflows did run on `d81c7f9`: typecheck and M15 succeeded; Dashboard
tests run `47240398506` and M16 run `47240398529` failed. The earlier zero-run
observation was superseded when GitHub registered these runs; it is not the
current blocker. Both failed runs have the same six assertion failures:
`SEC-01 successor inventory must match the exact owner-approved migration`.
M16 stopped in static acceptance **before PostgreSQL execution**. No RPC ACL,
isolation or snapshot failure was observed in these runs.

Cause: this PR added the authorized migration but omitted its exact admission
receipt in the closed canonical migration-chain validator. This is an S3A
integration omission, not a preexisting failure to excuse. Control execution
in a detached worktree at exact `main@3cbc41b8f4d81f660f18ee549b7b8868a88d72a5`
ran the same M16 static selection: **78 PASS, 0 fail**, 3,886.0011 ms.
No files were removed from the candidate to obtain that control result.

Correction: a separate `validateCanonicalChainWithTa003S3aSuccessor` delegates
the unchanged historical prefix to the unchanged SEC-01 validator and admits
exactly one new name/hash pair, pinned to the SQL first published at d81c7f9:

`20261203210000_ta003_s3a_tenant_subject_inventory_v1.sql`

`sha256_lf=dca6284fc54ef0127965c85615e4e9ac3ef95d4343833caf3d454b93aff3a6e9`

The 109-file immutable Git checkpoint, V4 fixture, all three previous receipts
and each older validator remain unchanged. This is candidate registration,
not security acceptance or hosted authorization. No broad append/suffix
exception, skip/filter or relaxed comparison was added. Five new tests prove
exact admission/CRLF parity and rejection of changed SQL in every receipt,
omission, duplication, rename, swapped order, unknown append, non-file/missing
content, historical mutation and regenerated/extended frozen manifest. They
also prove the unchanged SEC-01 validator still rejects a direct S3A append.

Focused correction result: **83 static tests PASS** (the same 78 plus five new
counterexamples) and global dashboard typecheck PASS, runner
`5908810a-1644-42a6-b224-d3389768bb89`. SQL/RPC, adapter, PG tests and workflows
are byte-for-byte unchanged from d81c7f9. Their passing local checks/build are
reused; the four CI gates must pass on the new published HEAD. No hosted
database operation, deployment or merge. Independent adversarial review
remains pending and S3 remains OPEN/NOT READY.

### CI correction follow-up — direct current-chain caller

On `ca692f1`, Dashboard tests/typecheck and M15 all succeeded. M16 run
`47332769492` passed static acceptance and executed the real PG17 core suite.
**All eight S3A subtests plus parent passed on PostgreSQL 17.12/pgvector**,
including exact ACL, shadow types, principal denials, pagination/cutoff race
and eligibility before release. SQL/RPC implementation remained unchanged.

The run's only ten failed tests were TA-002a-2 static hostile-append probes:
their positive control called the frozen SEC-01 validator directly with the
current 113-file inventory. The first correction had updated the current-chain
dispatcher but missed this direct caller. This is a distinct, now-identified
integration caller, not a failure of the new exact S3A admission rule.
Control on exact main3cbc41b: this same file **11 PASS**, 2,156.7409 ms.

The follow-up changes only its import and validator call to the current exact
S3A chain validator. **Every hostile SQL, expected rejection, test name and
assertion remains unchanged.** All eleven probes pass, alongside the migration
chain contract's mutation/unknown-append tests (focused runner
`09dea081-3809-413a-a860-a9be9111cc0d`). A repository search confirms remaining
direct old-validator calls are the intentional frozen-prefix unit tests or
the prefix delegation, not another live-directory caller. No SQL, RPC,
adapter, workflow, skip, assertion relaxation, database or deployment change.
The four CI results will be confirmed on the next published HEAD before handoff.

### Strict preservation of existing M16 test source — owner follow-up

Carlos subsequently required the full local M16 reproduction and no edits to
existing M16 tests. The latest revision therefore **restores
`ta-002a-2-legacy-rpc-static.test.ts` byte-for-byte to main3cbc41b**; all other
preexisting files under `tests/postgres-m16` remain unchanged as well. The only
new PG test file in the PR is the originally authorized S3A suite.

The correction now lives in the chain validator implementation, outside the
PG test directory. The historical SEC-01 body is retained as the pure frozen
validator. Its existing public entry point delegates a chain containing the
explicit registered S3A name to the strict S3A validator; all other inputs
retain the frozen path. The S3A validator still requires the exact full prefix,
one exact successor/name/hash, regular file/content and the unchanged V4
manifest. Current-directory admission remains unconditionally strict S3A.
Unknown append, mutated candidate/receipt, missing earlier receipts and
historical mutation remain rejected. No SQL or RPC change is necessary.

The original eleven M16 probes pass without source edits. The chain contract
and a new compatibility counterexample also pass, together with global
dashboard typecheck (runner `2371f7ae-7ace-460d-97cb-5d3328761a61`). No original
assertion or hostile payload was removed, skipped or weakened.

Full reproduction is running in a separate detached checkout at exact
`ca692f1f2b167780df585de83750a98a05b9fef6`, not in the corrected working tree:
83 static checks, all **137 core + 3 module-mock files = 140 PG files**, the
same partitions/flags as CI. Local PostgreSQL 17 uses the existing disposable
harness; file concurrency is capped at four for local resource control, with
each test's real concurrent-backend assertions unchanged. This is an explicit
diagnostic reproduction, not a claim of local PASS: all partitions are run
and their statuses/logs recorded in ignored `ca692f1-full-m16-report.json`.
No source in that checkout is edited. Final reproduction and new-HEAD CI
results will be attached to the PR/handoff after completion.
