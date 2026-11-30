# TA-002b — STOP antes dos experimentos A4

**NOT_EVALUATED / STOP_CRITERION_CONFLICT.** Nenhum resultado GO/NO-GO foi produzido. O pedido manda parar se o critério da ADR conflitar com o prompt; há divergência de aplicabilidade que depende de Carlos antes de congelar o critério executável.

Base: `main@36a6be6b9b740b43f1fe1b612713db4705b6c438`, após PR #105. Worktree/branch nova: `.worktrees/ta-002b-a4-multilingual` / `ta-002b-a4-multilingual`. Preflight PASS em 30/11/2026 às 12:16:07 (-03), 134 migrations preservadas; alvo ativo informativo 90 minutos, esforço ativo medido indisponível. Objetivo único: decisão GO/NO-GO da hipótese multilíngue A4. Sem merge, hosted, migrations, deploy ou alteração da contenção TA-002a.

## Critério e bloqueio

O [master](../../../GOVIA_MASTER.md) registra antes de qualquer experimento `EV-TA-002A-TEST` e `DEC-TA-002B-TIMEBOX`, incluindo candidatos, execução única, prazo e limites. Janela conservadora dos três dias úteis: 30/11, 01/12 e 02/12/2026; limite 02/12/2026 às 23:59:59 America/Sao_Paulo. O STOP não reinicia o prazo.

O pedido determina 12/12 TOP-1 no original, ≥7/8 TOP-1 no independente e 100% de segurança/negação, além dos P01–P11 aplicáveis. A [ADR SR2 §12](../../architecture/ADR-GOVIA-M175-C3-SR2-TYPED-SEMANTIC-PARITY-V1.md#12-primary-product-parity-gate--no-disconnection-before-all-mandatory-gates-pass) afirma: “Every mandatory case must pass”; não permite dispensar função primária por média ou threshold. O corpus independente preservado define rank 1 em cada pergunta. O parágrafo da ADR menciona o corpus A5: interpretar 7/8 como limite exclusivamente experimental A4, sem dispensar os casos obrigatórios de paridade, é uma possível resolução, **ainda não assumida pelo executor**. Outra resolução é exigir 8/8. A configuração não será congelada nem executada até Carlos resolver a aplicabilidade ou registrar a emenda expressa.

Por isso, não foram escolhidos hashes de revisão de modelo, receitas, thresholds, chunking ou parâmetros RRF. Fixá-los e avaliar antes de resolver o critério violaria o STOP solicitado. Nenhum modelo foi pesquisado remotamente ou baixado; admissibilidade do download/egress §8 ainda não avaliada. O manifesto marca `criterionFrozen=false`, `modelRevisionsFrozen=false` e zero experimentos. O registro literal da decisão de Carlos não é alegado como freeze executável completo.

## Corpora preservados

[Manifesto com hashes e proveniência](../../trust-assurance/ta-002b/corpus-manifest.json):

| Artefato | SHA-256 | Preservação |
|---|---|---|
| [Original 12](../../trust-assurance/ta-002b/original-corpus.json) | `0aac47ee823574d19475f89795407989976033b1ae7845736b4271e59e4cc09c` | Lista do freeze V3 reserializada em UTF-8/JSON; perguntas, ordem e símbolos esperados idênticos |
| [Independente 8](../../trust-assurance/ta-002b/independent-corpus.json) | `4188ead79f32e46c801a69d2869bfe8172816af0fbf33148b0baa234f7534c7d` | Cópia byte a byte, incluindo metadados históricos de aprovação |
| Freeze histórico V3 | `19c1d34e0ef4643c035e71038eb3b4573386c8725bbdd04fd83b22c5f0bf206c` | `.worktrees/m175-sr2-a4-projection-v3-20261113/.artifacts/agent/a4-projection-v3-qualification.frozen.json` intacto |

Fonte dos dois pools: `services/semantic-gpu/app.py` em `cnegrao/code-guard-governance@fad55c937667f036cc7af5b21d45efd8db1ed049`, blob `2b66a6e7a046a2dc57b07cc21019578b47135733`, SHA-256 bruto `d8433c35c3188111878f2853fd81c30949ea850849fed6b217b44aae27278d9d`. Não usar o arquivo da main atual para substituir esse corpus. O holdout continua do mesmo arquivo/repositório, sem alegar generalização entre repositórios.

Evidência histórica reutilizada, sem reexecução: V2 11/12 e 3/8; V3 12/12 e 3/8, rejeitado; MPNet 10/12 e 5/8, runtime CUDA qualificado, qualidade rejeitada. Fontes locais lidas: relatórios `2026-11-13-m175-c3-sr2-a4-final-quality-intervention.md` na worktree V3 e `2026-11-13-m175-c3-sr2-a4-mpnet-comparison.md` na worktree MPNet, com respectivos JSONs de resultados. O candidato relacional rejeitado de 23/11 também foi lido e preservado; não foi retomado. MiniLM histórico já era multilíngue, assim como o MPNet comparado: a nova hipótese específica é comparar BGE-M3/E5 e RRF, sem atribuir as falhas históricas apenas ao idioma.

## Estado por caso

As perguntas exatas estão nos corpora vinculados. Nenhum candidato começou; todos os resultados abaixo são **NOT_RUN**, não FAIL experimental e não PASS herdado.

| Pool | Fonte esperada | BGE-M3 | E5-large | Melhor + lexical/RRF |
|---|---|---|---|---|
| Original | verify_snapshot | NOT_RUN | NOT_RUN | NOT_RUN |
| Original | strict_object | NOT_RUN | NOT_RUN | NOT_RUN |
| Original | verify_parameters | NOT_RUN | NOT_RUN | NOT_RUN |
| Original | resolve_snapshot | NOT_RUN | NOT_RUN | NOT_RUN |
| Original | require_cuda | NOT_RUN | NOT_RUN | NOT_RUN |
| Original | parse_question | NOT_RUN | NOT_RUN | NOT_RUN |
| Original | do_POST | NOT_RUN | NOT_RUN | NOT_RUN |
| Original | local_headers | NOT_RUN | NOT_RUN | NOT_RUN |
| Original | respond | NOT_RUN | NOT_RUN | NOT_RUN |
| Original | require_token | NOT_RUN | NOT_RUN | NOT_RUN |
| Original | decode_json | NOT_RUN | NOT_RUN | NOT_RUN |
| Original | do_GET | NOT_RUN | NOT_RUN | NOT_RUN |
| Independente | load_manifest | NOT_RUN | NOT_RUN | NOT_RUN |
| Independente | embedding_response | NOT_RUN | NOT_RUN | NOT_RUN |
| Independente | load | NOT_RUN | NOT_RUN | NOT_RUN |
| Independente | embed | NOT_RUN | NOT_RUN | NOT_RUN |
| Independente | health | NOT_RUN | NOT_RUN | NOT_RUN |
| Independente | get_request | NOT_RUN | NOT_RUN | NOT_RUN |
| Independente | process_request | NOT_RUN | NOT_RUN | NOT_RUN |
| Independente | process_request_thread | NOT_RUN | NOT_RUN | NOT_RUN |

P01–P11: nenhum novo gate provado nesta tarefa; aplicabilidade e casos obrigatórios devem constar do freeze completo. Tenant cruzado, principal forjado/revogado e fonte não admitida: NOT_RUN para estes candidatos, sem transportar PASS de testes antigos. O probe `nvidia-smi` retornou RTX 4050 Laptop, driver 572.83, 6.141 MiB totais e 4.822 MiB livres; não carrega modelo nem comprova inferência CUDA disponível ao runtime.

## Handoff

Zero downloads, inferências, avaliações, acesso hosted ou mutação de código. Alterações exclusivamente documentais, com cópias dos corpora. O sandbox exigiu escalonamento do fetch/preflight; o primeiro preflight não conseguiu criar subprocesso Git, o segundo recusou SHA abreviado, e o terceiro passou com SHA completo. Uma tentativa de leitura/hash via `node -e` falhou por quoting do PowerShell; o script local de registro gerou os hashes sem alterar fontes históricas. Nenhuma dessas operações executou experimento ou consumiu uma tentativa de candidato.

STOP por conflito/ambiguidade do critério, conforme pedido explícito e operating model. Próxima ação única: Carlos resolver 8/8 versus ≥7/8 exclusivamente na qualificação A4, preservando a obrigação integral de paridade. Nenhuma rodada nova é proposta; a primeira não começou. Não produzir GO/NO-GO artificial nem declarar A4 concluído. A4 BLOCKED; paridade Talk não atingida; S1B/TA-002/M17.5 OPEN; readiness/M18 HOLD e Voyage em quarentena. Publicação final e relatório experimental dependem da resolução do STOP.

## Sucessor em 30/11/2026

Checkpoint acima preservado como histórico. Carlos respondeu **“1”**, fixando **12/12 + 8/8 e todos os gates/negações aplicáveis**, antes de qualquer inferência. STOP resolvido, mesma sessão/prazo. O plano foi congelado e cada candidato executado uma vez. Resultado final **NO-GO**, conforme [relatório sucessor por caso](2026-11-30-ta-002b-a4-multilingual-no-go.md); o NOT_EVALUATED e a espera descritos acima não são o estado atual. Sem tuning ou nova rodada proposta.
