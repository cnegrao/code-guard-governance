# EV-RM-1a — DEC-ALLOCATOR implementada localmente / STOP no novo custo

**Checkpoint histórico: STOP resolvido por DEC-TA-003-RM1A-COST-CRITERION.** Carlos
aceitou as mesmas medianas com o teto de descoberta ≤+10% OU ≤+250 ms absolutos,
o que for maior; humano continua ≤+50 ms. Nenhuma medição foi repetida. Ver
[recibo de reclassificação](2026-12-22-ta003-rm1a-allocator-cost-approved.json) e
[entrega final](2026-12-22-ta003-rm1a-final.md). O FAIL e a parada abaixo descrevem
o checkpoint anterior, preservado como histórico.

Data: 22/12/2026. Branch ta-003-rm-1a; main/base c40f5af372a6a5200a890a23088ac6cdaaadf04b.
HEAD local 59a514c180830a2664a397475a689686702ad412 preserva o diagnóstico; WIP anterior
57d6f194fe77c010fa06292a08f5c9fc0d59f3a8 preserva o lote rejeitado. A correção atual
permanece **não commitada e não publicada** por falha de critério. PR #130 continua
em 9fd7d9fa16425014b94e9b8ee36872b99964b47a; seus quatro checks antigos não qualificam
este candidato. Nenhuma operação hosted, deploy ou merge.

## Decisão implementada

DEC-TA-003-RM1A-ALLOCATOR registrada no ADR e GOVIA_MASTER conforme decisão explícita
do arquiteto/Carlos. O código de alocação/projeção por linha volta ao de 9fd7d9f:
hub_rm_next_v1 por append direto de nó, aresta e membership no gatilho adiado.
Removidos a coleta de NEW, fila de eventos, buffers de projeção, estágio, views,
cópia final e flush de I1. PostgreSQL conserva os próprios eventos NEW adiados.

Para manter locks ordenados, um único controle temporário privado contém somente
organisation_id e um boolean de trava. As organizações são anotadas no corpo sem
travar head; no primeiro evento adiado todos os heads tocados são inicializados e
travados em ordem UUID. Não há payload ou linha de read model no controle. Owner
postgres, ACL privada e validação antes de acesso impedem objeto temporário plantado.
Depois de drain antecipado, tentar novo head menor retorna 40001 antes de adquirir
lock inverso. Corpo concorrente da mesma organização e commits de outra organização
continuam passando pelos testes de barreira reais.

I2 foi mantido literalmente: checagem legada por conjuntos antes do backfill, mesmos
predicados do guard LIVE; violações abortam atomicamente com contagens por regra,
sem expor IDs. I3/DEC-SOURCE-DELETE e pendência LGPD/restore continuam no ADR/MASTER.
MINORs preservados: relationship_id como PK do nó em LIVE/BACKFILL, no-op por digest,
TRUNCATE e UPDATE/DELETE de edge/member bloqueados, isolamento/ordem de locks.

Migration ainda não mergeada: 20261216010000_ta003_rm1a_s3c_bitemporal_graph_v1.sql.
SHA-256 LF **16d1c68b6ed528f9568d46135b4f9d89017831a137fabd7128ac8bc7ecbf39b9**; trava da cadeia atualizada localmente.
141 migrations históricas intactas. Leitor S3C instalado byte-idêntico.

A referência **~42 ms / 1.000 alocações em uma transação** foi fornecida/aceita pelo
arquiteto, com crescimento quadrático acima desse intervalo; não é um novo benchmark
de projeção completa. Justificativa aceita: descoberta é 14–158 RPCs em autocommit;
decisão humana escreve quatro fontes (oito posições contando arestas). Todo caminho
futuro de bulk write deve usar projeção por conjuntos, como a carga inicial.

## Guarda: máximo por transação

Probe exclusivo de testes instalado depois da migration/backfill, AFTER UPDATE de
head, ENABLE ALWAYS. Registra delta NEW.last_seq−OLD.last_seq, xid8, fixture e comando
em append; soma posições de **todas as organizações na mesma transação**. Assertiva
falha acima de 1.000 e exige observações não vazias. Não é enforcement de runtime nem
prova para volumes/fluxos externos aos fixtures. Futuras ampliações precisam da guarda
e da restrição de projeção por conjuntos.

Instrumentação fora do benchmark: os cenários de custo não contêm o probe. A guarda
roda automaticamente no M16 nos RPCs de produto e no wrapper S3C com todos os fixtures.
Rejeições/rollbacks não deixam registros de probe parcialmente confirmados.

| RPC coberto | Descoberta 4 | Descoberta 52 | Decisão humana |
|---|---:|---:|---:|
| open_run | 1 | 1 | — |
| admit_observation | 6 | 6 | — |
| admit_finding | 2 | 2 | — |
| create_subject | 1 | 1 | — |
| complete_run | 9 | **105** | — |
| record_authorized_reconciliation | — | — | **8** |

[Recibo por RPC](2026-12-22-ta003-rm1a-allocator-product_budget.json).
Todas as fixtures S3C com gravações, agrupadas pelo nome capturado (63 bytes do
application_name; casos somente de leitura não alocam):

| Fixture | Máximo de posições/tx | Transações observadas |
|---|---:|---:|
| single statement cutoff race: writer commit never tears canonic | 47 | 17 |
| B1(a): late merge member absent from immutable contributingCand | 13 | 22 |
| B1(b): late proposal-only evidence without assertions makes EVI | 7 | 33 |
| DEC-TA-003-S3C-PROFILE-TEMPORAL: post-cutoff junction counterex | 7 | 43 |
| S3C setup | 7 | 78 |
| every new junction rejects valid foreign evidence/assertion/run | 7 | 663 |
| minor 1: mapping uniqueness counts all origin rows BEFORE tempo | 7 | 17 |
| own immutable row times remain explicit; mutable runs/review an | 7 | 34 |
| partial acquisition and unsupported temporal profile/run states | 7 | 108 |
| relationship origin stays typed and exact; a valid same-org obj | 7 | 53 |

[Recibo completo](2026-12-22-ta003-rm1a-allocator-s3c_budget.json): máximo **47**, sem
violações. O teste de fronteira sintético separadamente executou 1.000 fontes e
confirmou 1.000 UPDATEs/posições, sem a antiga assertiva de bloco único.

## Aceite de custo — FAIL, sem repetição

Mesmo workload e fronteira de relógio do diagnóstico, extraídos para helper só de
testes: corpus/identidade fora do relógio, LOGIN real, RPCs e autocommits incluídos.
Ordem baseline/current alternada por repetição (AB/BA/AB), três amostras por perfil
e versão, track_functions=all em ambos; sem auto_explain. Censos antes/depois conferem
cardinalidades de fontes idênticas. Descoberta usa 14/158 RPCs (17/161 SQL com relógio
e extração do run); humano usa um CREATE_NEW, três SQL com relógio, sem materialização.
Cada amostra abre conexão física fria. São medianas por versão e razão dessas
medianas, exatamente o método declarado antes da execução; não se trocou para mediana
de razões pareadas depois de observar o resultado.

| Perfil | Baseline ms | Candidato ms | Acréscimo | Critério | Resultado |
|---|---:|---:|---:|---|---|
| discovery_4 | 1.576,515 | 1.741,521 | 165,006 ms / 10,467% | <=+10% | **FAIL / STOP** |
| discovery_52 | 18.929,910 | 20.085,737 | 1.155,827 ms / 6,106% | <=+10% | PASS |
| human_decision | 31,734 | 41,804 | 10,070 ms / 31,733% | <=+50 ms | PASS |

Em 4 chaves, teto 1.576,515×1,10 = **1.734,1665 ms**; observado 1.741,521 ms,
excesso de **7,3545 ms**. Nenhuma tolerância estatística/rounding foi presumida.
Os dois outros perfis passarem não remove a falha. [18 amostras do SQL final](2026-12-22-ta003-rm1a-allocator-cost.json).
O teste pai terminou FAIL exclusivamente no assert do novo custo; os dois clusters
foram encerrados/removidos. Não é erro de harness. Sem tuning ou nova matriz depois
do resultado; números antigos não são usados como prova deste candidato.

## Achado → commit → teste

Commit corretivo e publicação **PENDENTES pelo STOP**; todos os itens atuais estão
no working tree sobre 59a514c. SHA da migration não é um commit Git.

| Achado/decisão | Commit | Teste/resultado atual |
|---|---|---|
| DEC-ALLOCATOR, reversão de I1 | PENDENTE — STOP | ta003-rm1a-static: ausência de fila/stage/views/flush; revisão: 1.000 UPDATEs por linha, locks entre orgs em ordem e 40001 em drain inverso PASS |
| Budget por transação ≤1.000 | PENDENTE — STOP | write-budget: maior RPC 105; wrapper S3C: 47; assertiva automática nos dois PASS |
| I2 legado | PENDENTE — STOP | review: falha atômica com contagens 1/1/1 e carga válida depois PASS |
| I3 DELETE e pendência LGPD | PENDENTE — STOP | decisão no ADR/MASTER, guardas ALWAYS mantidas nas 24 fontes; pendência antes do primeiro cliente real preservada |
| MINOR PK/no-op/guardas/isolamento | PENDENTE — STOP | review e projection: PK relationship_id, digest estável, histórico/TRUNCATE e REPEATABLE READ/SERIALIZABLE 40001 PASS |
| Paridade de grafo/população | PENDENTE — STOP | S3C 151 comparações sem diferença + 38 casos dirigidos; HWM105 →31 nós/39 arestas PASS |
| Novo custo | PENDENTE — STOP | matriz única: 4 FAIL +10,4665%; 52 PASS +6,1058%; humano PASS +10,070 ms |

## Verificação e parada

Focused ccc11efa-a8a1-4e2c-8000-4f3540a36563: 4 estáticos + revisão 1 PASS.
Integration 97e6e900-9f43-48d6-8bbf-f3e5054c7cf2: budget produto 1, S3C 16,
projeção 10 e população 1 PASS. Total **29 testes PG e 4 estáticos PASS**, com os
recibos dirigidos [review](2026-12-22-ta003-rm1a-allocator-review.json),
[151 grafos](2026-12-22-ta003-rm1a-allocator-graphs.json),
[38 casos/projeção](2026-12-22-ta003-rm1a-allocator-projection.json) e
[HWM105](2026-12-22-ta003-rm1a-allocator-population.json).

Aceite 054259e0-9eb5-4a61-b887-99dd65c2dda2: **FAIL de critério**; não foi repetido.
Typecheck/final da cadeia completa, commit das correções atuais, push e novos quatro
checks **NOT_RUN após o STOP**. Não confundir os checks do PR antigo com qualificação
deste SQL. Sessão 5667b86c-7c48-47dd-b0f2-d9f0a09567be e anteriores preservadas;
alvo ativo de 90 min informativo, tempo ativo da plataforma indisponível, não usado
como motivo de parada. Nenhuma migration/código de lógica foi alterado após o gate.

Próxima ação única: decisão explícita de Carlos sobre o FAIL de 4 chaves antes de
qualquer otimização, repetição de medição ou publicação. Não mesclar o PR atual.
