# TA-003-S3C — evidence/assertions, runs, profile junctions and reconciliation

Date: 2026-12-07 (America/Sao_Paulo). One authorized S3C slice, new worktree and
branch `ta-003-s3c-evidence-profiles`, base
`3d728b4d482d0e76514f7dce7d2100a429aadd85` (main after PR #122).
The initial clean preflight records 136 historical migrations, session
`9e1de23c-98c4-4c10-9870-cf1610a506af`, 90-minute informative active-work target.
The original session/logs and [STOP witness](2026-12-07-ta003-s3c-stop.md) are
preserved across Carlos's explicit architectural resumption. Platform working
time is unavailable; approval/owner-wait wall time is not substituted for it.

## Final behavior and boundary

The master additively records EV-ADV-S3A PASS at 88c51e8/#121 (zero blocking,
three important addressed in S3B) and EV-ADV-S3B PASS at 7d83ac5/#122 (zero blocking,
zero important, five minor below). These are independent results supplied by
Carlos; the implementer does not claim independence. S3B is PASS and integrated.

The new S3C metadata graph and adapter acquire all internal pages in one plain
SELECT under READ COMMITTED, with current principal revalidation before/after.
Each same-tenant hop uses exact typed IDs; source payload bodies and counters are
not serialized. Source/proof/page failure discards all rows. The overall response
remains UNKNOWN/PARTIAL_ACQUISITION/HOLD. Empty never becomes green.

**DEC-TA-003-S3C-PROFILE-TEMPORAL:** complete page acquisition for database_snapshot
does not establish temporal membership. Profile field junctions always have
temporal UNKNOWN/TEMPORAL_PROOF_UNAVAILABLE, null effective_from/recorded_at and
component complete=false. Current profile values, runs and review subjects also
lack admitted immutable historical proof and are temporal UNKNOWN. Own immutable
evidence/assertion, decision/invocation/authorization, proposal/application and
creation/materialization pins retain explicit source coordinates where supported;
unpinned normalized support also stays UNKNOWN. No timestamp is borrowed from a
proposal to date a junction.

The [component contract](../../trust-assurance/ta003-s3c-tenant-support-read-v1.md)
contains the complete proof/UNKNOWN inventory, functions and exact signatures.
EVIDENCE remains component-incomplete when its assertion depends on a run without
temporal proof. RECONCILIATION remains component-incomplete when it depends on
mutable review state or support without an immutable declared-set proof. PROFILE
and RUNS never claim temporal completeness, including empty components. All
component complete assertions are scoped only to the enclosing database_snapshot.

No new authority/permission/kind/relation/family, existing canonical table change,
M16/M17 rule change, helper/table/default/policy grant, API/UI, S5 or M18 work.
No private discovery receipt access or machine actor substitution. Exactly one
new migration; historical migrations and prior pure guards/receipts/checkpoint
stay immutable. Only the exact S3C name/LF hash is admitted after the exact S3B
prefix. Unknown append, altered SQL/prefix, omission/duplicate/reorder, nonfile,
missing content or regenerated fixture fails closed.

## Function census and exact grants

All three RPCs are postgres-owned VOLATILE SECURITY DEFINER, search_path
pg_catalog,pg_temp, UTC, ISO/YMD, lock_timeout 5s. ACL on each is exactly
`{postgres=X/postgres,service_role=X/postgres}`: REVOKE ALL from
PUBLIC/anon/authenticated/service_role, then EXECUTE only to service_role.
service_role is transport, not authority. Private M16 eligibility remains private.

| Function | Delta / resolver |
|---|---|
| hub_read_tenant_support_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) | New S3C, TA003_S3C_V1 |
| hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) | Additive replacement, TA003_S3A_V2 |
| hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text) | Additive replacement, TA003_S3B_V2 |

Real-catalog tests compare all other routine bodies/config/ACLs and all relation,
default and role-membership privileges before/after the new migration.

## S3B minor corrections

| # | Final implementation | Direct evidence |
|---|---|---|
| 1 | mapping_count by mapping_id in the origin CTE, before temporal filtering | A second exact mapping event beyond cutoff makes S3B/S3C UNKNOWN |
| 2 | 55P03 before initial authorization denies; after initial authorization becomes UNKNOWN | Real lock waits and timeouts in all three RPCs; no rows/existence escape |
| 3 | S3A replacement emits TA003_S3A_V2; S3B replacement also versioned V2 | Live catalog RPC proofs and adapter resolver pins |
| 4 | UUID org/actor lowercase before transport/session framing/comparison | Uppercase principal accepted identically by live S3A/S3B/S3C; microsecond epoch framing preserved |
| 5 | Named component type, adapters, README and S3C contract explicitly scope complete to database_snapshot | Complete pages separated from temporal complete; false completeness promotions rejected |

## Predicate → test

Files below are under `apps/dashboard/tests`; PG tests run in the existing M16
owned disposable PG17 harness with real pgvector. No hosted connection accepted.

| Predicate | Test / assertion |
|---|---|
| W-V1-01 authority/grants/history | S3C PG `exact ACLs...`; `ta003-s3c-contract.test.ts` static; M17 frozen authority/static acceptance |
| W-V1-03/04 all listed hops | S3C PG graph includes 13 exercised record categories and closed metadata; component contract enumerates every own proof/UNKNOWN |
| W-V1-05 forged/revoked/expired | S3C PG `forged/revoked/expired principals...`; current credential epoch/actor/org mismatch, suspension and wrong isolation |
| W-V1-06 exact same-tenant joins | S3C PG `every new junction rejects...`: 17 attacks using real valid foreign IDs, including assertion-evidence, runs, profile/proposal/application, decision, invocation, auth and review; injected row write asserted |
| W-V1-07 single snapshot | S3C PG `single statement cutoff race...`: actual blocking observed with pg_stat_activity/pg_blocking_pids, coherent graph membership across all pages |
| W-V1-08 partial/empty/failure | S3C PG `partial acquisition...` plus closed adapter mutations; missing/duplicate/reordered pages, source failures and partial/failed/running runs discard all rows; empty UNKNOWN/HOLD |
| DEC temporal counterexample | S3C PG `DEC-TA-003-S3C-PROFILE-TEMPORAL...`: service_role inserts two junctions after old cutoff; exact current junctions returned UNKNOWN/null times, PROFILE/overall complete=false |
| DEC temporal other components | S3C PG `own immutable row times...`: own row proofs retained; runs/review and late unpinned decision/assertion support remain UNKNOWN |
| Release principal revalidation | S3C PG `S3C release revalidation...`: expiration while source read blocked returns only ACCESS_DENIED |
| False completeness/binding | Static adapter and PG rehashed proof mutations cannot promote profile/run temporal state, completeness, component or session binding |
| Minor fixes 1–4 | S3C PG named `minor 1`, `minor 2`, `minor 3/4` cases above |
| Exact successor only | Three S3C additions in `m17-migration-chain-contract.test.ts`; historical chain probes retained |

## Verification

Focused candidate: global dashboard and Hub typechecks PASS; new adapter/static
**3 PASS**; S3C real PG17 **12 reported PASS** (11 subtests + parent), with 17
foreign-ID attacks inside the junction test. Logs:
`27892fa1-e8a0-485d-bdee-60804382ca79-{0,1,2,3}.log`.
The PG command completed in 86.931 s and removed its disposable PostgreSQL 17.11
cluster. This supersedes the unsafe pre-decision preliminary result, not its
historical evidence.

Remaining integration/final/build results are recorded below when completed;
four independent CI checks will be recorded in the PR/handoff against the final
published HEAD, without a follow-up documentation commit that would move it.

**Final local result: PASS.** Six global typechecks (dashboard, Hub, scanner,
graphos, canonical-contracts and governance-review) passed. Inputs not changed
after their passing checks were reused. The final integration and regression
selections report **210 distinct selected tests PASS**, including PG parent
tests; earlier iterations/repeated selections are not added to that total.

| Selected check | Result | Log prefix / suffix |
|---|---|---|
| S2/S4 frozen Hub contracts | 33 PASS | `35a74824-5c2b-4c8d-9404-370b19303585-4.log` |
| Existing S3A/S3B adapter/static | 4 + 2 PASS | same runner `-5`, `-6` |
| Exact current migration chain | 49 PASS | final `a10cd5b4-234f-4d0c-866a-c03a52ea679d-2.log` |
| M17 authority / static acceptance | 4 + 33 PASS | integration `35a74824...-8`, `-9` |
| New S3C adapter/static | 3 PASS | final `a10cd5b4...-1` |
| PG17 S3A + S3B + S3C | 9 + 12 + 13 = 34 PASS | final `a10cd5b4...-3`, 92.693 s |
| M16 transactional eligibility | 33 PASS | final `a10cd5b4...-4` |
| M16 read ACL | 4 PASS | final `a10cd5b4...-5` |
| Unchanged legacy security/chain probes | 11 PASS | final `a10cd5b4...-6` |
| Isolated synthetic dashboard build | PASS, 50.377 s | `.artifacts/agent/ta003-s3c-build.{json,log}` |
| Whitespace / historical migration safety | PASS | diff --check and preflight/verification/handoff safety checks |

The final S3C suite adds the exact typed relationship origin: positive EXPOSES
state + a hostile valid same-organisation object decision substituted for its
creating decision. The latter returns UNKNOWN. This mirrors the existing S3A
family/type coherence check; it does not change any upstream rule. The full
dashboard/M15/M16 regression is left to the four independent CI jobs, with no
repeated full local regression. The build excluded inherited application
credentials and used only synthetic keys and example.invalid; no server or hosted
connection was started. The existing multiple-lockfile warning is unchanged.
Generated tracked tsbuildinfo is restored before commit.

The GitHub connector failed to initialize before any mutation; the already
authorized repository publication/CI observation uses gh as the fallback.

Attempts preserved: original STOP/fixtures as recorded in the STOP document;
first resumed temporal test's filter also selected the other owner's correctly
proved support. It was narrowed to the two actually changed owners with an exact
cardinality assertion, then passed. No assertion was removed/skipped, no historical
M16 test was weakened, and no full-regression loop was run. No independent
adversarial acceptance is claimed by these implementation tests.

**Debt:** “Prova temporal das junções de perfil exige recibo/coluna de gravação
própria; requer ADR e migration em tabela canônica; linhas históricas permanecem
UNKNOWN.” No such migration/permission change occurs here.
S3 OPEN/NOT READY; S3D–H not started, total composition reserved to S3G.
M17.5 OPEN, TA-004 blocked, all readiness/M18 HOLD, A4 BLOCKED and external
exposure NO-GO remain. No TEST/PRD/hosted/db push/link/deployment/merge.
One independent adversarial PASS/FAIL is required before merge.
