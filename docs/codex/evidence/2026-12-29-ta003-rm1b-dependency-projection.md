# TA-003-RM-1b-dep — separate dependencies and complete closure

Local candidate, 2026-12-29. Architect decision approved by Carlos:
DEC-TA-003-RM1B-DEPENDENCY-PROJECTION. Resolves CONFLICT-TA003-RM1B-003;
the prior failed subject implementation remains preserved separately and is
not retried by this foundation slice.

Base `08fffa65cdc23c943ebda11cf5d3cf332a9cb6da`, branch `ta-003-rm-1b-dep`.
Migration `20261230010000_ta003_rm1b_dependency_projection_v1.sql`, SHA-256 LF
**353c9e289b470d9196ee4aa5154cdc16b0576433235e1a108fba65e890b0711d**,
registered as the exact successor of merged RM-1a. One new owner-private
append-only table, seven columns and seven constraints, three indexes, two ALWAYS guards,
three retained new private routines, two replaced private projection routines
and a dropped one-time set loader. All new/altered objects have COMMENT ON.
No new policies, app grants, source schema/index, organisation-reader change,
canonical catalogue, snapshot, hosted mutation or deployment.

The [closed 22-kind inventory](../../trust-assurance/ta003-rm1b-dependency-inventory-v1.md)
covers explicit S3C wire paths, semantic support and exact operation/event
hydration. `hub_rm_edge` remains the only admission relation. Dependencies do not
prove time, compute admission or populate source authority. Required source
versions rebind atomically with LIVE updates, after the original sorted head
locks and using the unchanged allocator. A source rollback after explicitly
draining deferred projection rolls back nodes, dependencies and ledger together.

## Criterion → measurement → test

| Criterion | Measurement / result | Test |
|---|---|---|
| Missing mapping parent closure | **29=29** current populated wire members | ta003-rm1b-dependency-projection.test.ts |
| Every S3C fixture subject | **104 exact set comparisons**, 16 fixture tests PASS; no differences | ta003-rm1b-dependency-s3c-all-fixtures.test.ts |
| Volume typical, 4,000 admitted keys | **13=13** | ta003-rm1b-dependency-volume.test.ts |
| Volume largest with mapping | **47=47** | Same independent volume verifier |
| Volume relationship | **47=47** | Same verifier; explicit USES_TOOL relation |
| After relationship valid_to | Version **29=29**, relationship **0=0** | Same verifier, exclusive endpoint |
| HWM105 counterexample | Original **31 nodes /39 admission edges**, both subject closures still equal after dependency backfill | ta003-rm1b-dependency-recording-frontier.test.ts |
| Legacy I2 | Missing reference rejected with **count=1**, no identifiers; relation/functions/head roll back | ta003-rm1b-dependency-legacy.test.ts |
| Admission separation | Admission edges byte-identical on install; a dependency-only self-loop leaves every positive wire member/admitted_by/admission byte and component unchanged | Updated projection test, integration PASS |
| Transaction atomicity | Explicit deferred drain followed by rollback leaves source projection/dependencies/ledger unchanged | Updated projection test, integration PASS |
| Private append-only/tenant binding | App SELECT/DML absent; RLS zero policies; UPDATE/DELETE/TRUNCATE and missing/foreign endpoint writes rejected | Projection test |
| Source/schema/reader preservation | Source DDL absent; original S3C definition and admission edge rows equal; no source index added | SQL/static/runtime checks |
| Receipt chain | Exact dependency successor; prior receipts unchanged; edit/omission/reorder/nonfile/unknown append rejection tests | Canonical chain tests |
| Typecheck and affected contract integration | PASS, including dashboard typecheck and S3A/B/C/B1/D allowances | Integration run1c7bc989-abf5-4e14-b2bb-6f2ac2466468 |
| Write cost | **All three profiles PASS**, one 18-sample matrix below | Cost acceptance, no repeated/tuned matrix |
| Final frozen-boundary checks | **33/33 PASS**, W-V1/S4 pins unchanged; **62/62 chain tests PASS**, including exact successor tamper guards | Final run c91591f3-e7c9-4bc1-87cc-9897bea6a755, once on committed candidate99744c6 |
| PR CI | Pending publication/checks at this checkpoint | No remote PASS claimed |

## Completeness method

Reference closure is computed from the preserved original S3C node/dependency
and admission definitions, independently of the new dependency relation.
The model first traverses physical membership plus upward stored admission and
forward stored dependency references, without time filtering. It then selects
current wire-member identities and applies the independent RM-1a source-owned
population rules at the requested coordinates. Every sorted member identity
must match; no missing/extra member tolerance.

These are the same units on both sides: current populated **wire members**.
Physical projection history and non-wire materialisation/event hydration nodes
are counted separately. They are not silently compared to the oracle's member
count. The 4k reference uses physical temporary source tables selected by exact
fixture identifiers independently of model reachability, avoiding the old
oracle's whole-tenant quadratic work. The model verifier restricts its temporal
diagnostic to the physical scope first. This offline verifier is not production
reader SQL and its duration is not latency acceptance.

[All-fixture sets](2026-12-29-ta003-rm1b-dependency-completeness.json),
[directed sets](2026-12-29-ta003-rm1b-dependency-directed.json),
[volume sets](2026-12-29-ta003-rm1b-dependency-volume.json),
[HWM105 baseline](2026-12-29-ta003-rm1b-dependency-recording-frontier-baseline.json),
[HWM105 closure](2026-12-29-ta003-rm1b-dependency-recording-frontier.json).

Harness attempts are retained: the first volume verifier timed out while
constructing its global diagnostic model before any comparison; restricting
that calculation to the physical scope then exposed an ambiguous node_key,
which was qualified. A static CHECK parser also expected an extra closing
parenthesis and was corrected. No production SQL or cost criterion changed in
those repairs. I2 and successful fixture/cost inputs were not regenerated to
accept a failure. Every owned PG17 cluster was stopped and removed.

## Single write-cost acceptance

Local PG17.11, same existing governed discovery4/discovery52/human workloads,
fresh organisations, alternating AB/BA/AB and medians of three. Baseline includes
the merged RM-1a projection; current adds only this dependency successor.
Track-functions=all and the original server-clock business boundary are retained.
Source-row deltas match across versions/repeats. No other test ran concurrently
with this matrix. Full timings and function-call profiles are in the
[18-sample raw receipt](2026-12-29-ta003-rm1b-dependency-cost-acceptance.json).

| Workload | Baseline median ms | Current median ms | Extra ms | Allowed extra ms | Result |
|---|---:|---:|---:|---:|---|
| Discovery 4 | 2,940.004 | 2,962.177 | +22.173 | 294.0004 | PASS |
| Discovery 52 | 39,854.297 | 39,594.310 | −259.987 | 3,985.4297 | PASS |
| Human decision | 72.374 | 120.756 | +48.382 | 50.000 | PASS |

Discovery ceiling is max(10% of baseline,250ms); human is the absolute +50ms
ceiling. The human margin is **1.618ms**, with no rounding/tolerance used for
acceptance. A negative observed discovery delta is not a claim of causal
speed-up or a production guarantee. This single matrix qualifies this exact
migration's local fixture cost only; it is never substituted for reader latency.

## Next slice

After final checks and the dependency PR, implement the one new subject reader
on stored edges/dependencies. Its typical/largest 4k/20k EXPLAIN shape gate must
precede latency; ≥1,000 touched rows for a closure around30 stops. Only then
measure median3 ≤300ms and ratio≤1.5, compare exact isolated-oracle bytes and
validate the subject adapter. No new subject implementation, form EXPLAIN,
reader latency, adapter or reader PR is claimed by this foundation evidence.
