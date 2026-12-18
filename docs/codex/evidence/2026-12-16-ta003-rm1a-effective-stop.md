# EV-RM-1a — conflito da dimensão efetiva da admissão

Data: 16/12/2026. Base/HEAD `c40f5af372a6a5200a890a23088ac6cdaaadf04b`;
branch `ta-003-rm-1a`. **STOP antes de gerar/aplicar migration RM-1a.**
O conflito 001 está resolvido por DEC-TA-003-RM1A-LEDGER-HEAD; este é outro conflito.

## Passo 0 entregue

[Inventário das 24 fontes](2026-12-16-ta003-rm1a-inventory.md), escrito antes de
qualquer migration. Catálogo efetivo após replay completo da cadeia mergeada no
harness PG17.11/pgvector 0.8.7 existente. Nenhum DELETE em fluxo real localizado;
capacidade técnica de DELETE não foi confundida com uso. UPDATE real em runs,
reviews e perfis; outbox permite atualização operacional sem worker de entrega
localizado. As quatro junctions de suporte de perfil/proposta permitem UPDATE
tecnicamente, mas o produto usa INSERT monotônico. Inventário inclui PKs, ACLs,
RLS, gatilhos/regras, tempos próprios, cardinalidades das gravações e obrigação
(e) sobre cortes passados das fontes mutáveis. Recibo bruto do catálogo SHA-256:
`0242d396f26243cca5a5c39af247633bbb40e1b04c050669e0fe170725db64e7`.

## CONFLICT-TA003-RM1A-002 — admissão depende também de effective_at

O MER do [ADR](../../architecture/ADR-GOVIA-TA003-HUB-READ-MODEL-v1.md#logical-model-3nf)
define NODE_ADMISSION com `(organisation_id,node_key,ledger_seq)` e estado/motivo,
sem coordenada efetiva. Seu read path resolve somente recorded_cutoff → hwm e
seleciona o último estado com ledger_seq ≤ hwm. As arestas também não possuem
intervalo efetivo. Já o oráculo constrói roots/links conforme **effective_at** e
depois propaga UNKNOWN em admission_edges/admission_unknown. Portanto o estado
de um mesmo nó compartilhado pode variar com effective_at, sem novo commit,
sem nova versão da evidência e sem mudar recorded_cutoff/hwm.

### Contraprova executada — RPC real e CTEs exatas

Harness descartável separado, cadeia mergeada completa; nenhuma migration nova,
nenhuma alteração no leitor, nenhum acesso hosted. Fixture derivada de
completeObjectFixture: AGENT já efetivo e AGENT_VERSION com decisão/mapping de
eficácia posterior. A mesma evidência E participa do suporte imutável do AGENT
e de suporte de perfil/proposta do AGENT_VERSION. Todas as linhas são inseridas
antes das leituras. Depois de ambos os cortes se tornarem passados, são feitas
duas leituras service_role da RPC original, com recorded_cutoff fixo.

| Coordenada / resultado | Corte A | Corte B |
|---|---|---|
| recorded_cutoff (igual) | 2026-12-16 12:43:13.737996-03 | 2026-12-16 12:43:13.737996-03 |
| effective_at | 2026-12-16 12:43:13.848025-03 | 2026-12-16 12:43:18.832105-03 |
| Início efetivo do segundo objeto | 2026-12-16 12:43:18.480520-03 | igual |
| Chave E | EVIDENCE:evidence-rm1a-effective-parent | igual |
| E.temporal.state | PROVEN | PROVEN |
| E.admission.state | **PROVEN** | **UNKNOWN** |
| Pais de admissão de E | DECISION_EVIDENCE, ASSERTION_EVIDENCE | anteriores + PROFILE_EVIDENCE, PROPOSAL_EVIDENCE |
| Envelope real | HUB_TENANT_SUPPORT_WIRE_V1 | HUB_TENANT_SUPPORT_WIRE_V1 |

Digest da evidência no envelope real, idêntico nos dois cortes:
`27e7c59b21bb543e5c105a4d199322018e9ccd29903622d3b55df4f1e9a8dcde`.
As CTEs nodes/admitted_nodes foram extraídas literalmente do corpo S3C mergeado
com RM-0 e confirmaram a mesma mudança de admissão. Nessa sonda owner, a sessão
usa timezone -03; a RPC usa UTC. Por isso os digests JSON das duas sondas diferem
entre si, mas cada um permanece idêntico entre seus cortes A/B. Isso não é uma
diferença de versão da evidência nem um novo defeito do leitor.

Nenhum DML entre as leituras. Hash de controle dos objetos/perfis e da evidência
alvo, antes/depois: `c30594d20794b9354b4f0b7253efb6e8778e9d88608b409f5fb72a8ba8f44a77`.
Não se alega que esse hash contenha todas as 24 tabelas; o código da contraprova
mostra que não há escrita de origem entre as consultas.

Recibo bruto versionável: [JSON](2026-12-16-ta003-rm1a-effective-witness.json),
SHA-256 `6cd3a27ab542f1089fac0d8df84e48b3382a95a145acc14e90e041f21b1d29eb`.
[Código reproduzível](2026-12-16-ta003-rm1a-effective-witness.ts): executado
originalmente de `.artifacts/agent/rm1a-effective-witness.ts`; a cópia documental
ajusta somente o caminho relativo dos imports. Log local:
`.artifacts/agent/rm1a-effective-witness.log`. Execução exit 0, todas as assertivas
da contraprova PASS; cluster parado e removido pelo próprio harness.

Reprodução, a partir da raiz desta worktree, com dependências e binários existentes:

```powershell
$env:M16_PG17_BIN='D:/code-guard-governance/out/pgvector-tooling-20261021/pg17-dev/pgsql/bin'
$env:PG_BIN=$env:M16_PG17_BIN
$env:TSX_TSCONFIG_PATH='apps/dashboard/tsconfig.json'
node --import tsx docs/codex/evidence/2026-12-16-ta003-rm1a-effective-witness.ts
```

### Implicação / decisão requerida

Com o mesmo nó e o mesmo hwm, o lookup prescrito do último NODE_ADMISSION retorna
um único estado para A e B; o oráculo exige dois. Filtrar apenas o nó E por seu
effective_from não resolve: E já era efetivo em ambos. A diferença vem de outro
caminho, que entra na população em B. Não é o desvio das fontes mutáveis já
reservado à obrigação (e): a contraprova não depende de UPDATE de origem e o
estado/tempo próprio da evidência permanece igual.

**Dono: arquiteto / Carlos.** É necessária uma decisão sobre como representar a
dimensão efetiva da admissão e das membership closures no MER, preservando o
contrato e a leitura pré-computada sem travessia. Representar fronteiras/intervalos
efetivos é uma opção a avaliar; não foi introduzida coluna, tabela, codificação em
reason_code ou exceção de recomputação por inferência. Não foi alterado o ADR
para resolver o conflito 002 sem autorização.

## Entrega parcial / limites

- DEC-TA-003-RM1A-LEDGER-HEAD registrada; MER/texto de append-only do ADR corrigidos
  conforme autorização. Testes de guardas do head ainda NOT_RUN: sem implementação.
- Passo 0 concluído e entregue. Contraprova temporal confirmada na RPC e nas CTEs.
- Nenhuma migration RM-1a gerada/aplicada. Há somente esboços ignorados de gerador
  em `.artifacts/agent/`, não executados, sem candidato SQL a validar/publicar.
- Model/triggers/backfill, diferencial do modelo (a), permutações (b), rollback (c),
  concorrência (d), custo baseline/com gatilho (f) e 4/4 CI: **NOT_RUN**.
  A contraprova é evidência de conflito, **não** PASS de aceite da RM-1a.
- Sem commit, push ou PR neste checkpoint; leitor e 141 migrations históricas
  intactos; sem hosted/TEST/deploy. Worktree original preservada.

Próxima ação única: decisão arquitetural de Carlos para
CONFLICT-TA003-RM1A-002, antes de gerar a migration sucessora.

## Resolução histórica do conflito 002

DEC-TA-003-RM1A-BITEMPORAL, decisão do arquiteto aprovada por Carlos em 16/12/2026,
resolveu este conflito pela opção B: sem NODE_ADMISSION, admissão na leitura por
conjuntos sobre grafo bitemporal, com hipótese de latência reservada à RM-1b.
ADR/MER corrigidos no candidato. Este STOP é histórico/resolvido; o status atual
está exclusivamente no master. O código documental da contraprova agora fixa
explicitamente o horizonte RM-0, para que a reprodução futura preserve a base
original mesmo após adicionar a migration RM-1a.
