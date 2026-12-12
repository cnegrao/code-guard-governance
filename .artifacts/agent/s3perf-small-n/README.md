# S3-PERF — diagnóstico S3C em volumes pequenos

Autorização de Carlos em 12/12/2026: publicar a branch existente, nenhum PR, nenhum ajuste de código; somente S3C 250/500/1.000/2.000, uma execução por volume, timeout de 60 s, planos e tabela por nó; commit/push dos artefatos na mesma branch e parar.

O primeiro push publicou `7ca468fb229d4af6a5de6503ea94687b9f4e2ace` em `origin/ta-003-s3-perf`. Nenhum arquivo de aplicação, teste, migration, guard, configuração ou master foi editado nesta rodada. Somente este diretório de diagnóstico é adicionado ao Git (com -f porque .artifacts é ignorado). Migration LF SHA-256 `8cc240315b3fcf17d48129cb112e83a49d20174c4fd9a1400b3da8472780d0bc`, igual ao candidato publicado.

## Execuções

PG17.11 real em clusters locais descartáveis separados, work_mem=16MB, statement_timeout=60s. Mesmo fixture e motor do candidato, sem mudança de estatísticas/configuração para corrigir resultados. Cada cluster executa o fixture e VACUUM ANALYZE existentes antes do único ponto medido. O template mínimo é verificado no preparo; não é uma execução medida de nenhum dos quatro volumes.

EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON) explícito sobre o wrapper completo como service_role. auto_explain registra o SQL interno completo de aquisição/validação/payload; log_timing=on, log_buffers=on, log_nested_statements=on, log_min_duration=100ms. Microconsultas internas abaixo desse limiar não são capturadas separadamente. A árvore SQL principal de 250 está completa; sem amostragem de nós dessa árvore. As medições incluem o custo da instrumentação solicitada e não são medianas nem novos testes de aceite.

| Chaves | Chamadas medidas | Resultado | Wrapper (ms) | Instrução EXPLAIN, execução (ms) | Plano completo |
|---:|---:|---|---:|---:|---|
| 250 | 1 | WIRE admitido | 11,533.753 | 11,613.487 | sim |
| 500 | 1 | 57014 / timeout 60 s | indisponível | censurado a 60.000 | não emitido |
| 1000 | 1 | 57014 / timeout 60 s | indisponível | censurado a 60.000 | não emitido |
| 2000 | 1 | 57014 / timeout 60 s | indisponível | censurado a 60.000 | não emitido |

250: 7383 membros, 8,752,054 bytes, 250 raízes clonadas confirmadas no payload. A checagem ocorre na própria invocação medida; não há segunda chamada para obter o resultado.

As quatro chamadas são distintas e únicas: 250/500 em measurement.json, 1.000/2.000 em remaining.json. 500 terminou por timeout e o coletor inicial encerrou o cluster; a continuação executou somente os dois volumes ainda não tentados, já explicitamente autorizados, sem repetir 250/500. O erro inicial de setup (schema pg_temp) está preservado em run.json; ocorreu antes de qualquer EXPLAIN medido. O coletor local foi corrigido para inicializar o namespace temporário e conceder acesso pelo nome real, sem mudar o produto.

## Tabela por nó e razões

- [Tabela completa, todos os nós](nodes.md)
- [CSV com loops, linhas/loop, removidas, buffers e todas as razões](nodes.csv)
- [JSON com identidades/caminhos e valores completos](nodes.json)
- [Planos internos completos de 250](nested-plans-250.json), [plano externo completo de 250](outer-250.json)
- Logs originais nested-N.log, SQL exato query-N.sql e recibos de execução neste diretório. Arquivos outer vazios indicam que a consulta foi cancelada antes de emitir o JSON; não são planos vazios bem-sucedidos.

A tabela usa loops × linhas por loop. W = loops × (linhas retornadas + removidas por filtro + removidas por join), um indicador de trabalho de tuplas; não uma contagem global sem duplicidade. T = Actual Total Time por loop × loops, tempo inclusivo. Custo estimado do planner está separado no CSV. Linhas/removidas por loop são médias arredondadas do próprio PostgreSQL; produtos e razões têm essa precisão limitada. Tempos/buffers de pais e filhos não são somados. Mudanças de topologia produzem linhas distintas, não alinhamento presumido de nós diferentes.

**Não há par consecutivo com dois planos concluídos. Portanto nenhuma razão de custo por nó é calculável.** Os campos 250→500, 500→1.000 e 1.000→2.000 ficam indisponíveis; isso não significa custo linear, zero crescimento ou ausência de nós acima de 2×. O gerador marca em negrito todo W/T >2× quando há dois valores observados, mas neste corpus não existe comparação elegível. Não substituímos planos reais por estimativas/extrapolações.

O tempo de conclusão da instrução instrumentada 500 é censurado em 60 s, enquanto 250 terminou em 11,613487 s: limite inferior de crescimento do conjunto da instrução **> 5.166×** na primeira duplicação. Esse limite não atribui crescimento a um nó específico; nas demais duplicações ambos os pontos são censurados e a razão também não é determinada.

## Nós de maior trabalho observado em 250

| ID | Nó / contexto | Loops | Linhas/loop | Linhas visitadas (L×R) | Tempo inclusivo (ms) | Razões por volume |
|---|---|---:|---:|---:|---:|---|
| N0376 | CTE Scan / CTE=admission_vertices / alias=p_17 / InitPlan 115 | 8,905 | 7,383 | 65,745,615 | 2,707.12 | indisponíveis |
| N0368 | CTE Scan / CTE=nodes / alias=target / SubPlan 112 | 5,343 | 7,383 | 39,447,369 | 2,869.191 | indisponíveis |
| N0374 | Nested Loop / join=Left / InitPlan 115 | 1 | 8,905 | 8,905 | 5,632.019 | indisponíveis |
| N0367 | SubPlan 112 / Hash Join / join=Right Anti / SubPlan 112 | 7,383 | 0 | 0 | 5,374.824 | indisponíveis |

A checagem de arestas em InitPlan 115 escolheu Nested Loop no lado pai: 8.905 passagens completas por admission_vertices (7.383 linhas/passagem), com 65.736.710 pares removidos pelo join no pai. Igualdade na cláusula de join não garantiu um hash join nesse plano. A checagem de dependências SubPlan 112 é executada por nó; nodes target foi varrido 5.343 vezes, com 7.383 linhas/passagem. Esses são custos medidos em 250, não uma prova da razão de crescimento por nó nos volumes cancelados.

Os dois grupos têm tempos inclusivos de aproximadamente 5,6 s (checagem de arestas) e 5,4 s (dependências). As varreduras filhas aparecem nesses totais; não se somam novamente. Nenhuma mudança de SQL, índice, timeout ou configuração foi feita para alterar esses planos.

## Limites e fechamento

Os resultados contrariam a premissa de que todos os quatro volumes terminariam dentro de 60 s. Somente 250 produziu planos completos; os demais foram executados uma vez e cancelados no limite, sem extensão ou repetição. Não se obtém tabela comparativa empírica completa quando faltam três planos. Não houve hosted, deploy, PR ou ajuste de código. O STOP de aceite 4k/20k permanece histórico e não foi reexecutado; esta rodada é somente o diagnóstico adicional solicitado.

Os arquivos de texto foram normalizados para LF antes do commit; sha256.json corresponde a esses bytes versionados, evitando diferenças de checkout CRLF/LF. Nenhum conteúdo de plano foi removido.
