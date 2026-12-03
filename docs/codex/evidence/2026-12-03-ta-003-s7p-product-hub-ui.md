# TA-003-S7P — PRODUCT Hub API / UI internal candidate

Carlos authorized this slice, commit, push and one open PR without merge on
2026-12-03 (America/Sao_Paulo). Base `main@1da8cd59ecb2af5a86d3c14aa1c714d97c2df154`
contains PR #119. New worktree `.worktrees/ta-003-s7p-product-hub-ui`, branch
`ta-003-s7p-product-hub-ui`. Preflight PASS; informative active-work target 90
minutes. Platform-reported active working time unavailable; command durations
are recorded separately from wall-clock/approval waiting.

`DEC-TA-003-S7-SPLIT` is additive in GOVIA_MASTER.md. This is only PRODUCT S7P,
not completion of S7 or TA-003. S7 closes only after S7 TENANT. S5 tenant
execution and S6 qualified review remain visible HOLD/UNKNOWN with reasons.
The historical Hub contract, V0/E1, S2/S4 implementation and migrations are
unchanged. No database, hosted operation, deployment, LLM or browser was used.

## Routes for Claude's visual verification

The current dashboard session authenticates all routes. `/trust-assurance`
opens A. Every view also has a dedicated server-rendered route:

| View | Screen | Expected focus |
| --- | --- | --- |
| A | `/trust-assurance/overview` | Independent states, no aggregate compliance state |
| B | `/trust-assurance/capabilities` | 38 S2 ceilings, implementation/mapping/evidence axes |
| C | `/trust-assurance/evidence` | 109 historical references, original authority and locators |
| D | `/trust-assurance/frameworks` | Seven pinned editions, licensed/full population UNKNOWN |
| E | `/trust-assurance/references` | Nine bounded references and exact capability/framework links |
| F | `/trust-assurance/gaps` | Separate ASSURANCE_GAPS (61 OPEN) / PRESENTATION_EXPOSURE_GATES (14 known, open universe) |
| G | `/trust-assurance/claims` | 42 INELIGIBLE / INTERNAL_ONLY / PROHIBITED records, controlling ceiling and exact proposed wording |
| H | `/trust-assurance/certification` | NOT_ASSERTED with external-artifact requirement |
| I | `/trust-assurance/awards` | Six editions, 25 events, sources, precision/timezone and conflicting assertions |
| J | `/trust-assurance/kpi-definitions` | Eleven definitions, including six future TENANT definitions; no calculated results |
| K | `/trust-assurance/european-profile` | Reference panel; seven independent axes; operative law/applicability UNKNOWN |

Check the sidebar entry **Trust & Assurance**, permanent **Internal candidate —
not approved for demo or publication** banner and exposure HOLD on every page,
including denied/invalid/unavailable pages. Open record provenance/limitations
and the projection source-pin disclosure. Follow exact related-record links
and the GET form; return with **Full pinned view**. The
`CL-CERTIFICATION-01` drill-down must retain corrected mapping UNKNOWN.
Review the two F sections separately, award conflicts, no green conformity
state, and the S5/S6 notices. No visual acceptance is claimed by these tests.
Home, Passport, agent-chain review and graph code are unchanged; the sidebar
addition is the only shared presentation edit.

The same view slugs are available at
`GET /api/trust-assurance/[view]?mode=PRODUCT_ASSURANCE&organisation_id=null`.
Optional `record=<exact ID>` selects within that view. API requires both binding
selectors; page entry points bind PRODUCT/null internally when selectors are
omitted. Divergent or duplicate selectors, unknown query keys, caller timestamps,
arithmetic/renderer/export parameters and unknown views are rejected. No write,
export, population-audit or tenant endpoint is introduced.

## Read and presentation boundary

The server verifies the existing signed cookie before acquisition and at release;
the session organisation never selects product data or appears in the payload.
This is authenticated internal repository access, with no new governance
permission or tenant authorization claim. No DB eligibility/revocation lookup is
added; tenant DB freshness/authorization obligations remain outside S7P.
Middleware retains its existing login redirect; direct route authentication
failure uses the target-free ACCESS_DENIED envelope.

The S4 repository adapter verifies historical commit/blob/LF hashes for all 45
pins and additionally HEAD/working equality for the 17 DATA inputs, according to
DEC-TA-003-S4-PINS. The fixed historical effective/cutoff coordinate is
`2026-10-20T23:59:59Z`; generated_at is separate and never evidence currency.
The runtime expects the normal dashboard workspace cwd (`apps/dashboard`) and
readable local Git history. Missing packaged history or source data yields S4
UNKNOWN with explicit reasons; it never substitutes HEAD/latest or a fixture.
This candidate makes no deployment packaging/readiness assertion.

`lib/assurance-hub/presentation.ts` explicitly selects each view into display
records: named scalar/string-array fields, exact refs, limitations and Hub links.
Nested source objects are reconstructed by allowlist. No historical document
body, session/access context, historical KPI result, generic measure, partition
total or denominator scalar crosses the boundary. Unknown selection is null,
not an empty known result. Missing exact records remain reasoned UNKNOWN. There
is no arithmetic, scoring, progress-bar or compliance-color renderer.

The DTO retains source class, original authority/trust, pin blob/digest,
projection/version, separate times and acquisition/dependency/assessment/snapshot
states. S4's snapshot remains UNKNOWN: immutable repository metadata does not
prove an atomic mutable DB snapshot. Every record's displayed values share its
listed provenance and accessible limitations. Claims retain exact wording,
S2 ceiling/E1 correction and access/use, reviewer requirements, validity,
invalidation and exact evidence/mapping/gap links.

Historical exposure dependencies from contract §12/13 map to HOLD view paths;
their union covers all fourteen E1 inputs. F shows the fourteen historical
members separately from the 61 gaps. L04 package compatibility is a scope
expansion, L05 SAFE is narrow, and LX08 states the separate principal/EMPTY/
missing/UNKNOWN/payload conditions. These labels do not undo accepted TA-002
containment or assert current global containment/exposure approval. Ambient
navigation, demo and exports still require independent acceptance.

## Verification and predicates

**109 selected tests PASS, including 16 new tests**. Integration run
`1abb9319-a09e-4917-9a18-91d7fc456714`, logs `-0` through `-5`, respectively:
6 S7P SSR, 12 pre-demo/navigation, 10 S7P API, 21 S2, 12 S4, 48 existing session
consumer security. They are automatically discovered by the existing dashboard
CI script; only the new SSR suite uses an appended script without the
react-server condition, following existing test conventions. No workflow or
existing test selection was removed.

| Predicate | API / rendered-page evidence |
| --- | --- |
| W-V1-02 | Real signed-cookie verification; absent/forged/expired session denied before acquisition; recheck on release; PRODUCT/null on all eleven views; different authenticated session org cannot change claims; mixed/duplicate modes/org/selectors rejected on API and SSR; exact links preserve binding |
| W-V1-08 | Target-free denial, pin/source failure UNKNOWN/null with reasons on every view; no empty/zero inference or absence on unavailable exact ID; rendered alerts/HOLD and UNKNOWN remain visible |
| W-V1-09 | All API views inspected for forbidden payload keys/scalars, numerical percentages and session/raw-body fields; nested arbitrary aliases injected into projection objects are dropped; arithmetic/render parameters rejected; every rendered page inspected for denominator fields, percentages, progress and green styles |
| W-V1-12 | All 38 ceilings / 42 claims retained; exact wording, S2 source, effective ceiling, access/use, reviewers and correction rendered; missing S2 cannot fall back to S1; S4 negative lineage/ceiling cases reused in integration |
| W-V1-13 | Separate 61 OPEN S2 and 14 known open-universe E1 sections in API and HTML; no combined total; L04 expansion not a member |
| W-V1-14 | NOT_ASSERTED in API/HTML, required independently authenticated artifact basis visible; no positive assertion route or inference; failed pack remains UNKNOWN |
| W-V1-16 | All fourteen inputs mapped to reasoned HOLD view paths and pinned refs; narrow L05 and LX08 boundaries; permanent internal-candidate/HOLD banner and S5/S6 pending notices on all screens/failures |
| W-V1-15/19 | Separate European unknown axes, award source assertions/conflicts and UNKNOWN eligibility, eleven definitions with no computed value; source pins/limitations accessible |

**Six final typechecks PASS** (run `f0e5ef21-9c2f-47dc-9eab-fb74da31fe2e`, logs
`-0` through `-5`): dashboard global, scanner global, graphos package global,
canonical-contracts, governance-review, assurance-hub-contracts.

**Full dashboard build PASS**, 43.970 seconds, isolated synthetic environment,
`https://example.invalid`, inherited application credentials excluded. Log and
timing `.artifacts/agent/ta003-s7p-build.{log,json}`. Existing multiple-lockfile
workspace-root warning retained; no config change. Generated tracked incremental
cache is excluded from delivery.

**Compiled-build HTTP check PASS**, 32.587 seconds, synthetic cookie/local server
only, stopped after the check. Eight observations: existing unauthenticated
middleware login redirect (307); real API overview/claims/gaps (200/KNOWN/null
org/HOLD, exact 42 claims / separate 61 and 14); TENANT request rejected (400);
compiled SSR overview/claims/European profile (200, candidate banner/HOLD,
expected states). No raw pack/progress output. Logs/receipt:
`.artifacts/agent/ta003-s7p-http.{log,json}`. This proves local HTTP behavior,
not visual acceptance or hosted reachability.

Attempts retained: initial API tests/global dashboard types PASS; first SSR
assertion incorrectly matched digits in provenance hashes, then a separate
assertion counted seven historical execution-status DEFINITION_ONLY strings in
addition to eleven state fields. Both assertions were scoped to the intended
presentation; all six SSR tests then passed in integration. The first build
compiled but typechecking required narrowing the S2 snapshot union before
reading reason_codes; corrected build passed. Standalone global typecheck then
found the heterogeneous rejected-query fixture list needed an explicit Record
type (tests are omitted by Next build); corrected type-only fixture passed all
six final checks. No repeated failure without new diagnosis, full-regression
loop or second review. Passing integration/build evidence is reused after
type-only/guard refinements that preserve the S4 UNKNOWN execution path.

One local delta review applied React/server serialization, accessibility,
request isolation and unchanged historical-boundary checks. No new dependencies.
Browser/Claude review pending. Four independent CI checks will be recorded on
the exact published PR HEAD: `dashboard-typecheck`, `dashboard-tests`,
`postgres-regression`, `postgres17-security`. No PASS inferred from main, no
manual rerun/settings mutation and no local PostgreSQL operation. The GitHub
connector was unavailable at initialization; authorized Git/gh fallback is used
for publication and read-only CI inspection.

Preserved: TA-002 concluded only within its decision; S7/TA-003 unfinished,
S1B OPEN, S1C without global close, M17.5 OPEN, TA-004 BLOCKED, readiness/M18
HOLD, A4 BLOCKED, Talk BACKLOG/NOT_ACHIEVED, Voyage QUARANTINE, GOV-002 not
deployed and external exposure NO-GO. Delivery is an open PR without merge.
