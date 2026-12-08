# TA-003-S3C B1 — temporal proof of every admission path

Date: 2026-12-07 (America/Sao_Paulo). Corrective scope authorized by Carlos in
the same PR #123/branch `ta-003-s3c-evidence-profiles`. Reviewed base/starting HEAD
`eba32ab183dbb740352f929f2ec29d4c40e74977`. Clean corrective preflight, 137 historical
migrations, informative 90-minute target; prior session/handoff/logs preserved.
Current session: `fe8a15b0-9fc6-4a5e-88fc-b60b693f07fb`. No wall-time substitution
for unavailable platform active-working time.

## Independent result and correction

Independent adversarial review supplied by Carlos: **FAIL with one BLOCKING**
finding at eba32ab. Own temporal proof was incorrectly allowed to stand in for
the proof of the membership-admitting junction. This let a late merge member
affect IDENTITY complete=true, and late PROFILE_/PROPOSAL_ evidence affect
EVIDENCE complete=true when there were no assertions. The earlier four green
checks and local tests do not erase the review FAIL or constitute review acceptance.

One new migration replaces only `hub_read_tenant_support_v1`, same signature,
postgres owner, VOLATILE SECURITY DEFINER, fixed pg_catalog/pg_temp, UTC/ISO and
5 s lock timeout. ACL remains `{postgres=X/postgres,service_role=X/postgres}`.
No canonical table, role, permission, policy/default, helper grant or M16/M17
rule changes. The original S3C migration and receipt are immutable. A new exact
name/LF-SHA256 successor delegates to that frozen prefix; no generic append.
Resolver is TA003_S3C_V2; the adapter fails closed on the unsafe V1 wire.

Every member now distinguishes own `temporal` proof from its admission
dependency, `admission.state`, and discloses the full immediate `admitted_by`
set. Both SQL and TypeScript independently construct the closed membership
graph, identify inventory roots, propagate UNKNOWN over every observed admitting
path and reject self-proved/unrooted admission. A proved alternative never masks
an unproved path. Every member with UNKNOWN admission prevents completeness of
its component. The original semantic dependencies are still checked separately.
All acquisition/proof/page/tenant errors still discard the whole response.

The merge proof compares the exact normalized set with the immutable original
decision's contributingCandidateIds, including order independence, unique string
IDs and existing two-member minimum. The declared set is returned as the exact
`contributing_candidate_ids_json` pin, not inferred from junctions. Declared
candidate references must resolve within the principal graph. An outside member
invalidates the set proof, its junction becomes UNKNOWN and its candidate has
UNKNOWN admission despite a PROVEN own immutable creation timestamp.

Source graph, admitted-by sets, UNKNOWN closure, pages, member/proof digests and
component states are all acquired in one plain SELECT / READ COMMITTED; principal
revalidation remains before/after. No table-reading resolver or independent RPC
composition, no timestamp substitution, no private receipt access, no latest/name
fallback, no green empty evaluation. Global complete=false/UNKNOWN/HOLD remains.

## Required regressions and component sweep

| Component | Fixture and result required by regression |
|---|---|
| IDENTITY | B1(a): two detached candidates declared by an immutable merge, unsorted declaration, no canonical roots for the candidates themselves: initial IDENTITY complete=true and proved merge. A third pre-existing candidate is added only via a late service_role merge-junction INSERT. Its own time remains PROVEN, admission becomes UNKNOWN, and IDENTITY complete=false. |
| EVIDENCE | B1(b): graph with no acquired assertions/evidence, EVIDENCE initially complete=true. A pre-existing evidence row is added only through a late proposal evidence junction. Zero assertions remain; own evidence time is PROVEN, admission UNKNOWN, EVIDENCE complete=false. |
| RECONCILIATION | Sweep: UNKNOWN owned junction/current review prevents component completeness. Valid immutable merge membership has proof; outside membership does not. |
| PROFILE | Sweep: current profile UNKNOWN propagates through application/proposal admission; component remains incomplete. Its junctions never receive proposal timestamps. |
| RUNS | Sweep: UNKNOWN candidate/assertion admission reaches runs; mutable own run time remains unproved and component incomplete. |

The sweep asserts the exact five-component set with unknown-admission members,
then independently tries rehashed complete=true promotion for each component in
the adapter. IDENTITY also has a candidate with a proved decision path **and**
an unproved proposal path, proving that alternative-path existence is insufficient.
Additional mutations rewrite member admission plus component flags together,
with and without omitting the UNKNOWN parent; TypeScript must reject both.

Tests live in `apps/dashboard/tests/postgres-m16/ta003-s3c-evidence-profiles.test.ts`
under named B1(a), B1(b), B1 sweep cases. The original S3C checks are retained;
after testing original migration catalog safety, the harness applies the new
additive correction before using the current V2 adapter. Existing historical
M16 tests and source migrations are not rewritten. The new B1 static contract
also checks exact routine scope/ACL, single snapshot, closure CTEs and version;
three new exact-successor counterexamples cover prefix/correction edits,
omission/duplicate/reorder, unknown append, nonfile/missing bytes and regenerated
historical fixtures.

## Verification record

Focused candidate: global dashboard/Hub typechecks PASS; **4 adapter/static tests
PASS**; **16 PG17 tests reported PASS** (15 subtests + parent), no skip, including
the two blocking regressions and the five-component sweep. Logs:
`.artifacts/agent/9c7b7b14-e19b-4d76-97ae-35a7b85ddc48-{0,1,2,3}.log`.
Disposable PG17 cluster stopped/removed.

Integration PASS: scanner, graphos, canonical and governance-review typechecks;
Hub package S2/S4 33 tests, chain 52, S3A static 4, S3B static 2, M17 authority 4
and static 33. Logs:
`.artifacts/agent/9a63bd1e-cf59-41a5-ab0a-2c246e15f5cc-{0..9}.log`.
Together with focused dashboard/Hub checks, all six global typechecks passed.

Final PASS (one invocation): dashboard typecheck; S3C/B1 adapter/static 4;
PG S3A/B/C 37 (9+12+16), including the combined rehashed admission/component
forgeries and omitted UNKNOWN-parent mutation; M16 transactional eligibility 33;
read-projection ACL 4; legacy RPC static probes 11. No failures or skips. Logs:
`.artifacts/agent/b64bfbcc-292d-4e0c-8c4a-d58717f1ee40-{0..5}.log`.
Across the selected integration/final checks, **217 distinct tests reported
PASS**, counting PG parent tests once. Earlier unchanged focused evidence is
reused, not counted twice. Temporary PG17 clusters stopped/removed.

Isolated dashboard build PASS, exit 0, **43.238 s**;
`.artifacts/agent/ta003-s3c-b1-build.{json,log}`. Only whitelisted OS environment
and synthetic credentials/example.invalid were supplied. No inherited
application credentials or hosted access. Published S3C LF-SHA256 remains
`c4819ec4c69d0922ffc6b3b5bfa4453864b64abd5cd1008520f28d1d14c98a5c`;
the one new correction is
`20261207190000_ta003_s3c_admission_paths_v2.sql`, LF-SHA256
`6627833ac72955655b4d46ab0b6412970ff0516e2cc620befa4e2b535a9943af`.
Historical migrations and diff --check passed. Final-HEAD CI URLs will be
recorded in the same PR body/handoff rather than a follow-up commit that
changes the verified HEAD. No independent PASS is inferred from these checks.

First runner invocation omitted the explicit reviewed-base flag and stopped
before recording/executing a test; the same preflight session was kept and the
base was pinned on verification/handoff. No test failure/skip was hidden, no
history was regenerated and no full-regression loop or review-of-review run was
performed. The independent eba32ab FAIL remains historical fact; no new independent
PASS is claimed by this correction's implementation checks.

No TEST/PRD/hosted, Supabase link/db push, deploy or merge. S3 OPEN/NOT READY,
S3D–H not started, all prior readiness/M18/TA-004/external-exposure HOLDs preserved.
