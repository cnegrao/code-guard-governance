# TA-003-S4 — immutable PRODUCT Hub projections

Date: 2026-12-02, America/Sao_Paulo. Executor: Codex. Owner: Carlos.
Base: `main@a5fd6fb07dfacfef41b60125d2bebe2700b7773f`, merge of PR #118.
Branch/worktree: `ta-003-s4-product-projections` under `.worktrees/`.
Only V1-S4 authorized; commit, push and open PR requested, merge excluded.

## Decision and pin audit

[DEC-TA-003-S4-PINS](../../../GOVIA_MASTER.md#ta-003-s4--projeções-product-e-decisão-de-pins--02122026)
records Claude's architecture decision with Carlos's approval. The initial STOP
compared current files with historical pins and found three evolved tools.
The approved rule verifies every pin at its original selection commit and
additionally requires equality in HEAD for DATA. The earlier current-file audit
is retained locally in `.artifacts/agent/s4-pin-audit.json`; those differences
are not historical corruption under the approved decision.

The [complete audit](2026-12-02-ta-003-s4-pin-audit.json) records all 45 selection
commits, expected/actual Git blobs and LF UTF-8 SHA-256 hashes: **45 historical
pins intact; 42 equal HEAD; three tools evolved in PR #93:**
`verify-e1.test.mjs`, `verify-s5.test.mjs`, `verify-v0.test.mjs`.
All 17 admitted DATA JSON/MD files match HEAD and historical pins. The code also
checks the working copy independently. Commit/path absence, blob mismatch or
digest mismatch fails closed. No pinned script executes as projection input.
No Hub contract or V0/E1 artifact was edited.

## Result and limits

The [existing Hub package](../../../packages/assurance-hub-contracts/README.md#v1-s4-product-projections)
has separate pure pin verification, closed data selection/projection functions,
and a read-only local Git/filesystem acquisition adapter. S2 schemas/default
entry point are unchanged. No dependency or canonical surface was added.

`projectProductHub` / `serializeProductHub` accept only PRODUCT/null and explicit
effective/cutoff/generated times. The trusted S2 repository access context is an
in-process dependency, not request authority. Denial returns the target-free S2
envelope before source inspection. S2 request/projection validators enforce
source classes, version pins and COUNT/PARTITIONED_COUNT contracts. Output is
detached and deeply frozen, with no cache. Invalid acquisition/lineage yields
UNKNOWN with reasons, null data and null measures; no failure becomes zero.

Capabilities use S2's 38 records and exact inventory/evidence/mapping versions.
Evidence retains original authority, locators/digests and historical execution,
CI, deployment and effectiveness limitations. Source payloads are not acquired.
Framework full populations remain UNKNOWN; nine bounded references do not prove
complete framework evaluation. The European panel separates the original OJ
edition from operative law and applicability, both UNKNOWN without review.

Claims retain exact wording, versions, all controlling S2 ceilings, E1
INTERNAL_ONLY/PROHIBITED overlay, reviewers, validity/invalidation and typed
gap/evidence/mapping/source references. Historical alignment candidates never
control. E1 makes CL-CERTIFICATION-01's ISO-specific mapping UNKNOWN without
rewriting S2. Certification and award outcomes stay NOT_ASSERTED. Injected
positive/expired/revoked artifact references are rejected as changed inputs;
external artifact admission/lifecycle evaluation is not implemented in S4.

Eleven KPI catalogue entries remain definitions. Six TENANT definitions are
product catalogue metadata only, with no tenant execution/data. Separate
`S4.DOCUMENTARY.*` measures describe frozen categorical registers, not
operational KPI results. Historical result envelopes, denominators, generic
totals, arithmetic, percentages/scores and award weights are not emitted.
Opaque audit references add no endpoint or permission.

Awards preserve exact edition/source joins, UNKNOWN eligibility, source issues,
date conflicts and published assertions, precision/timezones and frozen status.
Generated time cannot refresh deadlines or infer recurrence. All exposure is
HOLD/PROHIBITED. The immutable product vector is not a mutable DB snapshot or
tenant ATOMIC proof. No API, UI, export delivery, database, migration, RPC,
hosted application mutation or deployment is implemented.

## Predicate → test

Cases are in [product-projections.test.mjs](../../../packages/assurance-hub-contracts/test/product-projections.test.mjs),
discovered by the existing dashboard CI through a test-only bridge.

| Predicate | Test / evidence |
| --- | --- |
| DEC-TA-003-S4-PINS | `45 historical commit/blob/hash pins intact`: all 45 pins, 42 HEAD matches, exactly three evolved tools, all 17 DATA inputs |
| W-V1-12 | `positive: 38 S2 ceilings, 42 exact claims`: compare every ceiling/claim/wording, E1 use/access and scoped mapping correction |
| W-V1-12 negative | `five historical S1 candidates never control`: missing/inconsistent S2 or E1, incomplete ceilings, forged approval, missing mapping; no fallback |
| W-V1-13 | `historical 61 OPEN and 14 known open-universe`: exact separate sets/measures, L04 expansion not a member; reject duplicate/extra members |
| W-V1-14 PRODUCT | `certification stays NOT_ASSERTED`: no inference from proof; positive/expired/revoked/unverified artifact injection rejected |
| W-V1-15 PRODUCT | `original OJ reference panel`: seven independent axes, law/applicability UNKNOWN, sufficiency NOT_ASSESSED, external NOT_ASSERTED; no legal aggregate |
| W-V1-19 | `eleven COUNT/PARTITIONED_COUNT definitions`: definitions only; six editions/25 events, EAIF/APDSI/PNI conflicts and UNKNOWN/null dates; later generated time preserves frozen calendar |
| W-V1-02 reapplied | `real projections: PRODUCT/null only`: reject tenant mode/org/data/cache fields, deny before inspection, no shared cache |
| W-V1-08 reapplied | `source failures`: each DATA input missing/tampered; historical commit/blob/bytes unavailable or changed; duplicates/unlisted input, working-copy loss/tampering, CRLF equivalence; UNKNOWN/null |
| W-V1-08/12 | `exact typed joins`: duplicate evidence, wrong capability version/evidence/framework/edition; successful exact provenance traversal |
| W-V1-09 reapplied | `real serialization`: recursively inspect actual output for arithmetic fields/weights/denominators/totals; reject request aliases, arithmetic renderers, edited measure and mixed export |
| Version/provenance | `detached immutable output`: repeatability, explicit times, 45 pins/17 source versions, failed mutation and upstream data hashes preserved |

The 21 existing S2 cases also pass through their original CI bridge, including
frozen 11/12/16, no authority expansion, mode isolation, UNKNOWN/denial, closed
serialization, identity conservation and source-class boundaries.

## Projected documentary counts

| Population / axis | States (independent observations) |
| --- | --- |
| Claims: eligibility | INELIGIBLE 42 |
| Claims: record access | INTERNAL_ONLY 42 |
| Claims: affirmative use | PROHIBITED 42 |
| Claims: class | FACTUAL_CAPABILITY 34; EVIDENCE_BACKED_ALIGNMENT 5; READINESS_STATEMENT 1; EXTERNAL_CERTIFICATION 1; EXTERNAL_ATTESTATION 1 |
| Capability ceilings | FACTUAL_CAPABILITY_ONLY 34; NO_AFFIRMATIVE_CLAIM 4 |
| Capability proof | PROVEN 9; PARTIALLY_PROVEN 25; NOT_PROVEN 3; UNKNOWN 1 |
| Capability mappings | MAPPED 5; NOT_MAPPED 6; UNKNOWN 27 |
| ASSURANCE_GAPS | Historical S2 set: OPEN 61 |
| PRESENTATION_EXPOSURE_GATES | 14 known members; OPEN_UNIVERSE_NOT_EXHAUSTIVE; L04 compatibility expands L04 |
| KPI definitions | PRODUCT 5; TENANT catalogue metadata 6; all remain definitions |
| Awards | Six editions, 25 events; eligibility UNKNOWN for all six; readiness ELIGIBILITY_UNKNOWN 4 / SOURCE_PENDING 2 |
| Calendar frozen status | CLOSED 12; UNKNOWN 5; OPEN 1; FUTURE 7 at the historical cutoff |

Claims' state counts describe the same records on independent axes and are
never summed. Assurance gaps and exposure gates are separate populations, not
an exhaustive global issue inventory. No operational/customer assurance,
readiness, legal-compliance or certification result follows from these counts.

## Verification and handoff

Preflight passed on the exact base/branch with 134 historical migrations pinned.
Active-work target: 90 minutes, informative; platform active-time unavailable.
The original STOP resumed only after the explicit owner-approved pin decision.

Integration **PASS:** 12 S4 cases and 21 S2 cases through their dashboard bridges.
Hub typecheck **PASS**. Logs: `.artifacts/agent/918474a2-2cad-45a1-8220-c49134fdec24-0.log`
(typecheck), `f5e290d1-db33-4a01-8fbd-e97c50fd5bb1-{0,1}.log` (bridges).
Global typechecks **PASS**, one final invocation: dashboard, scanner, graphos,
canonical-contracts and governance-review. Logs:
`.artifacts/agent/7a513bca-ccfd-43ba-b568-d07e7d7e970d-{0..4}.log`.

Two distinct corrections are preserved in logs: the initial raw-body parser
incorrectly used S2 trimmed metadata-text constraints for full files; it now
preserves bytes and normalizes only the LF digest. Integration then found a
strict-ESM assignment exception expectation differed under tsx; Reflect.set false
plus unchanged content proves immutability in both runners. Neither failure
repeated without a new diagnosis. One delta review added separate HEAD and
working-copy equality. No review-of-review or full-regression loop.

Build **PASS:** `npm run build --workspace apps/dashboard`, 46.580 seconds,
including compilation, type validation and page generation. The isolated
wrapper used synthetic keys and `https://example.invalid`, excluded inherited
application credentials, and contacted no application/hosted database. Log and
structured timing: `.artifacts/agent/ta003-s4-build.{log,json}`. The existing
multiple-lockfile/root-inference warning is unchanged; no configuration edit.
Generated tracked tsbuildinfo is excluded from the candidate.

CI is checked on the exact published PR HEAD and reported on that PR/final
handoff; no success is inferred from main or an earlier PR. Required checks:
`dashboard-typecheck`, `dashboard-tests`, `postgres-regression`,
`postgres17-security`. No workflow/settings change or local PostgreSQL operation.
The GitHub connector failed initialization, so Git/gh provide the authorized
publication/check fallback. Passing source checks are reused after documentation
updates; no second full-regression/final invocation is performed.

Preserved: TA-002 closed only within DEC-TA-002-CLOSE; TA-003 overall unfinished,
S1B OPEN, S1C without global close, M17.5 OPEN, TA-004 BLOCKED, readiness/M18
HOLD, A4 BLOCKED, Talk BACKLOG/NOT_ACHIEVED, Voyage QUARANTINE, GOV-002 not
deployed, exposure NO-GO. No next slice started or merge authorized.
