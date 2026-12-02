# CI-002 — resultado da execução única por arquivo

Base sem alterações: `main@5b0944df62b68b9582e7cb296ba3d9ee16f95bdd`, após PR #114.

Comando: `npm test --workspace apps/dashboard`. Node 24.19.0 / Windows; dependências já instaladas no checkout pai, sem instalar nem alterar lockfiles. Início UTC: 2026-12-02T01:13:08.015Z; duração total: 83.608 s; exit 0.

Resultado: **2041 PASS / 0 FAIL / 5 SKIP preexistentes**, 151 arquivos; todas as etapas do script original concluídas, incluindo UI e m17-s0-legacy. Nenhuma alteração de teste, asserção, seleção, opt-in ou condição de skip.

Somente a apresentação do resultado foi instrumentada: NODE_OPTIONS selecionou um reporter JSON por eventos, sem alterar a suíte. O novo job usa o comando original sem essa instrumentação. Nenhum banco ou segredo configurado. test:postgres não foi executado.

Log bruto local: `.artifacts/agent/ci002-dashboard-baseline.log`; SHA-256: `ec839c215c3e559bd17d25ee52713b7b8366f195f909d9296be48ed3b3e04917`. Recibo: `.artifacts/agent/ci002-baseline-receipt.json`.

| Arquivo em apps/dashboard | PASS | FAIL | SKIP | Duração (ms) |
|---|---:|---:|---:|---:|
| `tests/agent-chain-service.test.ts` | 21 | 0 | 0 | 247.536 |
| `tests/agent-chain.test.ts` | 13 | 0 | 0 | 35.242 |
| `tests/agent-version-technical-profile-persistence-migration.test.ts` | 32 | 0 | 0 | 3652.315 |
| `tests/audit-v2-routes.test.ts` | 8 | 0 | 0 | 187.823 |
| `tests/audit-v2-source-contract.test.ts` | 4 | 0 | 0 | 902.319 |
| `tests/audit-v2-ui.test.ts` | 7 | 0 | 0 | 107.093 |
| `tests/auth-persistence-boundary.test.ts` | 7 | 0 | 0 | 634.534 |
| `tests/auth-persistence-transport.test.ts` | 11 | 0 | 0 | 735.145 |
| `tests/credential-epoch-issuance.test.ts` | 32 | 0 | 0 | 83.659 |
| `tests/credential-rotation-race.test.ts` | 22 | 0 | 0 | 3755.465 |
| `tests/cross-signal-orchestration.test.ts` | 20 | 0 | 0 | 114.348 |
| `tests/cross-signal-persistence-migration.test.ts` | 31 | 0 | 0 | 37.071 |
| `tests/cross-signal-persistence.test.ts` | 25 | 0 | 0 | 134.031 |
| `tests/cross-signal-read.test.ts` | 24 | 0 | 0 | 328.994 |
| `tests/decision-commands.test.ts` | 27 | 0 | 0 | 87.780 |
| `tests/decision-query-boundary.test.ts` | 6 | 0 | 0 | 474.519 |
| `tests/demo-polish.test.ts` | 4 | 0 | 0 | 75.169 |
| `tests/discovery-governance-input-persistence-domain.test.ts` | 15 | 0 | 0 | 486.040 |
| `tests/discovery-governance-input-persistence-migration.test.ts` | 22 | 0 | 0 | 34.690 |
| `tests/discovery-intake-migration.test.ts` | 24 | 0 | 0 | 34.097 |
| `tests/discovery-intake-persistence-domain.test.ts` | 4 | 0 | 0 | 418.986 |
| `tests/discovery-intake-service.test.ts` | 74 | 0 | 0 | 5493.393 |
| `tests/e1-auth-flow.test.ts` | 4 | 0 | 0 | 104.242 |
| `tests/execution-context-migration.test.ts` | 4 | 0 | 0 | 12.717 |
| `tests/execution-context-route.test.ts` | 4 | 0 | 0 | 270.960 |
| `tests/execution-context-service.test.ts` | 10 | 0 | 0 | 173.303 |
| `tests/field-decision-replay-authority.test.ts` | 14 | 0 | 0 | 922.997 |
| `tests/governance-persistence-boundary.test.ts` | 11 | 0 | 0 | 516.437 |
| `tests/governance-persistence-domain.test.ts` | 19 | 0 | 0 | 437.521 |
| `tests/governance-persistence-migration.test.ts` | 33 | 0 | 0 | 2835.665 |
| `tests/governance-workspace-queue-migration.test.ts` | 10 | 0 | 0 | 14.337 |
| `tests/governed-write-cutover.test.ts` | 64 | 0 | 0 | 2091.001 |
| `tests/graph-provider-boundary.test.ts` | 4 | 0 | 0 | 9.857 |
| `tests/intelligence-query.test.ts` | 18 | 0 | 0 | 90.060 |
| `tests/l14-authority-policy-contract.test.ts` | 10 | 0 | 0 | 240.177 |
| `tests/l14-business-context-assignment-contract.test.ts` | 7 | 0 | 0 | 229.190 |
| `tests/l14-control-applicability-contract.test.ts` | 6 | 0 | 0 | 328.232 |
| `tests/l14-control-assessment-contract.test.ts` | 6 | 0 | 0 | 316.637 |
| `tests/l14-control-definition-contract.test.ts` | 9 | 0 | 0 | 259.419 |
| `tests/l14-domain-registry-contract.test.ts` | 7 | 0 | 0 | 290.356 |
| `tests/l14-governance-party-contract.test.ts` | 7 | 0 | 0 | 286.756 |
| `tests/l14-policy-admission-contract.test.ts` | 7 | 0 | 0 | 235.616 |
| `tests/l14-policy-applicability-contract.test.ts` | 6 | 0 | 0 | 226.851 |
| `tests/l14-policy-store-contract.test.ts` | 4 | 0 | 0 | 32.559 |
| `tests/l14-policy-version-validation-contract.test.ts` | 6 | 0 | 0 | 213.113 |
| `tests/l14-read-projection-contract.test.ts` | 4 | 0 | 0 | 340.664 |
| `tests/l14-registry-framework-contract.test.ts` | 4 | 0 | 0 | 14.352 |
| `tests/l14-responsibility-assignment-contract.test.ts` | 7 | 0 | 0 | 210.277 |
| `tests/ledger-v2-read-adapter.test.ts` | 5 | 0 | 0 | 31.055 |
| `tests/ledger-v2-read-source-contract.test.ts` | 3 | 0 | 0 | 233.131 |
| `tests/ledger-v2-source-contract.test.ts` | 3 | 0 | 0 | 520.827 |
| `tests/ledger-v2-write-source-contract.test.ts` | 2 | 0 | 0 | 199.513 |
| `tests/legacy-authorization.test.ts` | 12 | 0 | 0 | 10.849 |
| `tests/legacy-control-api.test.ts` | 16 | 0 | 0 | 567.821 |
| `tests/legacy-control-source-contract.test.ts` | 4 | 0 | 0 | 10.981 |
| `tests/legacy-object-mapping.test.ts` | 14 | 0 | 0 | 181.948 |
| `tests/legacy-read-tenant-binding.test.ts` | 7 | 0 | 0 | 66.155 |
| `tests/lineage-support-migration.test.ts` | 5 | 0 | 0 | 10.910 |
| `tests/lineage-support-persistence.test.ts` | 4 | 0 | 0 | 56.677 |
| `tests/local-gpu-query-embedding-provider.test.ts` | 49 | 0 | 0 | 5104.683 |
| `tests/lx04-discovery-finops.test.ts` | 3 | 0 | 0 | 209.056 |
| `tests/lx04-finops-containment.test.ts` | 7 | 0 | 0 | 26.563 |
| `tests/lx07-agent-detail-ui.test.ts` | 1 | 0 | 0 | 133.233 |
| `tests/lx07-agent-detail.test.ts` | 5 | 0 | 0 | 373.867 |
| `tests/lx07-agent-registration-ui.test.ts` | 6 | 0 | 0 | 462.642 |
| `tests/lx07-discovery-oversight.test.ts` | 2 | 0 | 0 | 295.737 |
| `tests/lx07-graphos-ui.test.ts` | 1 | 0 | 0 | 609.827 |
| `tests/lx07-registry-ui.test.ts` | 2 | 0 | 0 | 155.169 |
| `tests/lx07-registry.test.ts` | 6 | 0 | 0 | 446.278 |
| `tests/lx07-remaining-consumers.test.ts` | 11 | 0 | 0 | 270.645 |
| `tests/m17-migration-chain-contract.test.ts` | 37 | 0 | 0 | 388.524 |
| `tests/m17-s0-authority-contract.test.ts` | 4 | 0 | 0 | 152.304 |
| `tests/m17-s0-legacy-compatibility.test.ts` | 11 | 0 | 0 | 532.085 |
| `tests/m17-s1-coding-memory.test.ts` | 3 | 0 | 0 | 27.239 |
| `tests/m17-s1-static-acceptance.test.ts` | 5 | 0 | 0 | 16.641 |
| `tests/m17-s2-static-acceptance.test.ts` | 5 | 0 | 0 | 182.288 |
| `tests/m17-s3-static-acceptance.test.ts` | 5 | 0 | 0 | 216.113 |
| `tests/m17-s4-static-acceptance.test.ts` | 4 | 0 | 0 | 175.767 |
| `tests/m17-s5-persistence.test.ts` | 5 | 0 | 0 | 339.820 |
| `tests/m17-s5-static-acceptance.test.ts` | 3 | 0 | 0 | 271.184 |
| `tests/m17-s6-acceptance-persistence.test.ts` | 5 | 0 | 0 | 331.059 |
| `tests/m17-s6-persistence.test.ts` | 4 | 0 | 0 | 335.253 |
| `tests/m17-s6-static-acceptance.test.ts` | 3 | 0 | 0 | 10.403 |
| `tests/m17-s7a-static-acceptance.test.ts` | 4 | 0 | 0 | 11.179 |
| `tests/m17-s7b-static-acceptance.test.ts` | 4 | 0 | 0 | 10.260 |
| `tests/m18-executive-model.test.ts` | 14 | 0 | 0 | 24.840 |
| `tests/m18-executive-ui.test.ts` | 14 | 0 | 0 | 387.160 |
| `tests/noncanonical-migration-roots-contract.test.ts` | 4 | 0 | 0 | 919.529 |
| `tests/object-candidate-reconciliation-continuity.test.ts` | 2 | 0 | 0 | 32.737 |
| `tests/openai-runtime-acceptance.test.ts` | 0 | 0 | 1 | 8.650 |
| `tests/openai-runtime-producer.test.ts` | 35 | 0 | 0 | 331.868 |
| `tests/operational-context-contract.test.ts` | 12 | 0 | 0 | 42.866 |
| `tests/operational-context-retrieval-adapter.test.ts` | 4 | 0 | 0 | 14.111 |
| `tests/operational-query-embedding.test.ts` | 5 | 0 | 0 | 11.695 |
| `tests/operator-invitation-cli.test.ts` | 5 | 0 | 0 | 1073.102 |
| `tests/operator-invitation-route.test.ts` | 5 | 0 | 0 | 493.750 |
| `tests/org-code-db-authoritative.test.ts` | 23 | 0 | 0 | 23.724 |
| `tests/otel-persistence-contract.test.ts` | 3 | 0 | 0 | 231.400 |
| `tests/otel-runtime-bridge.test.ts` | 5 | 0 | 0 | 24.265 |
| `tests/otel-span-adapter.test.ts` | 32 | 0 | 0 | 51.426 |
| `tests/passport-query.test.ts` | 83 | 0 | 0 | 5071.773 |
| `tests/passport-ui-route.test.ts` | 26 | 0 | 0 | 260.448 |
| `tests/pre-demo-discovery.test.ts` | 2 | 0 | 0 | 199.624 |
| `tests/pre-demo-hosted-runner.test.ts` | 3 | 0 | 0 | 51.083 |
| `tests/pre-demo-reads.test.ts` | 6 | 0 | 0 | 292.722 |
| `tests/pre-demo-ui.test.ts` | 12 | 0 | 0 | 929.109 |
| `tests/reconciliation-readiness.test.ts` | 8 | 0 | 0 | 8.658 |
| `tests/relationship-decision-to-truth-migration.test.ts` | 12 | 0 | 0 | 11.926 |
| `tests/relationship-resolution.test.ts` | 25 | 0 | 0 | 62.172 |
| `tests/review-subject-route.test.ts` | 2 | 0 | 0 | 7.457 |
| `tests/routes-governance-decision.test.ts` | 11 | 0 | 0 | 284.037 |
| `tests/routes-governance-workspace.test.ts` | 16 | 0 | 0 | 473.509 |
| `tests/routes-login.test.ts` | 4 | 0 | 0 | 395.595 |
| `tests/routes-signup.test.ts` | 4 | 0 | 0 | 348.997 |
| `tests/runtime-database.test.ts` | 8 | 0 | 4 | 14.114 |
| `tests/runtime-ingestion.test.ts` | 10 | 0 | 0 | 40.126 |
| `tests/runtime-persistence.test.ts` | 5 | 0 | 0 | 32.383 |
| `tests/sec01-workspace-acquisition.test.ts` | 39 | 0 | 0 | 361.793 |
| `tests/semantic-context-retrieval-adapter.test.ts` | 61 | 0 | 0 | 8238.450 |
| `tests/semantic-representation-persistence-migration.test.ts` | 25 | 0 | 0 | 26.041 |
| `tests/services-auth-login.test.ts` | 8 | 0 | 0 | 25.602 |
| `tests/services-auth-signup.test.ts` | 3 | 0 | 0 | 25.204 |
| `tests/session-authority-boundary.test.ts` | 3 | 0 | 0 | 36.438 |
| `tests/session-consumer-security.test.ts` | 48 | 0 | 0 | 1457.306 |
| `tests/sr1-numeric-horizon.test.ts` | 2 | 0 | 0 | 83.694 |
| `tests/sr2-dependency-manifest.test.ts` | 4 | 0 | 0 | 76.394 |
| `tests/sr2-m2-horizon.test.ts` | 4 | 0 | 0 | 71.897 |
| `tests/superseded-review-query.test.ts` | 4 | 0 | 0 | 375.604 |
| `tests/ta-002-c1-lx01.test.ts` | 9 | 0 | 0 | 190.780 |
| `tests/ta-002-c1-static.test.ts` | 4 | 0 | 0 | 621.545 |
| `tests/ta-002-c2-lx04.test.ts` | 4 | 0 | 0 | 48.114 |
| `tests/ta-002-c4-lx06.test.ts` | 6 | 0 | 0 | 73.475 |
| `tests/ta-002-c4-static.test.ts` | 2 | 0 | 0 | 759.805 |
| `tests/ta-002-c6-lx09.test.ts` | 3 | 0 | 0 | 65.792 |
| `tests/ta-002a-lx03-containment.test.ts` | 9 | 0 | 0 | 220.079 |
| `tests/ta-002a-talk-ui.test.ts` | 1 | 0 | 0 | 54.136 |
| `tests/talk-runtime-producer.test.ts` | 6 | 0 | 0 | 588.637 |
| `tests/technical-context-contract.test.ts` | 149 | 0 | 0 | 4443.289 |
| `tests/technical-context-retrieval-adapter.test.ts` | 33 | 0 | 0 | 46.745 |
| `tests/technical-context-scope.test.ts` | 13 | 0 | 0 | 30.806 |
| `tests/technical-fact-persistence.test.ts` | 12 | 0 | 0 | 178.593 |
| `tests/technical-field-migration.test.ts` | 12 | 0 | 0 | 12.254 |
| `tests/technical-profile-materialization.test.ts` | 5 | 0 | 0 | 170.863 |
| `tests/technical-query-embedding.test.ts` | 39 | 0 | 0 | 25.041 |
| `tests/ux001-read.test.ts` | 5 | 0 | 0 | 43.198 |
| `tests/ux001c-ui.test.tsx` | 2 | 0 | 0 | 142.444 |
| `tests/ux001d-graph-layout.test.ts` | 2 | 0 | 0 | 34.407 |
| `tests/verified-governance-principal.test.ts` | 102 | 0 | 0 | 809.034 |
| `tests/workspace-actions.test.ts` | 7 | 0 | 0 | 12.987 |
| `tests/workspace-commands.test.ts` | 17 | 0 | 0 | 98.353 |
| `tests/workspace-query.test.ts` | 10 | 0 | 0 | 248.371 |

Skips condicionais já existentes na base:

- `tests/openai-runtime-acceptance.test.ts`: M14.4 controlled REAL OpenAI -> hosted lab admission -> typed durable readback — Explicit real-acceptance opt-in required.
- `tests/runtime-database.test.ts`: PostgreSQL 16 AUXILIARY / NON-AUTHORITATIVE runtime validation.
- `tests/runtime-database.test.ts`: existing hosted fixture preserves all four UNKNOWN reasons.
- `tests/runtime-database.test.ts`: F01 regression: ended/source-observed unix-nano and duration survive the real JSON boundary at BIGINT scale.
- `tests/runtime-database.test.ts`: F02 regression: identical connection_id label across two tenants stays isolated, not merged.

Os cinco casos dependem de opt-in de aceitação real OpenAI/hosted ou banco runtime. A execução original os mantém condicionais; este delta não adiciona skips nem declara essas integrações validadas.
