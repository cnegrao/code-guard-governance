# Trust & Assurance Hub contracts — V1-S2

Pure TypeScript contracts and closed validators for the frozen
[Hub read contract](../../docs/trust-assurance/v1-hub-read-contract.md), especially
§§1–8 and 15, and its [JSON companion](../../docs/trust-assurance/v1-hub-read-contract.json).
The default S2 entry point executes no projection. The S4 `./product` entry point
projects verified immutable PRODUCT metadata (see below). No database, API, dashboard, UI, authentication,
permission, canonical fact or exposure approval is implemented.

## S3 tenant components and snapshot-scoped completeness

`./tenant-inventory`, `./tenant-identity` and `./tenant-support` are separate trusted
server adapters. A verified ingress principal is revalidated in PostgreSQL before
and after each acquisition. service_role is transport only. Each RPC acquires
all internal pages with one plain SELECT under READ COMMITTED; independent RPCs
cannot establish a common atomic result. Inputs retain explicit UTC microseconds.

**Every complete/inventory_complete claim refers only to the returned
database_snapshot and the stated component/coordinates.** It never covers future
commits with backdated times, the complete Hub manifest or a positive assessment.
The versioned server cutoff safety margin is 100 ms. Empty results keep UNKNOWN
evaluation and HOLD exposure. UUID principal fields are normalized to PostgreSQL
lowercase before session_binding framing and comparison.

S3C `readTenantSupport` separates `pages_complete=true` (all response pages were
validated for `pages_complete_for_database_snapshot`) from temporal completeness.
Its overall `complete=false`, `temporal.state=UNKNOWN` and
`TEMPORAL_PROOF_UNAVAILABLE` are fixed by DEC-TA-003-S3C-PROFILE-TEMPORAL. Per-record
and per-component temporal states are independent of acquisition, trust and
assessment. UNKNOWN temporal rows have **null effective_from/recorded_at** and
no proof_basis. They are authorized current-snapshot diagnostics, never as-of
facts. Original source authority and trust are preserved as metadata.

| Component / record | Temporal proof or limitation |
|---|---|
| Canonical identities/mappings | Existing immutable creation/decision records; exact mapping materialization operation and immutable outbox event |
| Evidence / assertions | Immutable rows' captured/observed and created/recorded times; original digest/version and assertion interval metadata preserved. Assertion run dependency has no admitted immutable temporal proof, so its component remains UNKNOWN. |
| Runs | Mutable acquisition_runs projection; private run receipts are not read. Temporal UNKNOWN and component complete=false, including empty. SUCCEEDED is never assurance; failed/partial source acquisition discards the result. |
| Reconciliation decisions / invocation / authorization | Immutable own row times and exact same-tenant subject/source lineage |
| Decision/assertion support junctions | PROVEN only when the exact normalized set matches the immutable owner's declared support set; otherwise UNKNOWN/null dates. Merge support without that proof stays UNKNOWN. |
| Review subjects | Mutable current projection: temporal UNKNOWN, never a reconstructed historical certification |
| Profile/proposal field junctions | No independent recorded membership: always UNKNOWN/null dates; component complete=false, even empty. Proposal timestamps are never substitutes. |
| Profile values / proposal / application | Current profile values remain temporal UNKNOWN. Immutable proposal/application rows retain their own times, without proving junction membership or upgrading profile completeness. |

No private receipt permission, helper grant, existing canonical table change,
authority, M16/M17 rule, API/UI or external exposure is introduced. Transport,
parse, page, unresolved/cross-tenant dependency or integrity failure discards all
records. See the [S3C contract](../../docs/trust-assurance/ta003-s3c-tenant-support-read-v1.md)
for the component proof inventory and remaining debt.

### S3C V2 admission-path correction (B1)

The independent review of eba32ab was FAIL with one blocking membership defect.
Own immutable row time does not prove that a junction admitted that row before
cutoff. The additive correction emits `TA003_S3C_V2`; this adapter rejects the
unsafe V1 wire. No existing migration/table or permission is changed.

Each member now has `admitted_by` (all immediate admitting record keys) and
`admission.state` (its temporal admission dependency). `temporal` still describes
the record's own source coordinates. A row may have own temporal PROVEN while
its admission is UNKNOWN/TEMPORAL_PROOF_UNAVAILABLE. Every observed admitting
path must be proved: an UNKNOWN path taints the member and all members it admits,
even if another path is proved. Unrooted members also have UNKNOWN admission.
Any such member prevents its component from claiming complete=true.

SQL and TypeScript independently rebuild the closed admission graph from exact
record metadata, rooted only at the exact canonical object/relationship inventory.
The adapter checks the complete `admitted_by` sets, propagates UNKNOWN itself and
rejects inconsistent member or component flags, even when digests are rehashed.
Merge junctions are proved only when their exact normalized set matches the
immutable decision's contributingCandidateIds (order-independent, unique, at
least two IDs). The readable metadata pin `contributing_candidate_ids_json` is
that original declared set, not a list inferred from the mutable junctions.
Declared candidate references must resolve in the same tenant graph.

This dedicated package follows the architecture index's Hub projection boundary.
`canonical-contracts` remains the source of the 11 kinds and 12 relationships;
Hub metadata is disposable and has no canonical authority. Keeping these schemas
outside that package avoids expanding its canonical surface. The only dashboard
file is a test discovery bridge into the existing CI suite. No workflow changed.

## Contracts

- `HubReadRequest`: exact mode, organization, typed subject, access context,
  manifest, projection version, effective/cutoff pair and immutable source vector.
- `HubScopeManifest`: SCOPE_V1 with fixed enumerable membership, framework pins,
  lawful full-edition proof when applicable, source connections, evidence pins,
  exclusions, acquisition state and limitations. This implementation selects the
  explicit enumerable-set option in §4; it does not implement rule execution.
- `HubProjection`: identity/version, original authority reference and source class,
  separate acquisition/authorization/dependency/assessment/axis/evaluation states,
  snapshot status, generated time, authorized drill-down, limitations and HOLD
  exposure. The closed state subset comes from §§3/7. Positive assessment,
  certification and exposure workflows are not invented in this slice.
- `HubAccessDenied`: target-free response with only type, mode and ACCESS_DENIED.
  A denied projection is rejected, including count zero or an absence assertion.
- `HubMeasure`: COUNT or PARTITIONED_COUNT only, bound to an exact reviewed
  definition/predicate, one axis and one population. Unknown measures are null.
- `HubPopulationAudit`: separate authorized exact identity/set proof, never a
  generic population scalar. Known UNKNOWN-category members remain in the
  disjoint union. Unknown/unacquired membership invalidates completeness.
- `HubCacheKey`, `HubDrilldownRef`, `HubExport`, `HubPresentation`: mode/scope/time/
  source/access isolation and allowlisted operations on every boundary. The
  validated cache-key object can be encoded or hashed by a future adapter;
  access is rechecked when validating a cached value.

All parser outputs are detached, deeply frozen plain data. Every nested object
and array rejects extra fields, getters and sparse arrays. Timestamps retain
microseconds and offsets as received; there is no JavaScript Date conversion or
implicit latest selector. Unknown versions/states fail closed; no renderer has a
green/compliant default. Restatements require supersedes and reason together.

## Trusted adapter boundary

`HubValidationContext` is an in-process server dependency. Never deserialize it
from a request or let callers supply its verified organization, access context,
definition registry or attestation functions. A tenant organization must match
this independently established context. Product validation uses a repository
access context with no tenant organization.

The future adapter must implement these checks with existing permissions:

- `authorize`: current eligible access to the full binding and exact target,
  separately for population audit; called again on release/cache/drill-down/export.
- `verifyManifest`: immutable content digest, reviewed fixed membership including
  NOT_APPLICABLE, authoritative full-framework enumeration and lawful source pins.
- `verifySnapshot`: consistent snapshot covering the exact mutable dependencies,
  both coordinates, resolver vector and completeness proof. An opaque token or
  matching timestamps cannot satisfy it by themselves.
- `verifyMeasure`: complete authorized population and sources, all predicate
  dependencies, exact count/partitions and ZERO_V1 preconditions. The reviewed
  definition registry is an independent allowlist; it must never admit hidden
  denominator definitions or totals spanning axes/KPIs/populations.
- `verifyAudit`: authorized member identities, selection/deduplication rules,
  source versions, predicate decisions and reproducible set digests. The local
  validator also checks exact disjoint union and rejects missing/changed members.

Callbacks must return exactly true. Failures are rejected with one generic error
that does not echo target content. There is no production implementation of
these callbacks in S2. Tests use synthetic stubs and are contract evidence only;
principal forgery/revocation, real DB snapshot and source acquisition remain S3/
S5 obligations. The 40 frozen read categories keep their original classes and
dispositions; classifying a read never upgrades an app-filtered or absent read.

## D-V1-08 serialization

Use `serializeHubProjection` / `serializeHubExport` at future release boundaries.
Only closed count values and matching closed renderers/operations are accepted.
Extra aliases at any nesting level are rejected, even when their names do not
match a denominator blacklist. No known_population, arithmetic expression,
cross-axis/KPI total, ratio, percentage, score or historical KPI result envelope
is part of the schema. Generic output has only an opaque authorized audit ref.
The separate audit proof has identities and digests, without a denominator scalar.
Authorized people may count accessible identities outside this Hub contract, as
the frozen ADR explicitly allows.

## Verification and predicate map

Run `npm test --workspace @council/assurance-hub-contracts` and
`npm run typecheck --workspace @council/assurance-hub-contracts` with Node 24.
The same tests are discovered by `dashboard-tests` through the test-only bridge.

| Predicate | Positive and negative tests in `test/hub-contracts.test.mjs` |
| --- | --- |
| W-V1-01 | Frozen 11/12/16 and LF-normalized fingerprints; injected catalog/authority edits rejected |
| W-V1-02 | Both isolated modes across five boundaries; mixed/caller-selected org, missing manifest and tenant product-claim mutation rejected |
| W-V1-07 (contract) | Exact microsecond vector and snapshot; independent RPCs, absent times and forged/mismatched proof rejected |
| W-V1-08 | Reasoned UNKNOWN/null and bounded zero; partial/invalid/green/denied disclosure and revoked-release cases rejected |
| W-V1-09 | COUNT/closed partitions including known UNKNOWN; arbitrary aliases, hidden-total definitions, illegal operations and crossed axes/populations rejected |
| W-V1-10 | Separately authorized disjoint identity conservation; duplicates, omitted/changed/unknown members and embedded audit rejected |
| W-V1-11 (contract) | Exact 40 read classifications; unlisted, app-filtered, transport-only and absent source authority rejected |
| W-V1-17 | Required consumer-neutral independent metadata/HOLD; omitted metadata, M18/authority/permission and approval extensions rejected |

`frozen-boundary.json` pins the baseline canonical source files, Passport families,
Hub ADR/read contract and historical V0/E1 inputs. It detects changes and added
canonical source files. Its negative tests deliberately change fixture bytes;
they do not edit a canonical file. The fixture records the post-PR-117 base.

## V1-S4 PRODUCT projections

`@council/assurance-hub-contracts/product` exports `projectProductHub` and
`serializeProductHub`. Both are pure functions of acquired artifact bytes, an
explicit PRODUCT/null request with effective/cutoff/generated timestamps, and a
trusted in-process repository access context. The access callback has the same
trusted-adapter boundary as S2; S4 does not authenticate a user or grant access.
Denied access produces the target-free S2 envelope before source inspection.

`./product-repository` contains the separate read-only local Git/filesystem
adapter, `readProductRepository(root)`. It reads all 45 pins at
`selection_commit:path`, verifies selected blobs and LF-normalized SHA-256, and
reads HEAD plus the working copy. It executes no historical script, reads no
tenant source and has no network, shared cache or write path.
Under [DEC-TA-003-S4-PINS](../../GOVIA_MASTER.md#ta-003-s4--projeções-product-e-decisão-de-pins--02122026),
only the 17 admitted DATA JSON/MD files must also match HEAD and the working copy.
The three verifier scripts evolved in PR #93 are verified in history only.

Output contains a validated S2 `HubProjection`, a deeply frozen closed data
selection, and original pins/projection version. Missing/changed pins or
inconsistent S2/lineage yield null data, UNKNOWN/null documentary measures and
explicit reasons. The immutable repository vector is distinct from a mutable DB
snapshot; S4 does not claim a DB ATOMIC proof or customer assurance.

Data includes 38 S2 capabilities with exact evidence/mapping/framework/reference
joins, 109 evidence locators retaining original authority, seven editions/nine
bounded references, 42 claims with S2 ceilings and E1 access/use/correction,
separate gap/exposure populations, NOT_ASSERTED certification, eleven KPI
definitions, six award editions/25 frozen events, and the European reference
panel with unreviewed law/applicability UNKNOWN. Historical KPI results and
award criterion weights are not forwarded.

Documentary measures use separately versioned `S4.DOCUMENTARY.*` definitions and
S2 COUNT/PARTITIONED_COUNT contracts, each bound to one axis/population. They do
not execute the historical KPI catalogue. Fourteen exposure members are a known
subset of an open universe; there is no combined gap total. Audit references
are opaque S2 metadata; no audit endpoint or exposure permission is added.
`serializeProductHub` constructs fresh validated output from admitted inputs;
it does not accept edited result objects, renderer fields or arithmetic aliases.

The test-only dashboard bridge uses the existing CI workflows. The
[S4 evidence](../../docs/codex/evidence/2026-12-02-ta-003-s4-product-projections.md)
contains the predicate map, counts and full pin audit.

## S3E TENANT M16

The tenant-m16 export composes Passport/conflict with the S3A-D exact graph in
one database instruction; it makes one RPC and reuses the field parser in memory.
Every M16 component remains UNKNOWN/complete=false where own temporal admission
proof is absent; policy descriptors are unavailable without an as-of contract.
TECH/EXEC fields are always diagnostic, with post-effective decisions and states
marked (state recorded_at is the fallback when decided_at is absent).
See [the S3E contract](../../docs/trust-assurance/ta003-s3e-tenant-m16-read-v1.md).
