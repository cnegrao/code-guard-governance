# TA-003-S3B — identity mappings, exact lookup and S3A A/B/C

Carlos authorized one S3B slice, commit/push and PR open without merge. Base:
`main@65048d9742f235d1fbab2e82a51e6783817d7d42` (PR #121). Worktree/branch:
`.worktrees/ta-003-s3b-identity-lookup` / `ta-003-s3b-identity-lookup`.
Date: 2026-12-04, America/Sao_Paulo. Informative active-work target: 90 minutes;
platform-reported active time unavailable. Original-worktree changes preserved.

Preflight PASS: 135 historical migrations across roots, baseline digest
`42f691bb354fa00e3478b40b8ca031aa3b406775b239544ed615bcff35033ea3`.
One new migration: `20261205010000_ta003_s3b_tenant_identity_lookup_v1.sql`.
Canonical chain 113 → 114 files. The frozen 109-file/V4 checkpoint, earlier receipts
and all historical migrations remain exact. The new successor validator pins only
the exact S3B name/hash and delegates its prefix to the unchanged S3A validator;
compatibility callers still reject arbitrary append.

The [implementation contract](../../trust-assurance/ta003-s3b-tenant-identity-read-v1.md)
contains exact signatures/ACLs, temporal provenance, snapshot completeness and failures.

## Predicate → test

PG predicates are subtests of `apps/dashboard/tests/postgres-m16/ta003-s3b-identity-lookup.test.ts`,
executed against real disposable PostgreSQL 17.11, real pgvector and full historical chain.

| Predicate | Test |
|---|---|
| R-IDENTITY exact source tuple, canonical target, explicit times/provenance, same-name identities distinct | `R-IDENTITY exact source tuples...`; 3 objects + 3 mappings, page_size=1 |
| R-LOOKUP exact org/kind/id; absent vs denied only for authorized principal; no name/case/legacy bridge | `R-LOOKUP exact org/kind/canonical ID...`; FOUND, absent, valid foreign ID, wrong-kind/name/uppercase controls |
| Forged/revoked/expired principals and valid IDs from another organisation | `forged/revoked/expired principals and valid cross-org IDs...`; both RPCs, exact denial |
| One READ COMMITTED statement, all internal pages, no torn object/mapping pair | `single-statement READ COMMITTED cutoff race...`; blocking observed using pg_blocking_pids |
| **A** uncommitted writer + near-read cutoff → UNKNOWN; completeness only for database_snapshot | `A: uncommitted writer...`; both guards; identical coordinates see different snapshot-scoped sets after commit |
| **A** explicit S3A/S3B completeness type/field bound to snapshot | S3A contract + `corrected S3A live adapter...`; fields equal snapshot.database_snapshot |
| **B** recomputed actor/iat/exp/epoch binding, rehashed altered proof → UNKNOWN | `B: adapter recomputes...` four real proof mutations; S3A tampered-proof contract case; offset/calendar/microsecond static cases |
| **C** real 55P03/GV005 → single denial, existing locked vs nonexistent organisation identical | `C: locked existing org and nonexistent org...`; both RPCs, real 5-second lock timeout and REPEATABLE READ |
| Partial/failed pages or missing mapping temporal provenance → whole UNKNOWN; empty never green | `partial/failed pages and missing temporal mapping provenance...` |
| Principal expires during blocked acquisition → no populated release | `release revalidation expires during identity materialization...` |
| Exact owner/config/ACL; historical M16/M17 routines and relation/default/member privileges unchanged | `exact owner/transport ACLs...` plus before/after catalog snapshots |
| No public/helper grant; historical migrations intact | `ta003-s3b-contract.test.ts` + live ACL subtest |
| Only exact successor; mutation/omission/duplicate/reorder/unknown append/fixture regeneration rejected | 3 S3B cases in `m17-migration-chain-contract.test.ts`, existing controls preserved |

## Local verification

| Check | Result | Runner/log |
|---|---|---|
| Preflight, base, clean branch, historical baseline | PASS | session `0301875e-5f35-4be2-9f25-720f14cd6499` |
| New PG17 S3B suite | **12 PASS**, no skip | `cc3f8294-f7a1-48cd-b919-79586fd1b54a-4.log`, 51.423 s |
| S3A adapter/static + S3B static/framing | **4 + 2 PASS** | same runner `-2`, `-3` |
| Migration chain and hostile counterexamples | **46 PASS** | `dc37b8aa-3917-409d-85cb-399bc65ca3a6-2.log` |
| Global dashboard/Hub typechecks | PASS | `cc3f8294...-0`, `-1` |
| Global scanner/graphos/canonical/governance-review typechecks | PASS | `017cd9d1-095a-4fe9-b2d5-29bf8461eeb9-0` through `-3` |
| Frozen S2/S4 Hub package contracts | **33 PASS** | same runner `-4` |
| M17 authority + affected static acceptance | **4 + 33 PASS** | same runner `-5`, `-6` |
| Existing S3A PG17 inventory regression | **9 PASS** | final runner `fa825224-71d8-4058-8c33-bd17f740b02c-0.log` |
| Existing M16 transactional eligibility | **33 PASS** | same final runner `-1` |
| Existing M16 read-projection ACL | **4 PASS** | same final runner `-2` |
| Unmodified legacy RPC security/chain probes | **11 PASS** | same final runner `-3` |
| Isolated dashboard build | PASS, **43.390 s** | `.artifacts/agent/ta003-s3b-build.{json,log}` |
| Git whitespace and historical migration scope | PASS | staged diff and preflight/verify/handoff safety guards |

Final regression ran once; **191 selected reported tests PASS** across the above
selections, including PG parent tests. Published four-check evidence for the exact
final HEAD is recorded in the PR and ignored handoff after CI finishes, avoiding a
documentation-only commit that would change that HEAD. Unchanged passing inputs are reused; full
dashboard/M15/M16 regression belongs to the independent CI gates, not repeated locally.
Build excluded inherited application credentials, used synthetic keys/secret and
example.invalid, disabled telemetry and started no server or database connection.
The existing multiple-lockfile warning remains; generated tracked tsbuildinfo was restored.

Attempts retained: preflight sandbox subprocess EPERM, then escalated local PASS;
first dashboard typecheck exposed TS7022 in a new fixture (annotated). First PG
run exposed rejected numeric-offset epochs and a fixture local clock mislabeled
UTC; its failed writer assertion also left a transaction open and caused secondary
lock timeouts. Calendar normalization, explicit UTC coordinates and rollback
cleanup corrected those causes. Failed log: `2ec8cd0e-700e-426c-aee8-264df811e0a7-1.log`.
A targeted rerun with that materially new hypothesis passed all 12 tests. No
historical M16 test or migration was edited and no assertion was skipped.

A/B/C are IMPLEMENTED / LOCAL PASS, pending independent acceptance and final CI.
Historical M16 RPCs still propagate GV005/55P03: known M16 debt, recorded
in GOVIA_MASTER, outside this slice. Only the two Hub RPCs are corrected here.

No TEST/PRD/hosted, supabase link/db push, deployment, real data, authority expansion,
M16/M17 rule change, S5 execution or tenant UI/API. PR remains open without merge
until one independent PASS/FAIL round under DEC-ADV-REVIEW. No independent acceptance
is asserted by the implementer. S3 OPEN/NOT READY; S3C–H not started here; M17.5 OPEN,
TA-004 blocked, all readiness/M18 HOLD, A4 BLOCKED and external exposure NO-GO remain.
