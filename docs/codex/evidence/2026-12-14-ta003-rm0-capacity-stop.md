# EV-RM-0 — guarda de capacidade best-effort — 15/12/2026

**SUPERSEDIDO pela revisão adversarial B1.** Os PASS e orçamentos abaixo são
históricos: a pré-contagem temporal não cobria o trabalho inicial do pesado com
cutoff antigo. A correção em curso está em
[EV-RM-0-B1](2026-12-15-ta003-rm0-b1-org-only.md); não reutiliza a calibração nem
o recibo de capacidade anteriores como aceite da nova métrica por organização.

**Estado corrente: LOCAL PASS / pronto para PR e revisão adversarial.** Critério
limitado e 157 testes de integração PASS; três testes estáticos finais PASS;
typechecks do pacote e dashboard PASS. Uma matriz de desempenho (27 chamadas),
sem tuning/repetição. Total de 161 testes Node selecionados distintos incluindo
a matriz e os estáticos. CI remota pendente no checkpoint de publicação; os
quatro resultados serão comprovados no PR/HEAD final, sem merge/hosted/deploy.
Os STOPs descritos nas seções históricas não são o estado corrente.

## DEC-TA-003-RM0-BOUNDED-CAPACITY — critério corrente

O arquiteto corrigiu critério e técnica: <100 ms foi substituído por **medianas
de três em 1x, 5x e 20x do orçamento, todas ≤250 ms e razão T(20x)/T(1x) ≤1,5**.
Orçamentos medidos aceitos: **S3C 2.647; S3D/S3E 2.020 unidades**. O LIMIT global
budget+1 já interrompia o Append; nesta implementação autorizada cada um dos 54
ramos recebeu também LIMIT budget+1 explícito, mantendo o stop global. Nenhuma
fonte pode contribuir mais que budget+1 e o agregado deixa de solicitar linhas
assim que detecta o excesso. Statements pesados integralmente inalterados.
Uma implementação e uma matriz; se passar, diferenciais completos, integração
e PR/4 checks; se falhar, STOP com diagnóstico. O antigo STOP de 110,813 ms
abaixo é histórico e não constitui falha do critério corrente. Os recibos
anteriores permanecem preservados.

TA-003-RM-0, branch `ta-003-rm-0`, base `50b0901ed4fb4341ff6212918f53ad6907a8945d`
(origin/main conferido por fetch no início). Worktree isolada
`.worktrees/ta-003-rm-0`; checkout original com trabalho preexistente preservado.
Preflight PASS, 140 migrations históricas intactas. Alvo informativo de 90 minutos
ativos; tempo ativo da plataforma indisponível. Git é a fonte de estado.

## EV-RM-0-BOUNDED — matriz corrente PASS

Migration candidata atual: `20261215010000_ta003_rm0_tenant_capacity_guard_v1.sql`, SHA-256 LF
`d7ef01c12be9b3e02818136b3c7a166e8c941b1798502777f871dd3c0205f0e8`. O recibo anterior de SQL com limite
somente global fica histórico; o guard registra somente este hash atual.
Os 140 arquivos históricos e os três statements pesados não mudaram.

Uma execução local da nova matriz, run `c2132ff2-72dd-4fd1-b519-07ec8a99d52b`,
PG17.11 descartável, **27 chamadas** completas como service_role → wrapper
SECURITY DEFINER, sem warm-up, amostras descartadas ou nova tentativa. Cada
chamada usa backend novo; clock interno inclui autorização, planejamento/execução
da função, contagem e revalidação, excluindo spawn psql/rede HTTP/TS. Calibração
e EXPLAIN de apoio somente como owner e depois das amostras cronometradas.
Work_mem/configuração do harness preservados; VACUUM ANALYZE entre volumes.

Os múltiplos são nominais. O fixture admitido cresce em passos de 49 unidades
e começa em 173; usa-se o menor ponto **acima** de cada múltiplo do orçamento,
com excesso de no máximo 49 unidades. Exatamente no orçamento a guarda não deve
retornar capacidade. As cardinalidades reais abaixo evitam qualquer ambiguidade
sobre 1x/5x/20x e ficam todas ≥ ao múltiplo solicitado.

| Reader | Orçamento | Múltiplo | Unidades reais | Amostras (ms) | Mediana (ms) | Fontes não executadas |
| --- | ---: | ---: | ---: | --- | ---: | ---: |
| hub_read_tenant_fields_v1 | 2020 | 1x | 2035 | 26.638 / 26.881 / 26.975 | **26.881** | 9/54 |
| hub_read_tenant_m16_v1 | 2020 | 1x | 2035 | 28.852 / 27.402 / 52.381 | **28.852** | 9/54 |
| hub_read_tenant_support_v1 | 2647 | 1x | 2672 | 37.218 / 26.356 / 66.267 | **37.218** | 9/54 |
| hub_read_tenant_fields_v1 | 2020 | 5x | 10120 | 27.079 / 29.769 / 33.218 | **29.769** | 43/54 |
| hub_read_tenant_m16_v1 | 2020 | 5x | 10120 | 46.521 / 44.336 / 30.904 | **44.336** | 43/54 |
| hub_read_tenant_support_v1 | 2647 | 5x | 13256 | 55.234 / 25.739 / 28.135 | **28.135** | 43/54 |
| hub_read_tenant_fields_v1 | 2020 | 20x | 40402 | 32.543 / 25.639 / 39.169 | **32.543** | 50/54 |
| hub_read_tenant_m16_v1 | 2020 | 20x | 40402 | 26.002 / 26.627 / 26.986 | **26.627** | 50/54 |
| hub_read_tenant_support_v1 | 2647 | 20x | 52946 | 26.682 / 26.789 / 26.634 | **26.682** | 50/54 |

| Reader | T(20x)/T(1x) | ≤250 ms em todos os pontos | Razão ≤1,5 |
| --- | ---: | --- | --- |
| hub_read_tenant_support_v1 | 0.716911 | PASS | PASS |
| hub_read_tenant_fields_v1 | 1.210632 | PASS | PASS |
| hub_read_tenant_m16_v1 | 0.922882 | PASS | PASS |

EXPLAIN ANALYZE confirmou **55 Limit nodes** em todos os nove pontos: um em
cada fonte e um global. A agregação consumiu exatamente budget+1 (2.648/2.021);
nenhuma fonte produziu mais que budget+1. Em 20x, **50 de 54 fontes não foram
executadas**. O envelope é idêntico entre amostras/volumes e contém somente
type/snapshot/state/reason_codes, sem contagem nem orçamento.

[Recibo completo da matriz limitada](2026-12-15-ta003-rm0-bounded-matrix.json).
Dado o requisito de uma matriz local, o mesmo arquivo de medição foi movido,
sem alterar o código nem repetir amostras, para
`apps/dashboard/tests/benchmarks/ta003-rm0-bounded-capacity.test.ts` após o PASS.
Não integra os globs automáticos de regressão. A CI executa os diferenciais e
testes funcionais e confere a integridade do recibo local ligado ao SHA exato da
migration; não apresenta uma nova execução em outro host como essa medição.
Diferenciais completos/integração em execução neste checkpoint; CI ainda pendente.

## EV-RM-0-INTEGRATION — PASS corrente

**157 testes selecionados distintos PASS**, sem falhas/skips nas seleções aceitas:

| Seleção | Testes | Run/log local |
| --- | ---: | --- |
| Pacote assurance-hub-contracts | 33 | 1b1d07b2…-0 |
| S3C fixtures completos + diferencial main | 16 | 1b1d07b2…-1 |
| S3D fixtures completos + diferencial main | 10 | 1b1d07b2…-2 |
| S3E fixtures completos + diferencial main | 13 | b70245fb…-0 |
| RM-0 funcional/demo/negação | 5 | b70245fb…-1 |
| Contratos S3A–S3E | 14 | b70245fb…-2 |
| Contrato S3C B1 | 1 | b70245fb…-3 |
| UNKNOWN/forjas RM-0 | 6 | b70245fb…-4 |
| Cadeia fechada/hashes/ataques em memória | 59 | b70245fb…-5 |

Runs completos `1b1d07b2-5e21-448d-92c4-7ddf84e885a1` e
`b70245fb-6ca3-4398-a2ca-31506b7b6bf2`, logs em .artifacts/agent.
O único retry foi S3E após corrigir o comparador de snapshots, com causa e
[diagnóstico de campos](2026-12-15-ta003-rm0-s3e-harness-diagnostic.json) preservados.
Não houve retry/tuning da matriz limitada nem repetição de S3C/S3D já aprovados.

Demo com **exatamente 16 objetos**: payloads comparados byte a byte em snapshot
comum, sem mascarar campos. Chamada de produção real como service_role antes de
cada comparação privada. Metadados de catálogo completos (exceto os três corpos)
idênticos; ACLs, owner, proconfig, relações, defaults e memberships preservados.
Negação sob lock ACCESS EXCLUSIVE na primeira fonte: 12 chamadas retornam o
envelope exato, maior tempo 4.892 ms. Organização pequena separada
permanece WIRE enquanto a organização grande retorna capacidade. Adapter real
recebe o envelope de capacidade como UNKNOWN nas três leituras.

Nove chamadas funcionais em 56/112/224 chaves retornaram o envelope de capacidade
exatamente idêntico por reader, sem qualquer volume/tenant/orçamento na resposta.
Esses são asserts funcionais do envelope, não uma segunda matriz de aceite de
latência. As leituras admitidas imediatamente abaixo das constantes continuam
integrais: medianas S3C **480,197 ms** (2.623 unidades), S3D **472,472 ms** e S3E
**526,734 ms** (1.986 unidades). Nenhuma completude temporal foi promovida.
O detector S3E de 5.000 revisões passou em 27,706 ms, 30.360 shared hits e zero
temp writes. [Recibo funcional corrente](2026-12-15-ta003-rm0-functional.json).

### Identidades reais do candidato final

As únicas diferenças permitidas no diferencial são as cadeias derivadas do texto
da função: resolver_digest e prova que o contém; em S3E, fields.proof.digest,
base_proof_digest e a prova externa correspondente. Membership/state/member
digests permanecem idênticos. As cópias privadas consultam o mesmo resolver real
e partilham o mesmo snapshot para comparar **todos os bytes**, enquanto as
identidades reais antes/depois são verificadas separadamente abaixo.

| Reader | Main pg_get_functiondef SHA-256 | Candidato final |
| --- | --- | --- |
| S3C | `a4bb7b78c624c7cd617488c9cebd162c3c8b7def99191509cceab3c302b7c99d` | `232d378b3e79c7369a7067f337f294c73ef03eacbccea272047913e527a83720` |
| S3D | `8a22ecfb7bab0c395c7ff3b3d7517bdc344ee5ab277aecd4ffb5d8a3bb7f5b2b` | `af1f80b28c9cd1b0cff25aba43daf075eb5e054e71551c2acb50684cbf072ccf` |
| S3E | `0f6d4b2babc811bcdf196967307a11deb14610927ff8b17160d8c7a005cd741f` | `4316868705de4e62932aac5cd6087c4b106e679e5ee633ca3e4f114f6d25e7d2` |

Verificação final e publicação/CI ainda pendentes neste checkpoint.

### Verificação final concluída

Correção de harness após o primeiro commit/PR #129: o workflow Dashboard tests
executou 2.052 testes da seleção principal e encontrou somente cinco falhas nas
listas históricas de nomes de migrations de S3A/S3B/S3C/B1/S3D. A migration RM-0
ainda não rastreada não aparecia no `git diff` durante o primeiro check local;
no commit passou a aparecer e essas listas não tinham sua admissão explícita.
Corrigido cada teste para aceitar **somente o nome registrado** em
REGISTERED_TA003_RM0_CAPACITY; o guard canônico de nome+SHA e os ataques em
memória permanecem intactos. Não há exceção genérica de append, mudança na
migration, orçamento, runtime ou matriz. Validação focada pós-commit: **77
testes PASS** (contratos 14+B1 1+estáticos 3+cadeia 59), run
`88f3214c-8252-490d-be0d-ed326a3abcc9`. A CI do novo HEAD será o gate final;
não houve nova regressão completa local nem nova medição de desempenho.

Typecheck assurance-hub-contracts PASS em
`616e2f31-41f4-4e67-a09f-ed8181e175c4-0`; o compilador do dashboard encontrou
somente a inferência de `undefined` nos objetos heterogêneos de overrides do
fixture de negação. A anotação explícita `Record<string,string>[]` corrigiu o
tipo sem alterar runtime, dados, SQL ou testes PG já aprovados. Retomados apenas
os checks finais pendentes: dashboard typecheck e três estáticos PASS no run
`49276b06-6671-45f3-94d3-f8c1ee3ca8de`. Não houve nova matriz nem regressão PG.
`git diff --check` PASS. O guard de cadeia verifica nome/hash exatos da única
migration nova; as 140 históricas permanecem byte-idênticas à base. A seleção
local é focada/integrada, sem full regression repetida; os quatro workflows do
PR constituem o gate independente. Sem alteração de workflow, settings,
credenciais, banco hosted, deploy ou merge.

## DEC-TA-003-RM0-BEST-EFFORT — decisão do arquiteto aprovada por Carlos

Pré-contagem em statement separado **ACEITA como best-effort**. **NÃO integrar a
guarda ao statement pesado**, que permanece integralmente inalterado. A resposta
continua sendo adquirida no único statement existente, com as mesmas regras de
correção, evidência, isolamento e snapshot.

Resíduo conhecido: em READ COMMITTED, um commit entre pré-contagem e leitura pode
fazer a leitura enxergar mais linhas que o orçamento. Impacto somente de recurso
e latência. RM-1..RM-3 eliminarão esse resíduo ao migrar para o read model.
Backlog: **timeout no servidor da RPC (camada API/PostgREST)** como defesa
complementar; não implementado nesta fatia. O teste b exige <100 ms quando o
volume está acima do orçamento **no momento da pré-contagem**; concorrência não
é testada como garantia de capacidade.

Contraprova histórica em PG17.11, preservada em
`.artifacts/agent/rm0-snapshot-probe.{ts,json}`: em schema diagnóstico separado,
tabela base indexada por organização/recorded_at e função PL/pgSQL VOLATILE,
uma chamada contou **16**, passou pelo limiar ilustrativo **20**, aguardou em um
rendezvous advisory observado por pg_stat_activity e, após commit concorrente,
contou **10.016** no segundo SELECT. Mesmos filtros: recorded_at=2026-01-01,
cutoff=2026-02-01. O cluster foi removido. Não foi um benchmark Hub nem um
orçamento de produção. O mecanismo é descrito na
[documentação PG17 de volatilidade](https://www.postgresql.org/docs/17/xfunc-volatility.html)
e na [de isolamento](https://www.postgresql.org/docs/17/transaction-iso.html).
O STOP arquitetural inicial foi resolvido pela decisão best-effort de Carlos.

## Implementação e métrica

Migration NOVA `20261215010000_ta003_rm0_tenant_capacity_guard_v1.sql`, SHA-256 LF
`d7ef01c12be9b3e02818136b3c7a166e8c941b1798502777f871dd3c0205f0e8`, sucessora exata de S3E. Guard de cadeia
registra nome/hash e conserva todos os recibos históricos e validadores de
horizontes anteriores. Apenas três CREATE OR REPLACE: S3C support, S3D fields,
S3E m16. Nenhum helper, tabela, índice ou GRANT em migration. Owner, assinaturas,
SECURITY DEFINER, search_path e demais configurações/ACLs são preservados por
CREATE OR REPLACE e verificados contra o catálogo anterior.

A métrica é a soma conservadora de **linhas de origem em 54 tabelas base
indexadas por organisation_id**, incluindo raízes, relações, históricos,
propostas, junctions e fontes M16. Cada ramo filtra organização e cutoff sobre
um timestamp próprio ou pai indexado. Pais semânticos são usados somente para
delimitar custo de recurso, **nunca para promover prova temporal do filho**.
O inventário completo de tabelas, joins e bases temporais está no helper de
teste `apps/dashboard/tests/helpers/ta003-rm0-capacity-metric.ts`; o SQL
correspondente é literal nas três funções. Nenhuma CTE pesada ou resolver é
executado pela contagem. LIMIT budget+1 satura a contagem e permite interromper
o Append sem percorrer todo o excesso.

Por que esta métrica: contar apenas objetos deixaria invisível o fan-out de
estados/propostas/junctions. No corpus admitido medido, N chaves clonadas
produzem 49N+173 unidades de origem, 29N+133 nós S3C, 35N+139 nós S3D e mais
3(N+1) linhas M16. Assim o proxy acompanha o volume do grafo e suas fontes,
incluindo versões, sem recomputar sua admissão. A correlação é medida neste
corpus; não é um novo resultado de assurance ou uma prova temporal.

A guarda roda após autorização e validação dos argumentos. Acima do orçamento,
atribui o envelope UNKNOWN existente com CAPACITY_UNVERIFIED, sem contagem,
tenant, orçamento, página ou outro metadado. O caminho de capacidade e o caminho
normal compartilham a revalidação l14_session_basis_v1 final. Os dois checks de
sessão, envelope de negação e **todos os bytes do statement pesado** permanecem.
TS tem reason codes fechados e parser de envelope fechado para as três leituras;
CAPACITY_UNVERIFIED nunca produz membros nem complete=true.

## Medição oficial do orçamento

PG17.11 real, Windows x86_64, clusters descartáveis do harness existente,
work_mem=16MB, timezone UTC, datestyle ISO/YMD; limite de teste 15 s.
**Medição oficial: service_role → wrapper SECURITY DEFINER de produção completo.**
Calibração do proxy como owner postgres, fora do timing oficial. Nenhum helper
de benchmark foi criado em migration e nenhuma permissão foi ampliada.
Tempo interno do servidor entre clock_timestamp antes/depois da aquisição
integral, incluindo montagem das páginas/provas; não inclui spawn do cliente
psql, rede HTTP ou parsing TS. Mediana de 3 chamadas por ponto, sem amostras
descartadas nem warm-up extra. VACUUM ANALYZE após a preparação de cada volume.

Corpus: fixtures M16 existentes por escritas governadas, provenance Hub completa,
AGENT/AGENT_VERSION, perfis, execução e chaves de responsabilidade com fatos
validados e propostas. Clonagem administrativa somente no cluster descartável,
com triggers restaurados antes de cada leitura. Asserções por amostra exigem
WIRE integral, N objetos AGENT clonados, volume de nós proporcional e, em S3E,
N+1 linhas Passport e 2(N+1) linhas de conflito resolvido. A resposta complete
continua false por causa das regras temporais existentes; leitura integral aqui
significa aquisição completa do wire, nunca completude de assurance.

O orçamento é **floor(0,80 × maior volume medido com mediana ≤2 s)** na grade
crescente. O próximo ponto excede 2 s e fecha o bracket. Não houve tuning do
produto ou segunda implementação para melhorar resultados. Os valores 20/16 da
contraprova não foram usados como orçamento.

| Reader | Maior ponto aprovado (chaves / unidades) | Mediana (ms) | Próximo ponto / mediana (ms) | Constante (20% abaixo) |
| --- | ---: | ---: | ---: | ---: |
| hub_read_tenant_support_v1 | 64 / 3309 | 1840.402 | 96 / 3858.959 | **2647** |
| hub_read_tenant_fields_v1 | 48 / 2525 | 1477.468 | 64 / 2348.636 | **2020** |
| hub_read_tenant_m16_v1 | 48 / 2525 | 1729.970 | 64 / 2535.387 | **2020** |

Recibo integral versionado: [amostras da matriz](2026-12-15-ta003-rm0-measurement.json).

### hub_read_tenant_support_v1

| Chaves | Unidades | Nós base | Linhas M16 | Amostras (ms) | Mediana (ms) | ≤2 s |
| ---: | ---: | ---: | ---: | --- | ---: | --- |
| 1 | 222 | 162 | 0 | 79.949 / 84.211 / 62.077 | 79.949 | PASS |
| 4 | 369 | 249 | 0 | 82.103 / 60.345 / 57.252 | 60.345 | PASS |
| 8 | 565 | 365 | 0 | 112.058 / 165.206 / 133.366 | 133.366 | PASS |
| 16 | 957 | 597 | 0 | 227.574 / 214.856 / 182.173 | 214.856 | PASS |
| 24 | 1349 | 829 | 0 | 479.375 / 252.697 / 267.711 | 267.711 | PASS |
| 32 | 1741 | 1061 | 0 | 524.861 / 499.882 / 497.402 | 499.882 | PASS |
| 48 | 2525 | 1525 | 0 | 1009.156 / 994.287 / 1046.262 | 1009.156 | PASS |
| 64 | 3309 | 1989 | 0 | 1861.291 / 1689.210 / 1840.402 | 1840.402 | PASS |
| 96 | 4877 | 2917 | 0 | 3858.959 / 3799.300 / 3925.054 | 3858.959 | acima do limiar de calibração |

### hub_read_tenant_fields_v1

| Chaves | Unidades | Nós base | Linhas M16 | Amostras (ms) | Mediana (ms) | ≤2 s |
| ---: | ---: | ---: | ---: | --- | ---: | --- |
| 1 | 222 | 174 | 0 | 130.939 / 103.784 / 97.289 | 103.784 | PASS |
| 4 | 369 | 279 | 0 | 81.904 / 107.734 / 136.311 | 107.734 | PASS |
| 8 | 565 | 419 | 0 | 148.801 / 128.941 / 120.361 | 128.941 | PASS |
| 16 | 957 | 699 | 0 | 283.774 / 239.662 / 264.360 | 264.360 | PASS |
| 24 | 1349 | 979 | 0 | 402.916 / 455.704 / 508.560 | 455.704 | PASS |
| 32 | 1741 | 1259 | 0 | 990.697 / 819.141 / 799.196 | 819.141 | PASS |
| 48 | 2525 | 1819 | 0 | 1313.556 / 1477.468 / 1682.302 | 1477.468 | PASS |
| 64 | 3309 | 2379 | 0 | 2693.792 / 2348.636 / 2275.180 | 2348.636 | acima do limiar de calibração |

### hub_read_tenant_m16_v1

| Chaves | Unidades | Nós base | Linhas M16 | Amostras (ms) | Mediana (ms) | ≤2 s |
| ---: | ---: | ---: | ---: | --- | ---: | --- |
| 1 | 222 | 174 | 6 | 122.311 / 163.991 / 150.972 | 150.972 | PASS |
| 4 | 369 | 279 | 15 | 226.679 / 177.729 / 154.256 | 177.729 | PASS |
| 8 | 565 | 419 | 27 | 170.396 / 162.815 / 176.227 | 170.396 | PASS |
| 16 | 957 | 699 | 51 | 452.283 / 374.150 / 348.634 | 374.150 | PASS |
| 24 | 1349 | 979 | 75 | 577.267 / 564.625 / 533.282 | 564.625 | PASS |
| 32 | 1741 | 1259 | 99 | 1029.808 / 1167.175 / 1090.776 | 1090.776 | PASS |
| 48 | 2525 | 1819 | 147 | 1455.988 / 1729.970 / 2014.523 | 1729.970 | PASS |
| 64 | 3309 | 2379 | 195 | 3033.223 / 2535.387 / 1845.807 | 2535.387 | acima do limiar de calibração |

## Tentativas e correções do harness

Correção na integração corrente: S3C (16 testes) e S3D (10) passaram. Em S3E,
o comparador original chamou duas funções VOLATILE em sequência e observou
`database_snapshot` 2465:2465: versus 2468:2468:. O diagnóstico percorreu todo
o JSON: somente esses dois tokens de snapshot e três digests de prova derivados
eram diferentes; membros, estados, membership_digest e conteúdo eram idênticos.
Não é diferença de resultado governado. Corrigido **apenas o harness** para
comparar cópias STABLE owner-private do main e candidato no mesmo SELECT,
compartilhando o snapshot dessa instrução, sem mascarar campos ou digests.
A chamada real de cada fixture continua service_role → RPC pública VOLATILE
antes da comparação. Não houve alteração na migration, nos orçamentos ou no
benchmark, nem repetição da matriz. Somente a seleção S3E com falha de harness
será retomada; PASS prévios de S3C/S3D (mesmo produto) preservados.

Carlos autorizou corrigir e seguir após erros de ferramenta/harness no cluster
descartável, registrando-os. STOP agora somente por conflito de requisito ou
arquitetura, falha de critério de aceite, risco de segurança ou necessidade de
hosted. Nenhum recibo falho foi removido nem apresentado como PASS.

1. Sandbox bloqueou esbuild/Git com EPERM; execução autorizada fora do sandbox.
   Um erro de sintaxe do coletor de catálogo foi corrigido antes de iniciar PG.
2. `rm0-measurement.json`: 42501 antes de qualquer amostra válida, pois a
   contagem externa tentava ler tabela privada como service_role. Corrigido para
   calibrar como owner e cronometrar apenas o wrapper completo como service_role.
3. `rm0-measurement-owner-calibrated.json`: o harness supôs ≥4 linhas M16 por
   chave. Uma chave resolvida devolve Passport + fato + outcome (3); propostas
   live não são linhas extras desse outcome resolvido. Asserção corrigida para
   verificar os read_ids exatos. As amostras já válidas foram preservadas:
   3 por reader em N=1, 3 S3C/3 S3D/1 S3E em N=4. A mesma matriz foi retomada
   em outro cluster de mesma versão/configuração e com a mesma cardinalidade,
   sem repetir esses pontos: apenas faltavam duas amostras S3E de N=4 e volumes
   seguintes. A igualdade dos proxies foi conferida antes da retomada.
4. `rm0-measurement-resumed.json`: matriz concluída MEASURED; todas as amostras
   válidas incorporadas no recibo versionado. Ambos os clusters foram removidos.
5. Teste focado do rascunho TS encontrou captura prematura de envelope M16 com
   reason code duplicado: o adapter interno capturava a exceção, mas uma variável
   já continha o valor inválido. Corrigido antes da validação do candidato:
   validar o envelope inteiro antes de atribuir a variável. Seis testes de
   contrato passam, incluindo complete=true e duplicatas; typecheck do pacote
   passou. A forja complete=true nunca foi aceita como resposta completa.

## Verificação funcional histórica — antigo critério de 100 ms

**Checkpoint histórico substituído pelo critério e matriz limitados acima.** A primeira verificação do candidato
em PG17.11 falhou no critério de resposta <100 ms. Não houve tuning do produto,
nova medição, repetição desse teste ou flexibilização do limiar após a falha.

Comando:
`node scripts/agent/verify.mjs --profile focused --test apps/dashboard/tests/postgres-m16/ta003-rm0-capacity.test.ts`.
Run `0023fcf8-adaa-41a5-ba8b-e14e67b1cecd`, duração do comando 123,034 s;
log preservado em `.artifacts/agent/0023fcf8-adaa-41a5-ba8b-e14e67b1cecd-0.log`.
Cluster descartável encerrado/removido. Recibo parcial preservado em
`.artifacts/agent/rm0-acceptance.json`; [cópia versionada com falha explícita](2026-12-15-ta003-rm0-acceptance.json).

| Verificação | Resultado observado |
| --- | --- |
| Demo de **16 objetos**, três readers | PASS: wire integral; diferencial byte-idêntico ao main com identidade do resolver alinhada; catálogo/ACLs/config/owner e 54 índices por tenant preservados |
| S3D, 1.986 unidades <2.020 | PASS: 979,563 / 1.141,642 / 912,678 ms; mediana **979,563 ms** |
| S3E, 1.986 unidades <2.020 | PASS: 1.186,510 / 1.200,289 / 1.013,181 ms; mediana **1.186,510 ms** |
| S3C, 2.623 unidades <2.647 | PASS: 900,829 / 782,152 / 772,552 ms; mediana **782,152 ms** |
| 56 chaves / 2.917 unidades acima de todos os orçamentos | S3C **79,343 ms**, S3D **63,920 ms**, S3E **41,093 ms**, todos com o envelope de capacidade exato |
| 112 chaves / 5.661 unidades | S3C **77,717 ms**, S3D **57,760 ms**, S3E **110,813 ms — FAIL (<100 ms exigido)** |
| 224 chaves | NOT_RUN: o subteste parou na falha de 112 |
| Negação, ator de outra organização, ator inexistente, expiração e organização divergente | PASS: 12 chamadas, **6,265–17,442 ms**, envelope de negação exato; ACCESS EXCLUSIVE na primeira tabela de contagem não bloqueou a negação |
| Envelope opaco e igualdade de forma | PASS nas seis chamadas acima do orçamento executadas, incluindo a S3E lenta; terceira escala e adapter real sobre capacidade não executados por causa da falha |
| Contrato TS/forjas | 6 testes PASS; complete=true, duplicatas, códigos desconhecidos e campos de volume não são aceitos como capacidade/completude |
| SQL estático e guard de migrations | PASS: statements pesados byte-idênticos e sucessão de nome/hash exata |

O volume foi contado antes da chamada como owner, sem writer concorrente; o
novo wrapper, chamado como service_role, retornou o envelope fechado esperado
antes de a asserção de tempo falhar. O tempo inclui autorização, pré-contagem,
revalidação e execução da função no backend; não inclui subprocesso psql, rede
HTTP nem adapter TS. **É falha de aceite de latência da guarda**, não o erro de
permissão do coletor já corrigido. Não foi executado perfil adicional; estes
dados não separam planejamento da contagem, execução da contagem e custo de
autorização, portanto não atribuem uma causa específica ao excesso.

Os testes existentes S3C/S3D/S3E foram instrumentados para diferencial real, mas
ainda **NOT_RUN** neste candidato. Integração ampla, typecheck final do dashboard
e quatro checks remotos: **NOT_RUN**. O typecheck do pacote passou antes da
correção local de captura do envelope M16; a suíte de contrato corrigida passou
depois. Não promover esse typecheck anterior a validação final do candidato.

## Digests históricos da primeira técnica (identidades finais acima)

Os membros/payloads, digests de estado e membership_digest devem permanecer
idênticos. Exceções permitidas: resolver_digest; digest do payload de prova que
contém esse resolver_digest; no S3E, fields.proof.digest/base_proof_digest e o
digest da prova externa que o incorpora. No DTO, os refs que apontam para essas
mesmas provas/resolvers acompanham a mudança. Nenhuma exceção genérica de hash
é usada no diferencial: a referência de main retém seu SELECT literal, mas
consulta a identidade do resolver de produção instalado; assim os dois lados
comparam todos os bytes, enquanto as mudanças reais de identidade abaixo são
verificadas separadamente.

| Reader | pg_get_functiondef SHA-256 no main | Candidato |
| --- | --- | --- |
| S3C | `a4bb7b78c624c7cd617488c9cebd162c3c8b7def99191509cceab3c302b7c99d` | `77173889b325467bc91a3baf645b621d7763837299caff1ff6560e456299da3f` |
| S3D | `8a22ecfb7bab0c395c7ff3b3d7517bdc344ee5ab277aecd4ffb5d8a3bb7f5b2b` | `8e988e78152c9d29cfc400e9929d85b4850caf85638ad584c321705b6622e582` |
| S3E | `0f6d4b2babc811bcdf196967307a11deb14610927ff8b17160d8c7a005cd741f` | `bacaa84972904bb3aae9dfc5e5ec6fc4e3ab2a5e73838253bf97cda3c243634f` |

Identidades observadas nesse replay PG17.11; corpo normalizado e migration têm
seus pins separados. Helpers de referência/comparação são owner-private,
criados somente no setup do teste; sem GRANT novo às roles de aplicação.

## Entrega histórica anterior à correção de critério

Worktree contém um candidato **não aprovado**, não commitado/pushado. Migration
nova e guard, TS, testes, matriz e evidência preparados; 140 migrations
históricas intactas. **PR não aberto; 4/4 checks não obtidos.** Sem hosted,
deploy, merge ou alteração de permissões de produção.

Próxima ação única: Carlos/arquiteto avaliar este diagnóstico e decidir o escopo
de uma retomada para investigar o custo da guarda e voltar a cumprir <100 ms,
preservando o statement pesado, a medição oficial e os orçamentos medidos. Não
foi feita alteração para contornar a falha de aceite.
