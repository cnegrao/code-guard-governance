# EV-RM-1a — candidato local / STOP no critério (a)

Data: 17/12/2026. Branch `ta-003-rm-1a`, base/HEAD
`c40f5af372a6a5200a890a23088ac6cdaaadf04b`, worktree isolada
`.worktrees/ta-003-rm-1a`. Estado: **IMPLEMENTAÇÃO LOCAL / NÃO QUALIFICADA;
BLOCKED por CONFLICT-TA003-RM1A-003**. Sem commit/push/PR, hosted ou deploy.

DEC-TA-003-RM1A-LEDGER-HEAD e DEC-TA-003-RM1A-BITEMPORAL estão registradas no
master e aplicadas ao ADR. Conflitos 001/002 resolvidos; não foram reabertos.
Admissão não é pré-calculada; não há HUB_RM_NODE_ADMISSION.

## Implementação preparada

[Migration sucessora exata](../../../supabase/migrations/20261216010000_ta003_rm1a_s3c_bitemporal_graph_v1.sql),
SHA-256 LF `47cb36eef219d6668dd332eb31dcd5ffc7aaf7881507270c325e3db4c8b0eb94`:

- Head de controle monotônico; node, edge e subject_member append-only.
- 24 constraint triggers AFTER INSERT OR UPDATE, DEFERRABLE INITIALLY DEFERRED,
  ALWAYS; entradas SECURITY DEFINER privadas, search_path pg_catalog,pg_temp,
  sem grants de aplicação. DELETE de origem bloqueado após o inventário sem
  fluxo real de DELETE. Regras históricas não foram alteradas.
- Versões de cada NEW, PK de origem exata, hash do estado da origem, datas
  exclusivamente próprias, referências e arestas tenant-bound, FKs reais.
- RLS sem policies, owner postgres, sem acesso de anon/authenticated/service_role.
  Head só avança last_seq pela projeção; outras colunas/DELETE/TRUNCATE rejeitados.
- Backfill por conjuntos e joins por igualdade; WITH RECURSIVE/UNION para
  membership, seguro contra ciclos, sem subselect correlacionado. BACKFILL
  não é prova temporal; LIVE também não promove componentes por inferência.
- Comentários em tabelas, colunas, índices, constraints, funções e triggers.
  Trava nome/hash da cadeia com teste de prefixo congelado, omissão, duplicação,
  reorder, mutação, nome extra e arquivo não regular. 141 migrations históricas
  e definição instalada do leitor S3C preservadas.

[Passo 0](2026-12-16-ta003-rm1a-inventory.md) foi entregue antes da migration.
Obrigação (e), diferenças históricas de UPDATE, permanece documental para RM-1b.
Leitura nova, admissão e hipótese 20.000 chaves ≤2 s continuam na RM-1b.

## CONFLICT-TA003-RM1A-003 — fronteira registrada versus vínculos sem tempo próprio

**O teste correto do critério (a) falhou.** A decisão 3 do ADR manda resolver
recorded_cutoff → hwm e limitar o grafo por ledger_seq. O S3C atual inclui vínculos
sem tempo próprio mesmo quando inseridos depois do cutoff, retornando-os como
UNKNOWN. Aplicar hwm à projeção exclui esses novos registros do recorte anterior.

Não é perda de projeção: os novos nós e arestas estão armazenados. Não é a
admissão do conflito 002: a comparação é só de identidades de nós/arestas. Não
é diferença por UPDATE já reservada em (e): houve apenas dois INSERTs depois
do cutoff. Nenhum tempo de outra entidade foi copiado para esses vínculos.

### Contraprova executada

[Teste reproduzível](../../../apps/dashboard/tests/postgres-m16/ta003-rm1a-recording-frontier.test.ts)
reaplica a cadeia num PG17.11/pgvector 0.8.7 descartável e executa o caso temporal
já existente de suporte de proposta/perfil do S3C. Usa duas chamadas reais como
service_role à RPC instalada, sem alterar o leitor, e compara modelo/oráculo
no mesmo SELECT de verificação. O par temporal permanece fixo.

| Dado | Antes dos INSERTs | Depois dos INSERTs |
|---|---|---|
| effective_at e recorded_cutoff | 2026-12-17 00:12:05.781565-03 | iguais |
| hwm | 105 | 105 |
| Nós do oráculo | 29 | **31** |
| Nós do modelo filtrado | 29 | **29** |
| Arestas do oráculo | 35 | **39** |
| Arestas do modelo filtrado | 35 | **35** |

Os dois novos registros são
agent_version_technical_profile_proposal_field_assertions e
agent_version_technical_profile_proposal_field_evidence, no campo
behaviorFingerprint. A origem não possui coluna de tempo; a RPC retorna os dois
JUNCTIONs com temporal.state UNKNOWN e datas temporais NULL. A projeção armazena:

| Novo nó | ledger_seq | Recibo próprio LIVE | source_recorded_at / valid_from |
|---|---|---|---|
| PROPOSAL_ASSERTION | 106 | 2026-12-17 00:12:06.191865-03 | NULL / NULL |
| PROPOSAL_EVIDENCE | 110 | 2026-12-17 00:12:06.200831-03 | NULL / NULL |

Diferenças completas no [recibo JSON](2026-12-17-ta003-rm1a-recording-frontier.json),
SHA-256 `79ed0a7909ee729c92d77290785422205bc326a5d6008a61937ba3692ec9ef91`:
dois JUNCTIONs e quatro arestas (PROPOSAL → JUNCTION → ASSERTION/EVIDENCE).
Sem nós/arestas extras no modelo. O campo source_updates=0 do recibo refere-se
às alterações **entre as leituras**; a preparação inicial do fixture já havia
concluído seus runs antes do cutoff.

Log: `.artifacts/agent/f3272fe4-8dff-4241-8801-aeba3ea2aaca-0.log`;
runner `.artifacts/agent/rm1a-recording-frontier.log`, execução exit 1, um teste
FAIL, 22.184 s. O harness encerrou/removeu seu cluster; não houve retry após a
falha de critério. O teste e o filtro de ledger não foram afrouxados.

### Decisão necessária — dono arquiteto / Carlos

Manter a fronteira registrada e aceitar/documentar diferenças históricas também
para INSERTs de vínculos sem tempo próprio (além de UPDATEs), ou preservar a
população UNKNOWN do oráculo com exceção explícita ao filtro hwm para tais casos.
Nenhuma alternativa foi escolhida pelo executor. Usar recibo como limite de
população não foi tratado como autorização para promover temporal_state a PROVEN.
O uso de recibos por componente e o contrato da leitura continuam sob decisão
própria. A resolução 003 não foi incorporada ao ADR por inferência.

## Verificações e limites da evidência

- **78 testes estáticos PASS**: 60 da cadeia, 3 RM-1a (pin/comentários/escopo),
  15 contratos S3A–E. Dashboard typecheck PASS. Recibos
  `.artifacts/agent/1a2c501c-7a77-42a4-9b57-10b69dfd0ab8-{0,1,2,3}.log`.
- **10 testes PG de projeção PASS** no candidato SQL acima: catálogo/ACL/RLS,
  backfill, datas próprias, head monotônico, guarda de histórico, rollback no
  corpo e após projeção parcial, corpo sem lock do head, ordem de commit e
  outra organização independente enquanto um commit está retido.
- Na mesma execução, 24 permutações e 38 pares/casos de grafo (incluindo
  conflito 002, início/fim exclusivo valid_to e cutoff anterior) passaram.
  O comparador então ainda não aplicava hwm: esses resultados não substituem
  o aceite completo bitemporal corrigido.
- **16 testes S3C com a projeção PASS**, 151 comparações sem diferenças antes
  da correção da fronteira; resultado **preliminar/supersedido para (a)**.
  Log `.artifacts/agent/49c618e5-a425-484c-b717-def95bc32db2-1.log`; a prova PG
  anterior está em `...-0.log`. Os 17 ataques de referência estrangeira passam
  a ser rejeitados na gravação no modo RM-1a; o modo histórico do mesmo suite
  continua disponível sem instalar o modelo e conserva as asserções do leitor.
- **Depois de corrigir o comparador**, a contraprova acima falhou em (a).
  Não se declara o diferencial bitemporal completo PASS. Integração/final e
  PR/CI 4/4 não foram iniciados após o STOP.

Erros de harness preservados e corrigidos: Node/Git EPERM via sandbox; caminho
tsx relativo incompatível com cwd do runner; DDL de restauração de regras com
eventos pendentes (55006); sondas interativas sem terminador SQL antes dos
sentinels. As provas posteriores corretas não apagam essas tentativas. A primeira
sonda de barreira não adquiriu a advisory lock; não é falha do ledger. O status
FOCUSED_PASS do JSON parcial dessa tentativa não prevalece sobre seu exit 1;
o harness foi corrigido para registrar/parar no primeiro subteste falho.

## Custo de gravação — candidato inicial, não aceite do SQL atual

[12 amostras preservadas](2026-12-16-ta003-rm1a-write-cost.json), mediana de três
por cenário/fase, login de máquina real, abertura/conclusão de run, observação,
finding/candidato e criação de review, incluindo commits; provisão de identidades
e geração do corpus fora do timing. Volumes de 4/52 chaves do corpus existente.

| Chaves | Linha de base sem gatilho (ms) | Com gatilho (ms) | Acréscimo |
|---|---:|---:|---:|
| 4 | 4.556,766 | 4.668,070 | +2,44% |
| 52 | 49.451,220 | 44.682,182 | −9,64% |

Esses números pertencem ao candidato inicial
`df60fbeb0694729ae43ac8d2553940e7f03f412faea2a48981b7cf916b2ef9da`, anterior
à guarda adicional de binding. **Não qualificam (f) do candidato 47cb36e.**
A medição final não foi repetida depois da falha (a), em cumprimento ao STOP.
Não se mesclaram amostras de candidatos nem se declarou PASS de custo atual.

Sessão/preflight originais preservados; alvo ativo informativo de 90 minutos,
tempo ativo de plataforma indisponível. O STOP é por critério (a), não por tempo
de parede. Próxima ação única: decisão de Carlos sobre conflito 003, antes de
retomar provas/publicação. Leitor instalado, source grants, 141 migrations
históricas, checkout original e limites hosted/deploy permanecem preservados.

## Resolução — 18/12/2026

DEC-TA-003-RM1A-POPULATION, decisão do arquiteto aprovada por Carlos, fecha CONFLICT-TA003-RM1A-003: ledger_seq/hwm não filtra a população RM-1. Fontes sem base temporal imutável própria permanecem UNKNOWN e presentes como no oráculo. Fontes com base própria usam suas próprias datas. O teste dirigido passa a exigir 31 nós/39 arestas mesmo com hwm=105, sem diferenças de INSERT; os recibos e a falha acima permanecem históricos. Ver decisão no GOVIA_MASTER e no ADR; a nova execução será registrada na evidência final RM-1a.
