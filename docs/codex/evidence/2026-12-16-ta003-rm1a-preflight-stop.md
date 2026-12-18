# EV-RM-1a — STOP por conflito do ledger head

Data: 16/12/2026. Estado: **BLOCKED antes da implementação e do inventário**.
Baseline: `origin/main@c40f5af372a6a5200a890a23088ac6cdaaadf04b`
(PR #129 / RM-0 integrado). Branch `ta-003-rm-1a`, worktree isolada
`.worktrees/ta-003-rm-1a`; checkout original e suas alterações preservados.

Autorização: pedido explícito de Carlos nesta sessão para RM-1a: inventário das
24 fontes S3C antes da migration; modelo, triggers, backfill, provas locais e PR;
leitor S3C inalterado; sem hosted/deploy. O pedido determina STOP por conflito
de requisito/arquitetura. Nenhuma exceção arquitetural foi inferida.

## CONFLICT-TA003-RM1A-001 — head mutável versus cinco tabelas append-only

Fontes na baseline:

- [ADR, decisão 3](../../architecture/ADR-GOVIA-TA003-HUB-READ-MODEL-v1.md#decision),
  linhas 56–62: o próximo `ledger_seq` vem do head por organização sob row lock.
- [ADR, MER](../../architecture/ADR-GOVIA-TA003-HUB-READ-MODEL-v1.md#logical-model-3nf),
  linhas 87–89: `HUB_RM_LEDGER_HEAD` tem PK somente `organisation_id` e
  `last_seq bigint not null`.
- Mesmo ADR, linhas 136–139: **“Every table: append-only (UPDATE/DELETE revoked
  from every role and blocked by trigger)”**. O pedido RM-1a repete explicitamente
  o bloqueio UPDATE/DELETE nas cinco tabelas.

Com uma linha por organização, avançar o contador `last_seq` exige UPDATE.
INSERT de outra linha para a mesma organização viola a PK; DELETE/INSERT viola
o bloqueio de DELETE. O row lock serializa acessos, mas não altera `last_seq`.
Uma função SECURITY DEFINER não elimina a execução do trigger de bloqueio.
Deixar `last_seq` constante e calcular a sequência em outra estrutura mudaria
a semântica do head; não foi adotado como exceção implícita.

**Dono da decisão: Carlos / arquitetura.** Proposta para decisão, ainda não
autorizada: permitir avanço de `last_seq` somente pela projeção privada no head,
sob lock no trigger adiado; manter DELETE bloqueado no head, as quatro tabelas
históricas append-only, owner postgres, RLS sem policies e nenhum grant aos
papéis de aplicação. Alternativamente, definir outro MER para o head.

## Estado das entregas e verificações

- Preflight PASS após corrigir impedimento de sandbox (`spawnSync git EPERM`)
  com execução autorizada fora dele. Sessão
  `4117e9f1-7504-4a5d-8a30-d4bc775ed797`; alvo informativo 90 minutos ativos;
  tempo ativo da plataforma indisponível.
- 141 migrations históricas preservadas no preflight; digest de árvore
  `d8f7e5d65fc56073f5bbda46fb5703a95aa38beeb1bd753571e0469e442bea4f`.
  Isso é a baseline da cadeia, não um hash de migration nova.
- Inventário das 24 origens: **NOT_RUN** pelo STOP anterior à investigação das
  fontes; nenhum parecer sobre uso real de DELETE, grants, RLS ou volumes.
- Migration, gatilhos, backfill e trava SHA-256 sucessora: **NOT_STARTED**.
- Provas (a)–(f), integração, regressão e 4/4 checks: **NOT_RUN**;
  sem candidato de implementação, não há resultado funcional a declarar.
- Somente este evidence doc e registro aditivo no master; leitor
  `hub_read_tenant_support_v1`, ADR e migrations intactos.
- Nenhum commit, push, PR, acesso a banco, hosted ou deploy neste checkpoint.

Próxima ação única: decisão explícita de Carlos para resolver
`CONFLICT-TA003-RM1A-001`; depois retomar pelo inventário obrigatório, antes de
escrever qualquer migration. Este documento registra evidência técnica de STOP;
o status de gestão permanece exclusivamente no `GOVIA_MASTER.md`.

## Resolução — 16/12/2026

Carlos aprovou explicitamente a decisão do arquiteto
`DEC-TA-003-RM1A-LEDGER-HEAD`: conflito 001 RESOLVIDO. Head é controle, nunca
evidência; somente a projeção privada SECURITY DEFINER/postgres pode avançar
last_seq por incremento positivo, inicializando a linha com INSERT ON CONFLICT
DO NOTHING; guarda bloqueia alterações de outras colunas e DELETE. As quatro
tabelas históricas continuam estritamente append-only; nenhum grant ao app.
ADR corrigido no mesmo candidato. Este STOP é histórico e não impede a retomada
do inventário obrigatório; sessão e tentativas preservadas.
