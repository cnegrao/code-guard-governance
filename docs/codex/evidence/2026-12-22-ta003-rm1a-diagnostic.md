# RM-1a — diagnóstico de custo, sem aceite ou otimização

Rodada iniciada em 21/12 e concluída em 22/12/2026 (America/Sao_Paulo).
Commit LOCAL solicitado: **57d6f194fe77c010fa06292a08f5c9fc0d59f3a8**, mensagem
`wip: RM-1a review fixes, write cost pending`. Sem push; PR #130 continua em 9fd7d9f.
Nenhuma lógica, migration, ACL de dados ou corpo de função foi alterado nesta rodada.
O STOP de custo anterior permanece; estes resultados são **DIAGNOSTIC_COMPLETE_NOT_ACCEPTANCE**.

## 1. O método anterior mudou?

**Não.** O diff 9fd7d9f→57d6f19 do teste de custo só acrescenta uma assertiva da PK
de relacionamento, fora da medição. As mesmas RPCs, ordenação/normalização do corpus,
volumes 4/52, sessões LOGIN, autocommits e relógio clock_timestamp no servidor foram
usados. Provisionamento e corpus ficam fora; baseline precede a migration e projeção
é medida depois dos fixtures funcionais no teste original.

Os números históricos não são uma comparação A/B no mesmo estado: em 18/12 a baseline
foi 1.552,301/17.197,751 ms; em 21/12 foi 3.392,752/36.868,215 ms — cerca de **2,19×/2,14×**
mais lenta antes mesmo dos gatilhos. Não há telemetria histórica para distinguir
CPU, I/O, cache e estado dos catálogos. O código corrigido também cria objetos
temporários por backend, logo os fixtures funcionais anteriores à fase de projeção
passam a gerar DDL/catálogo que o código antigo não gerava. Esse efeito de estado é
plausível, mas não foi isolado em um contrafactual próprio e não é dado como causa provada.

Nesta rodada as três versões usam **o mesmo harness diagnóstico**, fixtures frescos,
ordem de versões alternada em três repetições e uma operação de cada vez. Não há
warm-up funcional assimétrico entre baseline/antigo/atual. track_functions=all vale
para todas. Portanto os percentuais abaixo são do experimento controlado; não são
repetição ou substituição do gate de aceite anterior.

| Perfil | Baseline ms | 9fd7d9f ms | Atual 57d6f19 ms | Extra antigo ms (%) | Extra atual ms (%) |
|---|---:|---:|---:|---:|---:|
| Descoberta 4 | 3.033,532 | 3.013,831 | 4.092,259 | -19,701 (-0,65%) | **1.058,727 (34,90%)** |
| Descoberta 52 | 33.373,299 | 32.956,681 | 43.247,691 | -416,618 (-1,25%) | **9.874,392 (29,59%)** |
| Decisão humana | 22,937 | 57,403 | 157,511 | 34,466 (150,26%) | **134,574 (586,71%)** |

Valores negativos no antigo/background estão dentro da dispersão observada;
**não significam que o gatilho acelera a gravação**. Três amostras não permitem
separar toda a interferência de ambiente. O contraste atual−antigo é
1.078,428/10.291,010/100,108 ms (4/52/humano).

## 2. O que entrou por linha e onde ficou o tempo

I1 introduziu, por evento: coletor privado, validação owner/ACL dos buffers, escrita
na fila, estágio via views UNION ALL, leitura/reescrita para as tabelas duráveis e
limpeza. prepare_batch é chamada na coleta e no flush de cada evento adiado,
inclusive quando o primeiro evento já drenou o lote. I2 é preflight de migration e
não entra no caminho de gravação. I3 conserva o guard DELETE; não acrescenta custo
às RPCs INSERT/UPDATE medidas. check_source já existia e mantém 22/262/4 chamadas.

Tempos de funções abaixo são do passe principal com pg_stat_user_functions;
total é inclusivo, self exclui filhos rastreados. **Não somar totais inclusivos.**
Medianas são calculadas separadamente para cada coluna.

| Parcela (self, ms) | 4 antigo | 4 atual | 52 antigo | 52 atual | Humano antigo | Humano atual |
|---|---:|---:|---:|---:|---:|---:|
| check_source | 10,767 | 9,830 | 59,716 | 62,380 | 2,119 | 2,233 |
| ensure, sem filhos | 0,347 | 0,364 | 2,428 | 2,554 | 0,123 | 0,225 |
| lookup current_key | 1,426 | 7,693 | 11,087 | 65,153 | 0,780 | 2,497 |
| append_source, sem filhos | 18,131 | 66,219 | 114,904 | 569,117 | 6,109 | 9,497 |
| link | 7,090 | 30,538 | 52,023 | 282,558 | 2,489 | 5,457 |
| members | 4,840 | 27,307 | 121,806 | 335,370 | 3,438 | 7,512 |
| prepare_batch | — | 64,401 | — | 113,717 | — | 54,354 |
| queue_source | — | 19,194 | — | 160,993 | — | 1,843 |
| flush_batch | — | 438,830 | — | 4.288,587 | — | 20,566 |
| alocador next, sem guard filho | 5,982 | 1,897 | 61,234 | 16,126 | 2,088 | 0,757 |

Mediana da soma self de todas as hub_rm_* por amostra: antigo→atual
**64,637→691,844 ms**, **537,200→5.981,356 ms**, **23,815→110,867 ms**.
O aumento dentro dessas funções é 627,207/5.444,156/87,052 ms. A diferença restante
do tempo end-to-end inclui transação/executor fora das funções, outras rotinas,
esperas e variação de ambiente; não foi atribuída inteira a uma função ou a TRUNCATE.
No atual, flush.self concentra **438,830/4.288,587/20,566 ms**. Isso inclui coordenação,
planejamento/SPI, cópias e limpeza; pg_stat_user_functions não separa utility/DDL.

**ensure não executou SQL dinâmico nestes cenários**: endpoints já estavam projetados.
Houve 32/416/8 chamadas; total atual 7,382/64,265/2,733 ms, self 0,364/2,554/0,225 ms.
Os filhos de lookup sobre views, não EXECUTE dinâmico, explicam a maior parte.

Alocador total (inclui guard) antigo→atual: **12,061→4,243 ms**,
**126,459→35,183 ms**, **3,380→1,373 ms**. Chamadas/UPDATEs caíram
**46→14 / 574→158 / 8→1**. O alocador melhorou, mas a coordenação adicionada domina
esse ganho. Para 52 chaves há 158 transações de negócio, não um bloco único do cenário.

### SQL de INSERT e digest

auto_explain foi executado em um passe separado: instrumentar todos os planos
altera o custo e não pode ser usado como denominador dos tempos principais. As
linhas abaixo são medianas inclusivas do executor SQL com trace; não incluem todo
o planejamento/SPI, utility/TRUNCATE ou cleanup do commit. Também não podem ser
somadas aos self das funções. A categoria other_sql, com planos pais/filhos, é
intencionalmente não somada nem tratada como partição exclusiva.

| Executor SQL (ms) | 4 antigo | 4 atual | 52 antigo | 52 atual | Humano antigo | Humano atual |
|---|---:|---:|---:|---:|---:|---:|
| INSERT node (estágio + durável) | 11,348 | 32,261 | 109,292 | 160,852 | 2,845 | 1,674 |
| INSERT edge (estágio + durável) | 25,370 | 18,403 | 285,565 | 115,188 | 5,652 | 1,352 |
| INSERT subject_member + recursão (zero linhas) | 1,031 | 1,671 | 6,570 | 5,934 | 0,167 | 0,145 |

Em todos os perfis subject_member insere **zero linhas**: descoberta ainda não
materializa objetos, e a decisão humana isolada também não materializa. As consultas
de membership vazias ainda têm custo de planejamento e chamada.

Digest usa a expressão original encode(sha256(convert_to(payload::text,'UTF8')),'hex'),
calibrada em 30.000+ avaliações dos JSONs observados por amostra, três repetições.
As medianas variam entre os passes: 15,6–20,0 µs/hash (4), 9,1–18,7 µs (52),
6,1–14,0 µs (humano). São **estimativas**, não cronômetros dentro do projetor.
Aplicadas às contagens: cerca de **0,34–0,46 ms / 2,39–4,92 ms / 0,025–0,056 ms**
por cenário. Atual avalia 23/263/4 hashes versus 22/262/4 no antigo: apenas um hash
extra no UPDATE de conclusão do run. A comparação isolada ficou abaixo da variação
do microensaio (algumas diferenças entre hash e hash+comparação foram negativas);
não se inventa um tempo exclusivo para ela. Digest/comparação não explica segundos.

Os traces também registram tempo de cada statement de negócio e separam função de
negócio, projetor adiado e residual transação/executor. Os resíduos antigos→atuais
foram 85,640→450,771 ms (4), 1.384,867→2.068,732 ms (52), 8,278→10,276 ms (humano),
**só no passe de trace**. Há variação forte de ambiente entre fases: por exemplo,
o trace atual de 52 foi mais rápido que o antigo apesar de mais trabalho. Isso não
é ganho de lógica nem prova de um custo exclusivo de ON COMMIT/DDL.

## 3. Comandos, transações e linhas da baseline

Background: open_run uma vez; para cada chave, admit_observation (uma evidence por
item), admit_finding/candidate e create_subject; complete_run uma vez. Assim são
**3N+2 RPCs**, todas em autocommit. O relógio inclui também SELECT inicial de tempo,
extração de run_id com gset e SELECT final: **17/161 transações SQL principais**
nos casos 4/52, das quais 14/158 são de negócio. A medição termina ao avaliar o
timestamp final; não inclui seu commit posterior. Não contamos subtransações internas.
Provisionamento de roles/bindings, corpus, preparação e consultas de estatísticas
ficam fora do relógio. São fluxos de background com muitas linhas, não um único
INSERT multirow ou uma única transação com todas as chaves.

Humano: reviewedObjectKit CERTIFIED e usuário GOVERNANCE_ADMIN preparados fora do
relógio; **um record_authorized_reconciliation_governed_v1(CREATE_NEW)** com principal
real via service_role, um autocommit de negócio, mais SELECTs inicial/final (3 SQL).
É persistência da decisão; **não inclui materialização ou latência HTTP/UI/pool**.
Cada amostra usa conexão física nova, logo inclui o primeiro uso frio dos buffers.

I = INSERT, U = UPDATE, D = DELETE. Linhas/transações de origem são idênticas nas
três versões e nas três repetições; não houve D nas fontes.

| Fonte S3C (24) | Descoberta 4 | Descoberta 52 | Decisão humana |
|---|---:|---:|---:|
| acquisition_runs | 1I + 1U | 1I + 1U | 0 |
| agent_version_technical_profile_field_assertions | 0 | 0 | 0 |
| agent_version_technical_profile_field_evidence | 0 | 0 | 0 |
| agent_version_technical_profile_materializations | 0 | 0 | 0 |
| agent_version_technical_profile_proposal_field_assertions | 0 | 0 | 0 |
| agent_version_technical_profile_proposal_field_evidence | 0 | 0 | 0 |
| agent_version_technical_profile_proposals | 0 | 0 | 0 |
| agent_version_technical_profiles | 0 | 0 | 0 |
| authorization_decisions | 0 | 0 | 1I |
| canonical_normalized_object_mappings | 0 | 0 | 0 |
| canonical_objects | 0 | 0 | 0 |
| canonical_relationships | 0 | 0 | 0 |
| discovery_candidates | 4I | 52I | 0 |
| discovery_evidence | 4I | 52I | 0 |
| materialization_operations | 0 | 0 | 0 |
| outbox_events | 0 | 0 | 1I |
| reconciliation_decision_assertions | 0 | 0 | 0 |
| reconciliation_decision_evidence | 0 | 0 | 0 |
| reconciliation_decision_merge_members | 0 | 0 | 0 |
| reconciliation_decisions | 0 | 0 | 1I |
| reconciliation_invocations | 0 | 0 | 1I |
| review_subjects | 4I | 52I | 0 |
| source_assertion_evidence | 4I | 52I | 0 |
| source_assertions | 4I | 52I | 0 |

Fora das 24 origens, background também grava por chave discovery_findings,
finding_assertions/evidence, candidate_assertions/evidence e review_subject_assertions/evidence;
há 5N discovery_machine_admissions, 3N+2 machine_invocation_audit e um binding de run
inserido/atualizado. Humano grava um reconciliation_command_lock. O JSON bruto lista
todos os contadores por tabela. No read model, antigo e atual persistem 22/262/4 nós
e 24/312/4 arestas, sem members; o atual escreve também os estágios e a fila.

## 4. Propostas — nenhuma implementada

Estimativas condicionais de planejamento, não resultados de otimização. Não são
aditivas. Nenhuma dispensa FKs, guardas, UNKNOWN, ordenação de locks, um bloco por
organização/lote ou rollback atômico. Transição por statement **sozinha** não reduz
callbacks neste fixture de INSERTs unitários; só beneficia fontes com multirow real.

| Proposta | Ganho estimado 4 / 52 / humano | Base e limite |
|---|---|---|
| Simplificar flush/limpeza e projetar conjuntos, mantendo sequência no commit; avaliar transição de statement para multirow | **≈219 ms / 2.144 ms / 10 ms** se cortar 50% de flush.self | Tetos do bucket: 439/4.289/21 ms; implementação e ganho não provados. Não é remover segurança ou só trocar o tipo do trigger. |
| Amortizar criação fria dos buffers em backend reutilizado ou reduzir DDL de controle | **ordem de 50 ms por conexão fria**, nos três perfis | prepare.self é 64/114/54 ms, incluindo validações repetidas. O warm-up não foi medido; pool real não foi inspecionado. Não resolve sozinho o cenário grande. |
| Cache de check por transação, com chave/versionamento corretos | **≈0 para cache da mesma imagem neste workload**; teto absoluto de todo check 9,9/63,1/2,25 ms | Imagens distintas; RUN insert/update estão em transações separadas. Cache de referências pode ajudar, mas hit rate não foi medido. Não usar todo o teto como ganho esperado. |
| Evitar EXECUTE dinâmico em ensure | **0 ms atribuível nesta rodada** | Zero EXECUTEs: não é a causa. Avaliar em fixture com endpoint realmente ausente; lookup atual custa 7,4/64,3/2,7 ms inclusivos. |
| Reutilizar digest calculado no UPDATE | **<0,02 ms por cenário background; 0 no humano** | Apenas um hash duplicado, não retirar digest nem alterar algoritmo. Prioridade baixa. |

## 5. Evidências, limites e parada

Dados completos: [27 amostras, 18 traces, 18 calibrações](2026-12-22-ta003-rm1a-diagnostic.json),
[resumo processável](2026-12-22-ta003-rm1a-diagnostic-summary.json),
[todas as funções: calls/total/self](2026-12-22-ta003-rm1a-diagnostic-functions.csv),
[grupos SQL](2026-12-22-ta003-rm1a-diagnostic-sql.csv),
[linhas nas 24 origens](2026-12-22-ta003-rm1a-diagnostic-source-rows.csv).
Harness: apps/dashboard/tests/diagnostic/ta003-rm1a-cost-diagnostic.test.ts, fora dos
globs normais de dashboard/M16. PG17.11 local, sem mock de banco. track_functions=all.
SHA LF antigo 47cb36eef219d6668dd332eb31dcd5ffc7aaf7881507270c325e3db4c8b0eb94; atual e67bd5ff372cb6eb4a742eef091d02104c56e30f4d5aa4bf391e1853909da36b.

O primeiro comando concluiu todas as 27 amostras principais; o trace falhou por
permissão SUSET na configuração de entrada da função. Na tentativa inicial apenas
o parâmetro de profiler foi acrescentado ao proconfig de entradas nos clusters
descartáveis; nenhum prosrc/lógica mudou. O harness foi corrigido para defaults de
ROLE definidos pelo bootstrap superuser, sem GRANT de dados/parâmetro e sem ALTER
FUNCTION na fase bem-sucedida. Só os traces foram retomados em clusters
novos. As 27 amostras foram preservadas byte a byte no objeto JSON; não se repetiu
a baseline para escolher resultado. Logs/consultas agrupadas estão nos artefatos
locais ignorados; nenhum dado hosted foi acessado.

Execuções: 17e69f16-4fc4-400b-91fe-76ae8cedf396 (principal completo, erro de trace),
b4bca635-2021-43ec-8a11-3aace0ce27e7 (retomada só de trace, PASS). Os cinco clusters
usados nas duas fases foram encerrados/removidos pelo harness. Sessão diagnóstica
e8a96a22-2942-4bfe-910f-a216dd974f00 preserva os registros anteriores; tempo ativo da
plataforma indisponível, alvo de 90 minutos informativo.

**Entrega e parada:** WIP local protegido; somente harness/documentos de diagnóstico
novos. Sem otimização, push, novo aceite, hosted, deploy, merge ou atualização do PR.
Carlos deve decidir o próximo passo; esta rodada termina com a tabela e mantém o STOP.

## Apêndice: todas as funções (mediana de 3, ms)

### Descoberta 4

| Função | Antigo calls | Antigo total | Antigo self | Atual calls | Atual total | Atual self |
|---|---:|---:|---:|---:|---:|---:|
| hub_rm_append_only_guard_v1 | 0 | 0,000 | 0,000 | 0 | 0,000 | 0,000 |
| hub_rm_append_source_v1 | 22 | 62,842 | 18,131 | 22 | 148,658 | 66,219 |
| hub_rm_check_source_v1 | 22 | 10,901 | 10,767 | 22 | 9,888 | 9,830 |
| hub_rm_control_guard_v1 | 46 | 6,078 | 6,078 | 14 | 2,321 | 2,321 |
| hub_rm_current_key_v1 | 40 | 1,426 | 1,426 | 40 | 7,693 | 7,693 |
| hub_rm_ensure_v1 | 32 | 1,601 | 0,347 | 32 | 7,382 | 0,364 |
| hub_rm_flush_batch_v1 | — | — | — | 22 | 615,286 | 438,830 |
| hub_rm_link_v1 | 24 | 12,482 | 7,090 | 24 | 31,245 | 30,538 |
| hub_rm_members_v1 | 22 | 4,840 | 4,840 | 22 | 27,307 | 27,307 |
| hub_rm_next_v1 | 46 | 12,061 | 5,982 | 14 | 4,243 | 1,897 |
| hub_rm_prepare_batch_v1 | — | — | — | 44 | 64,401 | 64,401 |
| hub_rm_project_source_v1 | 22 | 65,250 | 1,956 | 22 | 616,383 | 1,193 |
| hub_rm_queue_source_v1 | — | — | — | 22 | 79,708 | 19,194 |
| hub_rm_source_links_v1 | 22 | 6,641 | 6,641 | 22 | 6,136 | 6,136 |
| hub_rm_source_metadata_v1 | 66 | 1,276 | 1,276 | 66 | 1,174 | 1,174 |
| hub_rm_source_pk_v1 | 22 | 1,344 | 1,259 | 22 | 1,385 | 1,275 |
| hub_rm_stage_next_v1 | — | — | — | 46 | 1,637 | 1,637 |

### Descoberta 52

| Função | Antigo calls | Antigo total | Antigo self | Atual calls | Atual total | Atual self |
|---|---:|---:|---:|---:|---:|---:|
| hub_rm_append_only_guard_v1 | 0 | 0,000 | 0,000 | 0 | 0,000 | 0,000 |
| hub_rm_append_source_v1 | 262 | 534,252 | 114,904 | 262 | 1.382,041 | 569,117 |
| hub_rm_check_source_v1 | 262 | 60,383 | 59,716 | 262 | 63,055 | 62,380 |
| hub_rm_control_guard_v1 | 574 | 65,137 | 65,137 | 158 | 19,042 | 19,042 |
| hub_rm_current_key_v1 | 520 | 11,087 | 11,087 | 520 | 65,153 | 65,153 |
| hub_rm_ensure_v1 | 416 | 11,897 | 2,428 | 416 | 64,265 | 2,554 |
| hub_rm_flush_batch_v1 | — | — | — | 262 | 5.740,162 | 4.288,587 |
| hub_rm_link_v1 | 312 | 120,545 | 52,023 | 312 | 293,613 | 282,558 |
| hub_rm_members_v1 | 262 | 121,806 | 121,806 | 262 | 335,370 | 335,370 |
| hub_rm_next_v1 | 574 | 126,459 | 61,234 | 158 | 35,183 | 16,126 |
| hub_rm_prepare_batch_v1 | — | — | — | 524 | 113,717 | 113,717 |
| hub_rm_project_source_v1 | 262 | 543,816 | 9,646 | 262 | 5.746,812 | 6,633 |
| hub_rm_queue_source_v1 | — | — | — | 262 | 240,412 | 160,993 |
| hub_rm_source_links_v1 | 262 | 23,634 | 23,634 | 262 | 22,898 | 22,898 |
| hub_rm_source_metadata_v1 | 786 | 4,898 | 4,898 | 786 | 5,632 | 5,632 |
| hub_rm_source_pk_v1 | 262 | 9,495 | 8,776 | 262 | 10,769 | 9,770 |
| hub_rm_stage_next_v1 | — | — | — | 574 | 21,124 | 21,124 |

### Decisão humana

| Função | Antigo calls | Antigo total | Antigo self | Atual calls | Atual total | Atual self |
|---|---:|---:|---:|---:|---:|---:|
| hub_rm_append_only_guard_v1 | 0 | 0,000 | 0,000 | 0 | 0,000 | 0,000 |
| hub_rm_append_source_v1 | 4 | 23,338 | 6,109 | 4 | 33,710 | 9,497 |
| hub_rm_check_source_v1 | 4 | 2,132 | 2,119 | 4 | 2,249 | 2,233 |
| hub_rm_control_guard_v1 | 8 | 1,291 | 1,291 | 1 | 0,473 | 0,473 |
| hub_rm_current_key_v1 | 8 | 0,780 | 0,780 | 8 | 2,497 | 2,497 |
| hub_rm_ensure_v1 | 8 | 0,900 | 0,123 | 8 | 2,733 | 0,225 |
| hub_rm_flush_batch_v1 | — | — | — | 4 | 56,074 | 20,566 |
| hub_rm_link_v1 | 4 | 3,896 | 2,489 | 4 | 5,847 | 5,457 |
| hub_rm_members_v1 | 4 | 3,438 | 3,438 | 4 | 7,512 | 7,512 |
| hub_rm_next_v1 | 8 | 3,380 | 2,088 | 1 | 1,373 | 0,757 |
| hub_rm_prepare_batch_v1 | — | — | — | 8 | 54,354 | 54,354 |
| hub_rm_project_source_v1 | 4 | 23,819 | 0,489 | 4 | 56,390 | 0,348 |
| hub_rm_queue_source_v1 | — | — | — | 4 | 55,734 | 1,843 |
| hub_rm_source_links_v1 | 4 | 3,674 | 3,674 | 4 | 3,993 | 3,993 |
| hub_rm_source_metadata_v1 | 12 | 0,746 | 0,746 | 12 | 0,740 | 0,740 |
| hub_rm_source_pk_v1 | 4 | 0,376 | 0,356 | 4 | 0,474 | 0,450 |
| hub_rm_stage_next_v1 | — | — | — | 8 | 0,753 | 0,753 |
