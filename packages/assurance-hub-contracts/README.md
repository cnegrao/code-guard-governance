# Trust & Assurance Hub contracts — V1-S2

Pure TypeScript contracts and closed validators for the frozen
[Hub read contract](../../docs/trust-assurance/v1-hub-read-contract.md), especially
§§1–8 and 15, and its [JSON companion](../../docs/trust-assurance/v1-hub-read-contract.json).
No projection is executed here. No database, API, dashboard, UI, authentication,
permission, canonical fact or exposure approval is implemented.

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
