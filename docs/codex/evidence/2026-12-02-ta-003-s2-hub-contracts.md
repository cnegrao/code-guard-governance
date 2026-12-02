# TA-003-S2 — shared Hub contracts

Date: 2026-12-02, America/Sao_Paulo. Executor: Codex. Owner: Carlos.
Base: `main@1daf4a02ffc7d62405d9056e5e6325c96542ec10` (PR #117 merged).
Branch: `ta-003-s2-hub-contracts`; new worktree under `.worktrees/`.
Authorization: [DEC-TA-003-SLICES](../../../GOVIA_MASTER.md#ta-003-s2--autorização-e-contratos-compartilhados-do-hub--02122026).
Only S2 implemented; commit/push/open PR requested, merge excluded.

## Result and architecture boundary

The dedicated pure [package](../../../packages/assurance-hub-contracts/README.md)
implements shared metadata types, closed validators and serialization boundaries.
The architecture index points to the Hub as a disposable projection layer. A
dedicated package keeps these noncanonical contracts out of the canonical API;
it reuses frozen kind/relationship definitions without changing their files.
There is no dashboard/UI dependency. A test-only dashboard bridge makes the new
suite run in the existing `dashboard-tests` CI check without changing a workflow.

Scope includes identity/version, PRODUCT/TENANT binding, immutable explicit-set
SCOPE_V1, original authority/source class, exact version vector, independent
states, explicit effective/cutoff/generated coordinates, snapshot status, access
rechecked drill-down/cache/export refs, limitations and HOLD exposure. Generic
counts carry no denominator or arithmetic operator. Their review-pinned
definition, axis and population prevent arbitrary composition. Authorized audit
identities remain a separate exact disjoint-union proof.

Trusted callbacks are interfaces for future authorized adapters, not production
read implementations. No principal authentication, DB authorization/snapshot,
count evaluation, real population acquisition or projection execution is proved
by synthetic contract fixtures. W-V1-07/11 evidence is contract-only. The package
does not upgrade a read class, create a permission or grant exposure.

## Predicate → test

All cases are in [hub-contracts.test.mjs](../../../packages/assurance-hub-contracts/test/hub-contracts.test.mjs).
The named positive and negative tests are separate Node test cases.

| Predicate | Positive case | Negative case |
| --- | --- | --- |
| W-V1-01 | `W-V1-01 positive`: 11/12/16 and baseline fingerprints | `W-V1-01 negative`: injected canonical/authority/permission file delta |
| W-V1-02 | `W-V1-02 positive`: five isolated request/result/cache/drill-down/export boundaries | `W-V1-02 negative`: mode/org mixtures, absent manifest, caller-selected org and tenant product-claim mutation |
| W-V1-07 (contract) | `W-V1-07 positive`: microseconds, distinct coordinates, bound snapshot and UNKNOWN diagnostics | `W-V1-07 negative`: independent reads, missing time, vector mismatch, latest and unverified proof |
| W-V1-08 | `W-V1-08 positive`: reasoned UNKNOWN/null, fully evaluated zero without green | `W-V1-08 negative` and `negative denial`: partial/invalid states, zero without proof, target/existence/count disclosure and revoked releases |
| W-V1-09 | `W-V1-09 positive`: closed COUNT and PARTITIONED_COUNT, including known UNKNOWN category | Two `W-V1-09 negative` tests: arbitrary aliases at every nesting level, forbidden operations/renderers, hidden total definitions and crossed axes/populations/KPIs |
| W-V1-10 | `W-V1-10 positive`: separately authorized exact identity conservation | `W-V1-10 negative`: duplicates, missing/changed/unacquired members, denied proof or audit embedded in generic projection |
| W-V1-11 (contract) | `W-V1-11 positive`: all 40 frozen categories and dispositions | `W-V1-11 negative`: unlisted/app-filtered/absent reads and transport as authority |
| W-V1-17 | `W-V1-17 positive`: neutral metadata, independent states, preserved HOLD | `W-V1-17 negative`: missing fields, M18/Normative Intelligence/authority/permission or approval extension |

Additional positive/negative SCOPE_V1 tests check deep immutability, detached
vectors, typed relationship subjects, duplicate/conflicting versions, source
orgs and full-framework enumeration proof. The adversarial JSON test rejects
array aliases, accessors, sparse arrays, prototypes, symbols and invalid integers;
adapter exceptions become a target-free generic error. The read catalog is
frozen at runtime. Static fingerprint tests normalize only CRLF to LF and retain
the immutable baseline; negative tests mutate memory, not canonical files.

## Verification

Preflight passed on exact post-#117 base/branch, 134 historical migration paths
pinned. Informative active-work target: 60 minutes; platform working time unavailable.

| Phase | Command/selection | Result |
| --- | --- | --- |
| Focused | `verify.mjs --profile focused --script packages/assurance-hub-contracts:typecheck --script packages/assurance-hub-contracts:test` | PASS, 21/21 tests |
| Integration | `verify.mjs --profile integration --script packages/canonical-contracts:test --test apps/dashboard/tests/ta003-s2-hub-contracts.test.ts` | PASS, 263/263 canonical tests and the same 21/21 via CI discovery bridge |
| Final | Root typecheck scripts for dashboard/scanner/graphos; canonical-contracts and governance-review typechecks | PASS, all five; Hub typecheck reused with unchanged implementation |

One delta review tightened array allowlists, froze read classifications and
normalized adapter exceptions; only affected focused checks were repeated.
No repeated full-regression or review-of-review loop. Test/typecheck inputs were
unchanged by subsequent README/master/evidence documentation.

Local logs: `.artifacts/agent/281b1f17-54d0-456f-b6cd-bbf4a475348c-{0,1}.log`
(Hub), `d56d74c3-944d-47e2-afb0-2b4f655e257f-{0,1}.log` (integration),
`cbfc23ae-c9bf-410e-905e-8d2d796cb841-{0..4}.log` (global typechecks).
Session/checkpoints and append-only verification events are in `.artifacts/agent`.

**Build PASS:** `npm run build --workspace apps/dashboard`, 73.627 seconds,
including compilation, lint/type validation, page data/static generation and
trace collection. Local log `.artifacts/agent/ta003-s2-build-v2.log`; structured
result `ta003-s2-build-v2.json`. Isolated wrapper passed only system variables
plus synthetic build configuration (`https://example.invalid`, synthetic keys
and JWT secret); inherited credentials were excluded. No real database or hosted
application was contacted. Next's existing multiple-lockfile/workspace-root
warning remains; no configuration change was needed.

Attempts: sandbox initially blocked a Node child process (EPERM), resolved by
authorized escalation. First actual build compiled and typechecked, then failed
at page-data import because the synthetic environment omitted server variable
`SUPABASE_URL`. Reading `lib/db.ts` established the new hypothesis: provide both
server names SUPABASE_URL/SUPABASE_ANON_KEY alongside the public synthetic names.
Only the ignored wrapper/environment changed, and the next build passed. First
log retained as `ta003-s2-build.log`; no product change or repeated same-failure
loop. The generated tracked tsbuildinfo is restored before commit.

CI evidence belongs to the exact published PR HEAD and is reported on that PR;
no result is inferred from a previous main or PR candidate. Required checks:
`dashboard-typecheck`, `dashboard-tests`, `postgres-regression`,
`postgres17-security`. No workflow or repository setting is changed.

## Preserved limits

No database execution (including local), migration, RPC/API, functional UI,
hosted application mutation, deploy or projection execution. The four existing
remote CI workflows may run their independent disposable PostgreSQL gates; that
does not authorize an application/hosted database operation by this executor.
Hub MD/JSON/ADR and historical V0/E1 files are byte-preserved. No canonical kind,
relationship, family, trust state, permission or authority is introduced.
TA-002 closure remains bounded by DEC-TA-002-CLOSE; M17.5 OPEN, S1B OPEN, S1C
without global close, TA-004 BLOCKED, readiness/M18 HOLD, A4 BLOCKED, Talk
BACKLOG/NOT_ACHIEVED and external exposure NO-GO remain. No later slice started.
