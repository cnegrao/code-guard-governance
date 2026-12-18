# EV-RM-1a — Passo 0: inventário das 24 fontes S3C

Data: 16/12/2026. Base: main@c40f5af372a6a5200a890a23088ac6cdaaadf04b.
Inventário escrito **antes de qualquer migration RM-1a**.
DEC-TA-003-RM1A-LEDGER-HEAD resolveu o STOP do head.

## Método e privilégios comuns

Cadeia mergeada reaplicada no harness descartável existente, PG17.11/pgvector 0.8.7,
como postgres NOSUPERUSER/BYPASSRLS; nenhum banco hosted ou ambiente TEST.
24 tabelas consultadas em pg_class, pg_attribute, pg_constraint, pg_trigger,
pg_rewrite, pg_policies e has_table_privilege. Recibos brutos locais:
.artifacts/agent/rm1a-source-catalog.json, rm1a-routines.json, rm1a-inventory.log;
coletor rm1a-inventory.ts. Busca complementar em todo o SQL das migrations,
rotinas efetivas e código de produto apps/, packages/, graphos-complete/.
Testes e artefatos históricos não são classificados como fluxo real.

Todas as 24 tabelas: owner postgres, RLS habilitado; anon/authenticated sem
INSERT/UPDATE/DELETE. service_role é BYPASSRLS no perfil efetivo; as policies
ALL/true herdadas não anulam revogações de ACL nem regras de rewrite.
Nos resultados abaixo “U/D regra” significa DO INSTEAD NOTHING: a instrução
é aceita, mas não altera/remove linhas (não é erro de permissão). Owner também
passa pelas regras. Nas tabelas sem regra, postgres pode efetuar DML.
“D possível” é capacidade técnica, não evidência de uso real.

As roles NOLOGIN de intake/propose têm somente as concessões específicas:
intake insere aquisição/candidato/evidência/assertion/suporte/proposta e atualiza run;
propose insere outbox e atualiza review_subjects para PROPOSED. RLS correspondente
restringe os comandos dessas roles; elas não têm DELETE nas 24 fontes.

## Inventário por tabela

PK é transcrita do catálogo, inclusive PKs globais que não contêm organisation_id.
Volumes descrevem cardinalidades do código, não telemetria hosted nem benchmark.
Não há limite fixo “típico” de N no contrato; não se inventa uma média operacional.

| Origem | PK | UPDATE hoje / fluxo real | DELETE hoje / fluxo real | Tempos próprios (timestamptz) | Volume por gravação |
|---|---|---|---|---|---|
| acquisition_runs | (run_id) | Sim: complete_acquisition_run / discovery_machine_complete_run_v1 (estado, contagens, conclusão). service_role tem grant UPDATE. | DELETE tecnicamente possível por service_role/owner. Nenhum DELETE real localizado. | started_at, completed_at, created_at, updated_at | 1 abertura + 1 conclusão por run; N candidatos/assertions/evidências dependentes. |
| discovery_candidates | (organisation_id, candidate_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | created_at | 0..N por descoberta; 1 por chamada record_discovery_candidate. |
| discovery_evidence | (organisation_id, evidence_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | captured_at, created_at | 0..N por descoberta; 1 por RPC de registro. |
| source_assertions | (organisation_id, assertion_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | snapshot_observed_at, observed_at, synced_at, recorded_at, created_at | 0..N por descoberta; 1 por RPC de registro. |
| source_assertion_evidence | (organisation_id, assertion_id, evidence_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | Nenhum | 0..N vínculos conforme conjunto declarado no assertion/decisão. |
| canonical_objects | (canonical_object_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | created_at | 1 por CREATE_NEW; 0 em MATCH_EXISTING. |
| canonical_relationships | (relationship_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | valid_from, valid_to, recorded_at, created_at | 1 por estado/materialização de relação. |
| canonical_normalized_object_mappings | (mapping_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | valid_from | 1 por materialização CREATE_NEW/MATCH_EXISTING de objeto. |
| materialization_operations | (materialization_operation_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | applied_at, created_at | 1 por aplicação de decisão; replay idempotente não insere novamente. |
| outbox_events | (outbox_event_id) | UPDATE de delivery_status/delivered_at/delivery_attempts/last_delivery_error é permitido; nenhum consumidor de entrega com UPDATE foi localizado no produto versionado. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | occurred_at, created_at, delivered_at | 1 evento por comando/transição/materialização; pode haver vários eventos no mesmo comando composto. |
| reconciliation_decisions | (decision_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | decided_at, recorded_at | 1 por decisão/invocação/autorização conforme comando governado; conjuntos auxiliares 0..N. |
| reconciliation_decision_assertions | (decision_id, assertion_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | Nenhum | 0..N vínculos conforme conjunto declarado no assertion/decisão. |
| reconciliation_decision_evidence | (decision_id, evidence_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | Nenhum | 0..N vínculos conforme conjunto declarado no assertion/decisão. |
| reconciliation_decision_merge_members | (decision_id, candidate_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | Nenhum | 0..N membros por decisão de merge. |
| reconciliation_invocations | (invocation_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | requested_at, recorded_at | 1 por decisão/invocação/autorização conforme comando governado; conjuntos auxiliares 0..N. |
| authorization_decisions | (authorization_decision_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | evaluated_at, recorded_at | 1 por decisão/invocação/autorização conforme comando governado; conjuntos auxiliares 0..N. |
| review_subjects | (review_subject_id) | Sim: apply_review_transition; discovery_machine_propose_v1 altera o estado via caminho de proposta. service_role tem grant UPDATE. | DELETE tecnicamente possível por service_role/owner. Nenhum DELETE real localizado. | detected_at, created_at, updated_at | 1 sujeito por finding/identidade; 1 UPDATE por transição/proposta. |
| agent_version_technical_profiles | (organisation_id, canonical_object_id) | Sim: materialize_agent_version_technical_profile_governed_v1 chama materialize_agent_version_technical_profile (upsert de enriquecimento; sem apagar suporte). service_role sem grant UPDATE; somente owner/caminho privado. | DELETE tecnicamente possível por owner; service_role sem grant. Nenhum DELETE real localizado. | created_at, updated_at | 1 perfil por versão canônica; INSERT inicial e upsert no primeiro materialize; 1 upsert por enriquecimento. |
| agent_version_technical_profile_proposals | (organisation_id, proposal_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role tem grant UPDATE. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | created_at | 1 proposta por candidato AgentVersion; replay idempotente preserva a existente. |
| agent_version_technical_profile_proposal_field_assertions | (organisation_id, proposal_id, field_name, assertion_id) | UPDATE tecnicamente possível; nenhum fluxo de UPDATE localizado. service_role tem grant UPDATE. | DELETE tecnicamente possível por service_role/owner. Nenhum DELETE real localizado. | Nenhum | 0..N vínculos por campo, conforme conjuntos de suporte recebidos; INSERT ON CONFLICT DO NOTHING. |
| agent_version_technical_profile_proposal_field_evidence | (organisation_id, proposal_id, field_name, evidence_id) | UPDATE tecnicamente possível; nenhum fluxo de UPDATE localizado. service_role tem grant UPDATE. | DELETE tecnicamente possível por service_role/owner. Nenhum DELETE real localizado. | Nenhum | 0..N vínculos por campo, conforme conjuntos de suporte recebidos; INSERT ON CONFLICT DO NOTHING. |
| agent_version_technical_profile_field_assertions | (organisation_id, canonical_object_id, field_name, assertion_id) | UPDATE tecnicamente possível; nenhum fluxo de UPDATE localizado. service_role sem grant UPDATE; somente owner/caminho privado. | DELETE tecnicamente possível por owner; service_role sem grant. Nenhum DELETE real localizado. | Nenhum | 0..N vínculos por campo, conforme conjuntos de suporte recebidos; INSERT ON CONFLICT DO NOTHING. |
| agent_version_technical_profile_field_evidence | (organisation_id, canonical_object_id, field_name, evidence_id) | UPDATE tecnicamente possível; nenhum fluxo de UPDATE localizado. service_role sem grant UPDATE; somente owner/caminho privado. | DELETE tecnicamente possível por owner; service_role sem grant. Nenhum DELETE real localizado. | Nenhum | 0..N vínculos por campo, conforme conjuntos de suporte recebidos; INSERT ON CONFLICT DO NOTHING. |
| agent_version_technical_profile_materializations | (organisation_id, materialization_id) | U/D regra: UPDATE sem efeito; nenhum UPDATE real. service_role sem grant UPDATE; somente owner/caminho privado. | Regra DELETE sem efeito. Nenhum DELETE real localizado. | applied_at, created_at | 1 por aplicação de proposta; replay idempotente não insere novamente. |

## Fontes técnicas / resultado do gate DELETE

- governança e transições: supabase/migrations/20260905060000_governance_persistence_v1.sql
  (review_subjects, autorização/decisão/invocação/suporte/outbox; regras linhas 446–510,
  apply_review_transition UPDATE na linha 815); apps/dashboard/lib/governance/persistence.ts.
- canonização: 20260906120000_canonical_materialization_v1.sql (objetos, relações,
  operações e respectivas regras); mappings normalizados: 20260907130000_reconciliation_materialization_workspace_v1.sql.
- aquisição: 20260906180000_discovery_intake_v1.sql (regras 280–293, conclusão UPDATE 459);
  apps/dashboard/lib/governance/discovery-intake-persistence.ts; caminho de máquina
  20261003011750_discovery_machine_s3_restricted_intake_v1.sql / rotina efetiva
  discovery_machine_complete_run_v1, com owner de intake privado.
- candidatos: 20260907120000_discovery_governance_input_persistence_v1.sql, regras 328–331.
- perfil: 20260908120000_agent_version_technical_profile_persistence_v1.sql; implementação
  efetiva governada em 20261109191942_agent_version_technical_profile_governed_mapping_v1.sql,
  linhas 292–354: suporte por UNION/INSERT, nunca delete-then-replace; upsert incrementa
  revision/updated_at somente para alteração real. Revogações das quatro tabelas
  governadas nas linhas 400–404; policies antigas permanecem, mas não concedem DML.

**Nenhum DELETE em fluxo real localizado nas 24 origens.** Não há DELETE FROM
nessas origens nas rotinas efetivas nem chamada .delete() de produto dirigida a elas.
Nas fontes sem regra DELETE existente a capacidade técnica não é usada pelo produto
versionado. Este é o levantamento do código/catálogo local da base, não uma afirmação
sobre scripts externos ou telemetria hosted. O gate explícito de DELETE real não
aciona STOP neste inventário; não foi bloqueado DELETE nesta etapa.

## Datas passadas — obrigação (e) para RM-1b

- acquisition_runs: leitura atual usa a única linha com status/contagens/updated_at atuais.
  Após concluir um run, a versão anterior RUNNING desapareceu da origem; uma projeção
  versionada conserva ambas e pode selecionar a anterior em corte antigo. RUN continua
  temporalmente UNKNOWN; recibo LIVE não promove prova de conclusão.
- review_subjects: transições alteram state/revision/updated_at; a leitura atual observa
  a linha corrente e não reconstrói revisões antigas. O read model preservará versões
  de cada UPDATE efetivo. REVIEW continua sem prova temporal imutável própria.
- agent_version_technical_profiles: enriquecimento muda referências/revision/updated_at.
  O leitor atual filtra created_at e obtém o perfil corrente mesmo em corte anterior
  ao enriquecimento; versões projetadas permitem selecionar estado anterior. Também
  há upsert sem alteração semântica, ainda assim cada UPDATE efetivo deve projetar
  versão nova. A disponibilidade do conteúdo antigo para hidratação deve ser decidida
  no contrato RM-1b; digest sozinho não reconstrói metadados antigos.
- outbox_events: entrega pode mudar metadados operacionais, mantendo núcleo imutável;
  o oráculo usa created_at/payload_hash como suporte do mapping, sem reconstruir
  histórico de entrega. Projeção registra cada UPDATE efetivo, mesmo sem efeito
  semântico no payload Hub. Não foi localizado worker real que faça esse UPDATE.
- quatro junctions de suporte de perfil/proposta sem regra de imutabilidade: UPDATE
  é tecnicamente possível (as duas governadas somente via owner), mas o produto usa
  somente INSERT monotônico. Se owner alterar um vínculo, o leitor atual não preserva
  sua versão anterior; o modelo versionado a preservaria. Colunas temporais próprias
  ausentes: não emprestar tempos do perfil/proposta nem promover BACKFILL/LIVE.

Nenhuma diferença temporal passada foi “corrigida”; é decisão de Carlos na RM-1b.
Demais fontes têm UPDATE neutralizado por regra; não há nova versão efetiva por
instrução que afetou zero linhas.
