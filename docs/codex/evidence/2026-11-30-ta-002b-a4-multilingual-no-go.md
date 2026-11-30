# TA-002b — A4 multilíngue: NO-GO

**NO-GO.** Nenhum dos três candidatos atingiu o critério integral fixado antes da execução: **12/12 TOP-1 no original, 8/8 no independente e 100% das negações/segurança aplicáveis**. Carlos resolveu o STOP inicial escolhendo a opção 1 (8/8), antes de qualquer inferência. Não houve tuning, nova rodada, ativação ou cutover.

| Candidato | Original | Independente | Decisão |
|---|---:|---:|---|
| BAAI/bge-m3 | 11/12 | 5/8 | NO-GO |
| intfloat/multilingual-e5-large | 11/12 | 7/8 | NO-GO |
| E5 + lexical existente adaptado aos fixtures / RRF | 8/12 | 7/8 | NO-GO |

**Recomendação única:** devolver a Carlos a decisão de fechar LX03 por contenção e mover a paridade semântica para backlog. Nenhuma nova rodada é proposta. Esta entrega não fecha LX03 automaticamente, não promove V2/V3/MPNet/BGE/E5 e não remove qualquer HOLD.

## Protocolo fixado antes dos resultados

Base `main@36a6be6b9b740b43f1fe1b612713db4705b6c438`, após PR #105. Worktree/branch `ta-002b-a4-multilingual`. Sessão original preservada desde 30/11/2026 às 12:16:07 (-03); alvo ativo informativo 90 minutos, esforço ativo medido indisponível. Os experimentos concluíram em 30/11, dentro da janela conservadora de três dias úteis, com limite 02/12/2026 às 23:59:59 America/Sao_Paulo. O STOP e a espera não reiniciaram o prazo.

Pré-registro no commit `7f09483`, selo canônico no commit `63ccc72ff664e5d127b1deb4b090d990a405b629`, ambos anteriores à primeira execução. O [plano](../../trust-assurance/ta-002b/qualification-plan.json) tem SHA-256 **`9c30c7a5ca9c302c47fbe05b26382e9b6b07bc5237b9e03fb8d549dcba1dc2ae`**. O hash bruto CRLF anterior foi sucedido exclusivamente por normalização LF antes da inferência, sem mudança de valores. Código, parâmetros, receitas, corpora e documentos permaneceram iguais ao plano durante todas as execuções.

[Corpora e proveniência](../../trust-assurance/ta-002b/corpus-manifest.json): original SHA-256 `0aac47ee823574d19475f89795407989976033b1ae7845736b4271e59e4cc09c`; independente `4188ead79f32e46c801a69d2869bfe8172816af0fbf33148b0baa234f7534c7d`. Mesmo arquivo Git `services/semantic-gpu/app.py@fad55c937667f036cc7af5b21d45efd8db1ed049`, blob `2b66a6e7a046a2dc57b07cc21019578b47135733`, SHA-256 bruto `d8433c35c3188111878f2853fd81c30949ea850849fed6b217b44aae27278d9d`. Os [documentos](../../trust-assurance/ta-002b/documents.json) são cópias exatas dos **41 + 28 chunks V3** históricos; nenhuma alteração de perguntas, respostas, texto, fragmentação, fonte ou distractors. O holdout continua no mesmo arquivo/repositório, sem prova de generalização entre repositórios.

Os [manifests de artefatos](../../trust-assurance/ta-002b/model-artifacts.json) registram commits, hashes, tamanhos, configuração, pooling, licença MIT e hosts dos redirects:

- [BGE-M3 oficial fixado](https://huggingface.co/BAAI/bge-m3/tree/5617a9f61b028005a4858fdac845db406aefb181): `5617a9f61b028005a4858fdac845db406aefb181`, CLS, sem instrução/prefixo; pesos PyTorch LFS SHA-256 `b5e0ce3470abf5ef3831aa1bd5553b486803e83251590ab7ff35a117cf6aad38`, `weights_only=True` e sem código remoto.
- [E5-large oficial fixado](https://huggingface.co/intfloat/multilingual-e5-large/tree/3d7cfbdacd47fdda877c5cd8a79fbcc4f2a574f3): `3d7cfbdacd47fdda877c5cd8a79fbcc4f2a574f3`, média mascarada, prefixos `query: ` / `passage: `; SafeTensors SHA-256 `020afdebf2762b29fcaf286629a96c3b3b65af241f6a08226b1cfee60a21def6`.

Ambos: 1024D, L2, CUDA FP32/batch1, tokenizer sem truncamento, teto efetivo declarado de 512 tokens, documentos ≤1024 bytes, questão ≤8192 bytes, teto de 4 GiB de alocação PyTorch e 5 s por encode. Sem padding/truncamento de vetores, quantização, CPU fallback, reranker ou threshold de qualidade ajustável. Cosine interna por chunk, deduplicação pelo melhor chunk de cada função, desempate por chunk_id. O provider é isolado, sem import/composição em Talk, API ou banco.

Híbrido: regra pré-declarada escolheu E5 por maior número de acertos totais nos dois pools; os resultados individuais continuam explícitos. RRF com pesos iguais e `k=60` sobre ranks de função no mesmo pool, desempate pela ordem densa e depois símbolo. Reutilizou rankings da execução E5, com **zero nova inferência**. O adaptador lexical offline preserva a política existente de `lexicalAgentLookup` (primeiros 512 code units, oito tokens alfanuméricos únicos de 2–48 caracteres, OR substring, ordem de identificador, limite cinco), usando somente os nomes/identificadores dos mesmos fixtures técnicos. Não é consulta à tabela agents, busca lexical de produção sobre código ou BM25; não mistura ranks técnicos e operacionais. A regressão observada pertence a este candidato declarado, sem extrapolar para outras políticas lexicais.

## Resultado por caso

Rank 1 é PASS; qualquer outro rank é FAIL. Perguntas e rankings completos, fontes vencedoras, marcadores de tentativa e métricas estão no [resultado estruturado](../../trust-assurance/ta-002b/results.json), SHA-256 `9078835f9e014a479a044016f32a073cfb0e1a66756550d55d3f3235f8131619`.

| Pool | Fonte esperada | BGE rank | E5 rank | Híbrido rank |
|---|---|---:|---:|---:|
| Original | verify_snapshot | 1 | 1 | 1 |
| Original | strict_object | 3 | 3 | 2 |
| Original | verify_parameters | 1 | 1 | 1 |
| Original | resolve_snapshot | 1 | 1 | 1 |
| Original | require_cuda | 1 | 1 | 1 |
| Original | parse_question | 1 | 1 | 2 |
| Original | do_POST | 1 | 1 | 2 |
| Original | local_headers | 1 | 1 | 1 |
| Original | respond | 1 | 1 | 2 |
| Original | require_token | 1 | 1 | 1 |
| Original | decode_json | 1 | 1 | 1 |
| Original | do_GET | 1 | 1 | 1 |
| Independente | load_manifest | 1 | 1 | 1 |
| Independente | embedding_response | 1 | 1 | 1 |
| Independente | load | 1 | 1 | 1 |
| Independente | embed | 2 | 1 | 1 |
| Independente | health | 7 | 7 | 7 |
| Independente | get_request | 1 | 1 | 1 |
| Independente | process_request | 1 | 1 | 1 |
| Independente | process_request_thread | 2 | 1 | 1 |

Falhas concretas: BGE trocou `strict_object` por `decode_json`, `embed` por `embedding_response`, `health` por `load_manifest` e `process_request_thread` por `process_request`. E5 trocou `strict_object` por `respond` e `health` por `load`. O híbrido não resolveu as duas falhas E5 e introduziu três regressões adicionais (`parse_question`/`do_POST` → `require_token`; `respond` → `decode_json`). Mesmo o mínimo inicial de 7/8 não aprovaria E5, porque original permaneceu 11/12; o critério efetivamente aplicado foi o 8/8 escolhido antes da execução.

## GPU, segurança e limites da prova

| Medida | BGE-M3 | E5-large |
|---|---:|---:|
| Encodes reais (69 documentos + 20 questões, sem warmup) | 89 | 89 |
| Maior número de tokens efetivamente processado | 127 | 129 |
| Máximo encode observado | 531,47 ms | 340,23 ms |
| Pico de alocação CUDA PyTorch | 2.286.451.712 bytes | 2.254.954.496 bytes |
| Tempo de execução registrado pelo harness | 34,47 s | 15,26 s |
| Tentativas de rede durante inferência | 0 | 0 |
| Encodes após fonte/tenant/espaço recusados | 0 | 0 |

RTX 4050 Laptop, driver 572.83, 6.141 MiB totais; Python 3.11.5 / torch 2.9.1+cu126 e demais versões qualificadas verificadas. Métricas sequenciais locais não são SLO/capacidade de produção. Os dois modelos foram descarregados com o encerramento de seus processos; não há servidor novo. Aquisição: somente GETs públicos por revisão, sem Authorization/Cookie, corpus, conteúdo de código, perguntas ou credenciais enviados; tamanho, SHA-256 LFS ou blob Git verificados. Inferência: APIs socket de conexão/DNS negadas, Hub/Transformers offline, sem upload ou persistência de vetores/scores. Aviso nativo do PyTorch sobre redirects em Windows foi somente diagnóstico, sem falha de qualificação.

Verificações aplicáveis, sem média que dispense uma falha:

- **17/17 testes Python**: fonte não admitida, tenant/revisão/locator/texto adulterados, cinco campos de espaço, vetores inválidos/zero/não finitos, limite de contexto/conteúdo, falha de provider sem vetor sintético, regras lexicais/RRF e ranking. Doubles somente nos testes de fronteira, nunca como prova semântica.
- **10/10 negações com cada runtime real**, antes de qualquer forward de fonte negada: tenant da chamada, tenant/revisão/locator adulterados, fonte fora do manifesto e cada campo do espaço. Nenhuma chamada ao encoder nesses casos. O híbrido reutiliza as admissões da execução densa e teve testes próprios de fusão; não alega nova rodada GPU de segurança.
- **111/111 testes existentes de aplicação**: 9 TA-002a e 102 principal/sessão, incluindo identidade forjada, sessão revogada, recusa de fonte e ausência de fallback. Logs `a9766121-3bb1-43cb-87e4-0d6b6eec6aee-{0,1}.log`, sem alterações de inputs após PASS.
- **53 subcasos SR2-A2 selecionados + teste pai PASS** em PostgreSQL 17.11/pgvector 0.8.7 descartável; 86 subcasos fora da seleção explicitamente SKIP. Tenant cruzado/FK bypass, principal inválido/epoch/expiração/inatividade/movimento, espaço exato, autorização de escopo e fonte/disclosure revogada. Log `82234f7b-1051-4fba-b74f-420d4c4eacb9-0.log`; duração total 32,32 s, cluster encerrado e removido pelo helper. Esse teste preserva o horizonte histórico A2 de 105 arquivos, não é replay de todo o catálogo atual nem prova hosted.

O [mapa P01–P11 do plano](../../trust-assurance/ta-002b/qualification-plan.json) separa a qualificação de provider/projeção (P02–P04/P07–P10 aplicáveis) da integração/população/explicação Talk/composer A5 pendente (P01/P05/P06/P11 conforme aplicabilidade). Não há PASS de paridade integral, produção ou P12; os testes locais de admissão não tornam o provider fonte de autoridade de sessão/SQL. V3/MiniLM e MPNet históricos já eram multilíngues: os resultados não isolam idioma como causa única, nem provam impossibilidade geral de busca semântica. Provam o NO-GO destes três candidatos e configurações, neste corpus fixo.

## Entrega e estado

`EV-TA-002A-TEST` está no master com atribuição expressa à consulta read-only de Carlos em 30/11 no TEST `zkqfvqwqdypgpzauzinw`: agent RPC anon/authenticated false, service_role true; coding RPC ausente. B1/B2 contidos na aplicação (#104), catálogo canônico (#105) e TEST (relato). Nenhuma consulta hosted foi realizada nesta tarefa.

Escopo final: harness/adaptador/aquisição explícita local, testes, documentos, corpus preservado, manifests e relatório. Zero alteração de migrations, produção, caller Talk, contenção TA-002a, autoridade canônica ou deploy. Uma execução por candidato, marcadores exclusivos sem sobrescrita; nenhuma repetição, tuning ou modelo adicional após os resultados. A normalização LF ocorreu antes da inferência. O checkpoint STOP anterior permanece histórico e é sucedido pela resolução de Carlos e este NO-GO.

Verificação final documental e publicação são registradas no master/handoff. Estado: **A4 BLOCKED / TA-002b NO-GO**, paridade Talk NOT_ACHIEVED, S1B/TA-002/M17.5 OPEN, readiness/M18 HOLD, Voyage QUARENTENA. PR para revisão, **sem merge**. Próxima ação exclusivamente de Carlos: decidir contenção LX03 e backlog de paridade semântica.
