# S3C — tabela completa por nó

Cada célula N contém `loops × linhas por loop`. W é trabalho de tuplas: loops × (linhas + removidas por filtro + removidas por join). T é tempo inclusivo por loop × loops. Razões >2 em W ou T estão em negrito, inclusive nós com tempo muito pequeno. ∞ indica zero→positivo, não uma razão finita; — significa ausente/não executado/0÷0. Não se somam tempos ou buffers de pais e filhos. O CSV contém também as razões separadas de loops, linhas por loop, custo estimado e todos os buffers. Mudanças na árvore produzem linhas distintas em vez de alinhar nós diferentes.

| ID / nó / caminho | 250 L×R | 500 L×R | 1000 L×R | 2000 L×R | W 250→500 | W 500→1000 | W 1000→2000 | T 250→500 | T 500→1000 | T 1000→2000 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| N0001 CTE Scan / CTE=proof / alias=proof (assembly:0 root) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0002 CTE objects / Hash Join / join=Left (assembly:0 root/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0003 Seq Scan / rel=canonical_objects / alias=o (assembly:0 root/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0004 Hash (assembly:0 root/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0005 Seq Scan / rel=reconciliation_decisions / alias=d (assembly:0 root/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0006 CTE mappings / WindowAgg (assembly:0 root/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0007 Sort (assembly:0 root/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0008 Hash Join / join=Left (assembly:0 root/1/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0009 Hash Join / join=Left (assembly:0 root/1/0/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0010 Hash Join / join=Left (assembly:0 root/1/0/0/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0011 Hash Join / join=Left (assembly:0 root/1/0/0/0/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0012 Hash Join / join=Right (assembly:0 root/1/0/0/0/0/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0013 Seq Scan / rel=outbox_events / alias=ev (assembly:0 root/1/0/0/0/0/0/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0014 Hash (assembly:0 root/1/0/0/0/0/0/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0015 Hash Join / join=Left (assembly:0 root/1/0/0/0/0/0/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0016 Seq Scan / rel=canonical_normalized_object_mappings / alias=m (assembly:0 root/1/0/0/0/0/0/0/1/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0017 Hash (assembly:0 root/1/0/0/0/0/0/0/1/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0018 Seq Scan / rel=materialization_operations / alias=op (assembly:0 root/1/0/0/0/0/0/0/1/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0019 Hash (assembly:0 root/1/0/0/0/0/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0020 CTE Scan / CTE=objects / alias=o_1 (assembly:0 root/1/0/0/0/0/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0021 Hash (assembly:0 root/1/0/0/0/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0022 CTE Scan / CTE=objects / alias=parent (assembly:0 root/1/0/0/0/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0023 Hash (assembly:0 root/1/0/0/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0024 Seq Scan / rel=discovery_candidates / alias=c (assembly:0 root/1/0/0/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0025 Hash (assembly:0 root/1/0/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0026 Seq Scan / rel=reconciliation_decisions / alias=d_1 (assembly:0 root/1/0/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0027 CTE roots / CTE Scan / CTE=objects / alias=objects (assembly:0 root/2) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0028 CTE links / CTE Scan / CTE=mappings / alias=mappings (assembly:0 root/3) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0029 CTE relations / Index Scan / rel=canonical_relationships / alias=r / index=idx_canonical_relationships_target (assembly:0 root/4) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0030 CTE profiles / Hash Join / join=Inner (assembly:0 root/5) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0031 CTE Scan / CTE=roots / alias=o_2 (assembly:0 root/5/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0032 Hash (assembly:0 root/5/1) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0033 Seq Scan / rel=agent_version_technical_profiles / alias=p (assembly:0 root/5/1/0) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0034 CTE applications / Hash Join / join=Inner (assembly:0 root/6) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0035 Seq Scan / rel=agent_version_technical_profile_materializations / alias=m_1 (assembly:0 root/6/0) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0036 Hash (assembly:0 root/6/1) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0037 CTE Scan / CTE=profiles / alias=p_1 (assembly:0 root/6/1/0) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0038 CTE proposals / Seq Scan / rel=agent_version_technical_profile_proposals / alias=p_2 (assembly:0 root/7) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0039 SubPlan 9 / CTE Scan / CTE=applications / alias=m_2 (assembly:0 root/7/0) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0040 SubPlan 11 / CTE Scan / CTE=profiles / alias=g (assembly:0 root/7/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0041 CTE decision_ids / Recursive Union (assembly:0 root/8) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0042 Aggregate (assembly:0 root/8/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0043 Append (assembly:0 root/8/0/0) | 1 × 1020 | — | — | — | — | — | — | — | — | — |
| N0044 CTE Scan / CTE=roots / alias=roots (assembly:0 root/8/0/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0045 CTE Scan / CTE=links / alias=links (assembly:0 root/8/0/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0046 CTE Scan / CTE=relations / alias=relations (assembly:0 root/8/0/0/2) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0047 Hash Join / join=Inner (assembly:0 root/8/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0048 WorkTable Scan / CTE=decision_ids / alias=i (assembly:0 root/8/1/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0049 Hash (assembly:0 root/8/1/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0050 Hash Join / join=Inner (assembly:0 root/8/1/1/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0051 Seq Scan / rel=reconciliation_decisions / alias=d_2 (assembly:0 root/8/1/1/0/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0052 Hash (assembly:0 root/8/1/1/0/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0053 Seq Scan / rel=reconciliation_decisions / alias=m_3 (assembly:0 root/8/1/1/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0054 CTE decisions / Hash Join / join=Inner (assembly:0 root/9) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0055 CTE Scan / CTE=decision_ids / alias=i_1 (assembly:0 root/9/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0056 Hash (assembly:0 root/9/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0057 Seq Scan / rel=reconciliation_decisions / alias=d_3 (assembly:0 root/9/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0058 CTE candidates / Seq Scan / rel=discovery_candidates / alias=c_1 (assembly:0 root/10) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0059 SubPlan 15 / CTE Scan / CTE=decisions / alias=d_4 (assembly:0 root/10/0) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0060 SubPlan 17 / CTE Scan / CTE=proposals / alias=p_3 (assembly:0 root/10/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0061 SubPlan 19 / Hash Join / join=Inner (assembly:0 root/10/2) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0062 CTE Scan / CTE=decisions / alias=d_5 (assembly:0 root/10/2/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0063 Hash (assembly:0 root/10/2/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0064 Bitmap Heap Scan / rel=reconciliation_decision_merge_members / alias=j (assembly:0 root/10/2/1/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0065 Bitmap Index Scan / index=idx_reconciliation_decision_merge_members_org (assembly:0 root/10/2/1/0/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0066 CTE invocations / Hash Join / join=Inner (assembly:0 root/11) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0067 CTE Scan / CTE=decisions / alias=d_6 (assembly:0 root/11/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0068 Hash (assembly:0 root/11/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0069 Seq Scan / rel=reconciliation_invocations / alias=i_2 (assembly:0 root/11/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0070 CTE reviews / Hash Join / join=Semi (assembly:0 root/12) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0071 Seq Scan / rel=review_subjects / alias=r_1 (assembly:0 root/12/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0072 Hash (assembly:0 root/12/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0073 CTE Scan / CTE=invocations / alias=i_3 (assembly:0 root/12/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0074 CTE authorizations / Hash Join / join=Semi (assembly:0 root/13) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0075 Seq Scan / rel=authorization_decisions / alias=a (assembly:0 root/13/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0076 Hash (assembly:0 root/13/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0077 CTE Scan / CTE=invocations / alias=i_4 (assembly:0 root/13/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0078 CTE assertion_ids / Aggregate (assembly:0 root/14) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0079 Append (assembly:0 root/14/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0080 Hash Join / join=Inner (assembly:0 root/14/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0081 CTE Scan / CTE=decisions / alias=d_7 (assembly:0 root/14/0/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0082 Hash (assembly:0 root/14/0/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0083 Seq Scan / rel=reconciliation_decision_assertions / alias=j_1 (assembly:0 root/14/0/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0084 Hash Join / join=Inner (assembly:0 root/14/0/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0085 CTE Scan / CTE=profiles / alias=p_4 (assembly:0 root/14/0/1/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0086 Hash (assembly:0 root/14/0/1/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0087 Bitmap Heap Scan / rel=agent_version_technical_profile_field_assertions / alias=j_2 (assembly:0 root/14/0/1/1/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0088 Bitmap Index Scan / index=idx_agent_version_technical_profile_field_assertions_org (assembly:0 root/14/0/1/1/0/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0089 Hash Join / join=Inner (assembly:0 root/14/0/2) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0090 CTE Scan / CTE=proposals / alias=p_5 (assembly:0 root/14/0/2/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0091 Hash (assembly:0 root/14/0/2/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0092 Bitmap Heap Scan / rel=agent_version_technical_profile_proposal_field_assertions / alias=j_3 (assembly:0 root/14/0/2/1/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0093 Bitmap Index Scan / index=idx_avtp_proposal_field_assertions_org (assembly:0 root/14/0/2/1/0/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0094 CTE assertions / Hash Join / join=Inner (assembly:0 root/15) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0095 CTE Scan / CTE=assertion_ids / alias=i_5 (assembly:0 root/15/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0096 Hash (assembly:0 root/15/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0097 Seq Scan / rel=source_assertions / alias=a_1 (assembly:0 root/15/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0098 CTE evidence_ids / Aggregate (assembly:0 root/16) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0099 Append (assembly:0 root/16/0) | 1 × 1020 | — | — | — | — | — | — | — | — | — |
| N0100 Hash Join / join=Inner (assembly:0 root/16/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0101 CTE Scan / CTE=decisions / alias=d_8 (assembly:0 root/16/0/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0102 Hash (assembly:0 root/16/0/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0103 Seq Scan / rel=reconciliation_decision_evidence / alias=j_4 (assembly:0 root/16/0/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0104 Hash Join / join=Inner (assembly:0 root/16/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0105 Seq Scan / rel=source_assertion_evidence / alias=j_5 (assembly:0 root/16/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0106 Hash (assembly:0 root/16/0/1/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0107 CTE Scan / CTE=assertions / alias=a_2 (assembly:0 root/16/0/1/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0108 Hash Join / join=Inner (assembly:0 root/16/0/2) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0109 CTE Scan / CTE=profiles / alias=p_6 (assembly:0 root/16/0/2/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0110 Hash (assembly:0 root/16/0/2/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0111 Bitmap Heap Scan / rel=agent_version_technical_profile_field_evidence / alias=j_6 (assembly:0 root/16/0/2/1/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0112 Bitmap Index Scan / index=idx_agent_version_technical_profile_field_evidence_org (assembly:0 root/16/0/2/1/0/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0113 Hash Join / join=Inner (assembly:0 root/16/0/3) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0114 CTE Scan / CTE=proposals / alias=p_7 (assembly:0 root/16/0/3/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0115 Hash (assembly:0 root/16/0/3/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0116 Bitmap Heap Scan / rel=agent_version_technical_profile_proposal_field_evidence / alias=j_7 (assembly:0 root/16/0/3/1/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0117 Bitmap Index Scan / index=idx_avtp_proposal_field_evidence_org (assembly:0 root/16/0/3/1/0/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0118 CTE evidence / Hash Join / join=Inner (assembly:0 root/17) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0119 CTE Scan / CTE=evidence_ids / alias=i_6 (assembly:0 root/17/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0120 Hash (assembly:0 root/17/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0121 Seq Scan / rel=discovery_evidence / alias=e (assembly:0 root/17/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0122 CTE runs / Seq Scan / rel=acquisition_runs / alias=r_2 (assembly:0 root/18) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0123 SubPlan 29 / CTE Scan / CTE=assertions / alias=a_3 (assembly:0 root/18/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0124 SubPlan 31 / CTE Scan / CTE=candidates / alias=c_2 (assembly:0 root/18/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0125 CTE junctions / Append (assembly:0 root/19) | 1 × 1530 | — | — | — | — | — | — | — | — | — |
| N0126 Hash Join / join=Inner (assembly:0 root/19/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0127 CTE Scan / CTE=decisions / alias=d_9 (assembly:0 root/19/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0128 Hash (assembly:0 root/19/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0129 Seq Scan / rel=reconciliation_decision_assertions / alias=j_8 (assembly:0 root/19/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0130 Hash Join / join=Inner (assembly:0 root/19/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0131 CTE Scan / CTE=decisions / alias=d_10 (assembly:0 root/19/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0132 Hash (assembly:0 root/19/1/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0133 Seq Scan / rel=reconciliation_decision_evidence / alias=j_9 (assembly:0 root/19/1/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0134 Hash Join / join=Inner (assembly:0 root/19/2) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0135 Seq Scan / rel=source_assertion_evidence / alias=j_10 (assembly:0 root/19/2/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0136 Hash (assembly:0 root/19/2/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0137 CTE Scan / CTE=assertions / alias=a_4 (assembly:0 root/19/2/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0138 Hash Join / join=Inner (assembly:0 root/19/3) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0139 CTE Scan / CTE=decisions / alias=d_11 (assembly:0 root/19/3/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0140 Hash (assembly:0 root/19/3/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0141 Bitmap Heap Scan / rel=reconciliation_decision_merge_members / alias=j_11 (assembly:0 root/19/3/1/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0142 Bitmap Index Scan / index=idx_reconciliation_decision_merge_members_org (assembly:0 root/19/3/1/0/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0143 Hash Join / join=Inner (assembly:0 root/19/4) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0144 CTE Scan / CTE=profiles / alias=p_8 (assembly:0 root/19/4/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0145 Hash (assembly:0 root/19/4/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0146 Bitmap Heap Scan / rel=agent_version_technical_profile_field_assertions / alias=j_12 (assembly:0 root/19/4/1/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0147 Bitmap Index Scan / index=idx_agent_version_technical_profile_field_assertions_org (assembly:0 root/19/4/1/0/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0148 Hash Join / join=Inner (assembly:0 root/19/5) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0149 CTE Scan / CTE=profiles / alias=p_9 (assembly:0 root/19/5/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0150 Hash (assembly:0 root/19/5/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0151 Bitmap Heap Scan / rel=agent_version_technical_profile_field_evidence / alias=j_13 (assembly:0 root/19/5/1/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0152 Bitmap Index Scan / index=idx_agent_version_technical_profile_field_evidence_org (assembly:0 root/19/5/1/0/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0153 Hash Join / join=Inner (assembly:0 root/19/6) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0154 CTE Scan / CTE=proposals / alias=p_10 (assembly:0 root/19/6/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0155 Hash (assembly:0 root/19/6/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0156 Bitmap Heap Scan / rel=agent_version_technical_profile_proposal_field_assertions / alias=j_14 (assembly:0 root/19/6/1/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0157 Bitmap Index Scan / index=idx_avtp_proposal_field_assertions_org (assembly:0 root/19/6/1/0/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0158 Hash Join / join=Inner (assembly:0 root/19/7) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0159 CTE Scan / CTE=proposals / alias=p_11 (assembly:0 root/19/7/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0160 Hash (assembly:0 root/19/7/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0161 Bitmap Heap Scan / rel=agent_version_technical_profile_proposal_field_evidence / alias=j_15 (assembly:0 root/19/7/1/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0162 Bitmap Index Scan / index=idx_avtp_proposal_field_evidence_org (assembly:0 root/19/7/1/0/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0163 CTE invalid / Append (assembly:0 root/20) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0164 CTE Scan / CTE=decisions / alias=d_12 (assembly:0 root/20/0) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0165 SubPlan 35 / CTE Scan / CTE=invocations / alias=i_7 (assembly:0 root/20/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0166 SubPlan 36 / Aggregate (assembly:0 root/20/0/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0167 CTE Scan / CTE=decisions / alias=m_4 (assembly:0 root/20/0/1/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0168 CTE Scan / CTE=profiles / alias=p_12 (assembly:0 root/20/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0169 SubPlan 38 / CTE Scan / CTE=applications / alias=m_5 (assembly:0 root/20/1/0) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0170 SubPlan 40 / CTE Scan / CTE=roots / alias=o_3 (assembly:0 root/20/1/1) | 1 × 252 | — | — | — | — | — | — | — | — | — |
| N0171 SubPlan 41 / Nested Loop / join=Inner (assembly:0 root/20/1/2) | 251 × 0 | — | — | — | — | — | — | — | — | — |
| N0172 CTE Scan / CTE=applications / alias=m_6 (assembly:0 root/20/1/2/0) | 251 × 1 | — | — | — | — | — | — | — | — | — |
| N0173 CTE Scan / CTE=proposals / alias=q (assembly:0 root/20/1/2/1) | 251 × 0 | — | — | — | — | — | — | — | — | — |
| N0174 SubPlan 43 / Hash Join / join=Inner (assembly:0 root/20/1/3) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0175 CTE Scan / CTE=applications / alias=m_7 (assembly:0 root/20/1/3/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0176 Hash (assembly:0 root/20/1/3/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0177 CTE Scan / CTE=proposals / alias=q_1 (assembly:0 root/20/1/3/1/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0178 SubPlan 45 / Hash Join / join=Inner (assembly:0 root/20/1/4) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0179 CTE Scan / CTE=applications / alias=m_8 (assembly:0 root/20/1/4/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0180 Hash (assembly:0 root/20/1/4/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0181 CTE Scan / CTE=proposals / alias=q_2 (assembly:0 root/20/1/4/1/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0182 SubPlan 47 / Hash Join / join=Inner (assembly:0 root/20/1/5) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0183 CTE Scan / CTE=applications / alias=m_9 (assembly:0 root/20/1/5/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0184 Hash (assembly:0 root/20/1/5/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0185 CTE Scan / CTE=proposals / alias=q_3 (assembly:0 root/20/1/5/1/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0186 SubPlan 49 / Hash Join / join=Inner (assembly:0 root/20/1/6) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0187 CTE Scan / CTE=applications / alias=m_10 (assembly:0 root/20/1/6/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0188 Hash (assembly:0 root/20/1/6/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0189 CTE Scan / CTE=proposals / alias=q_4 (assembly:0 root/20/1/6/1/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0190 Hash Join / join=Right Anti (assembly:0 root/20/2) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0191 CTE Scan / CTE=links / alias=m_11 (assembly:0 root/20/2/0) | 1 × 252 | — | — | — | — | — | — | — | — | — |
| N0192 Hash (assembly:0 root/20/2/1) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0193 CTE Scan / CTE=proposals / alias=q_5 (assembly:0 root/20/2/1/0) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0194 SubPlan 51 / CTE Scan / CTE=applications / alias=a_5 (assembly:0 root/20/2/2) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0195 CTE merge_sets / CTE Scan / CTE=decisions / alias=d_13 (assembly:0 root/21) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0196 SubPlan 53 / Function Scan / alias=e_1 (assembly:0 root/21/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0197 SubPlan 54 / Aggregate (assembly:0 root/21/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0198 Function Scan / alias=e_2 (assembly:0 root/21/1/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0199 SubPlan 55 / Aggregate (assembly:0 root/21/2) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0200 Sort (assembly:0 root/21/2/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0201 Function Scan / alias=e_3 (assembly:0 root/21/2/0/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0202 SubPlan 56 / Aggregate (assembly:0 root/21/3) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0203 Sort (assembly:0 root/21/3/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0204 Bitmap Heap Scan / rel=reconciliation_decision_merge_members / alias=j_16 (assembly:0 root/21/3/0/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0205 BitmapAnd (assembly:0 root/21/3/0/0/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0206 Bitmap Index Scan / index=idx_reconciliation_decision_merge_members_org (assembly:0 root/21/3/0/0/0/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0207 Bitmap Index Scan / index=reconciliation_decision_merge_members_pkey (assembly:0 root/21/3/0/0/0/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0208 CTE support_sets / Append (assembly:0 root/22) | 1 × 1020 | — | — | — | — | — | — | — | — | — |
| N0209 CTE Scan / CTE=decisions / alias=d_14 (assembly:0 root/22/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0210 SubPlan 58 / Aggregate (assembly:0 root/22/0/0) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0211 Sort (assembly:0 root/22/0/0/0) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0212 Index Scan / rel=reconciliation_decision_assertions / alias=j_17 / index=reconciliation_decision_assertions_pkey (assembly:0 root/22/0/0/0/0) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0213 SubPlan 59 / Aggregate (assembly:0 root/22/0/1) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0214 Sort (assembly:0 root/22/0/1/0) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0215 Index Scan / rel=reconciliation_decision_evidence / alias=j_18 / index=reconciliation_decision_evidence_pkey (assembly:0 root/22/0/1/0/0) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0216 CTE Scan / CTE=assertions / alias=a_6 (assembly:0 root/22/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0217 SubPlan 60 / Aggregate (assembly:0 root/22/1/0) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0218 Sort (assembly:0 root/22/1/0/0) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0219 Index Only Scan / rel=source_assertion_evidence / alias=j_19 / index=source_assertion_evidence_pkey (assembly:0 root/22/1/0/0/0) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0220 CTE nodes_raw / Append (assembly:0 root/23) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0221 CTE Scan / CTE=roots / alias=x (assembly:0 root/23/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0222 CTE Scan / CTE=relations / alias=x_1 (assembly:0 root/23/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0223 SubPlan 63 / CTE Scan / CTE=decisions / alias=d_15 (assembly:0 root/23/1/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0224 SubPlan 65 / CTE Scan / CTE=roots / alias=s (assembly:0 root/23/1/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0225 SubPlan 67 / CTE Scan / CTE=roots / alias=t (assembly:0 root/23/1/2) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0226 CTE Scan / CTE=links / alias=x_2 (assembly:0 root/23/2) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0227 CTE Scan / CTE=decisions / alias=x_3 (assembly:0 root/23/3) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0228 SubPlan 68 / Sort (assembly:0 root/23/3/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0229 Function Scan / alias=e_4 (assembly:0 root/23/3/0/0) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0230 CTE Scan / CTE=candidates / alias=x_4 (assembly:0 root/23/4) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0231 SubPlan 70 / CTE Scan / CTE=runs / alias=r_3 (assembly:0 root/23/4/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0232 CTE Scan / CTE=assertions / alias=x_5 (assembly:0 root/23/5) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0233 SubPlan 72 / CTE Scan / CTE=runs / alias=r_4 (assembly:0 root/23/5/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0234 CTE Scan / CTE=evidence / alias=x_6 (assembly:0 root/23/6) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0235 CTE Scan / CTE=runs / alias=x_7 (assembly:0 root/23/7) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0236 CTE Scan / CTE=invocations / alias=x_8 (assembly:0 root/23/8) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0237 SubPlan 74 / CTE Scan / CTE=decisions / alias=d_16 (assembly:0 root/23/8/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0238 SubPlan 75 / Nested Loop / join=Semi (assembly:0 root/23/8/1) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0239 CTE Scan / CTE=authorizations / alias=a_7 (assembly:0 root/23/8/1/0) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0240 CTE Scan / CTE=decisions / alias=d_17 (assembly:0 root/23/8/1/1) | 510 × 1 | — | — | — | — | — | — | — | — | — |
| N0241 SubPlan 77 / Hash Join / join=Inner (assembly:0 root/23/8/2) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0242 CTE Scan / CTE=decisions / alias=d_18 (assembly:0 root/23/8/2/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0243 Hash (assembly:0 root/23/8/2/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0244 Hash Join / join=Inner (assembly:0 root/23/8/2/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0245 CTE Scan / CTE=reviews / alias=r_5 (assembly:0 root/23/8/2/1/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0246 Hash (assembly:0 root/23/8/2/1/0/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0247 CTE Scan / CTE=candidates / alias=c_3 (assembly:0 root/23/8/2/1/0/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0248 CTE Scan / CTE=authorizations / alias=x_9 (assembly:0 root/23/9) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0249 CTE Scan / CTE=reviews / alias=x_10 (assembly:0 root/23/10) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0250 SubPlan 79 / CTE Scan / CTE=candidates / alias=c_4 (assembly:0 root/23/10/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0251 CTE Scan / CTE=profiles / alias=x_11 (assembly:0 root/23/11) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0252 CTE Scan / CTE=proposals / alias=x_12 (assembly:0 root/23/12) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0253 SubPlan 81 / CTE Scan / CTE=candidates / alias=c_5 (assembly:0 root/23/12/0) | 1 × 252 | — | — | — | — | — | — | — | — | — |
| N0254 CTE Scan / CTE=applications / alias=x_13 (assembly:0 root/23/13) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0255 CTE Scan / CTE=junctions / alias=x_14 (assembly:0 root/23/14) | 1 × 1530 | — | — | — | — | — | — | — | — | — |
| N0256 CTE classified / CTE Scan / CTE=nodes_raw / alias=n (assembly:0 root/24) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0257 SubPlan 84 / CTE Scan / CTE=support_sets / alias=q_6 (assembly:0 root/24/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0258 SubPlan 86 / CTE Scan / CTE=support_sets / alias=q_7 (assembly:0 root/24/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0259 SubPlan 88 / CTE Scan / CTE=merge_sets / alias=q_8 (assembly:0 root/24/2) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0260 CTE nodes / CTE Scan / CTE=classified / alias=classified (assembly:0 root/25) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0261 CTE admission_edges / Unique (assembly:0 root/26) | 1 × 8905 | — | — | — | — | — | — | — | — | — |
| N0262 Sort (assembly:0 root/26/0) | 1 × 8905 | — | — | — | — | — | — | — | — | — |
| N0263 Append (assembly:0 root/26/0/0) | 1 × 8905 | — | — | — | — | — | — | — | — | — |
| N0264 CTE Scan / CTE=nodes / alias=m_12 (assembly:0 root/26/0/0/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0265 Hash Join / join=Inner (assembly:0 root/26/0/0/1) | 1 × 1020 | — | — | — | — | — | — | — | — | — |
| N0266 CTE Scan / CTE=nodes / alias=s_1 (assembly:0 root/26/0/0/1/0) | 1 × 1020 | — | — | — | — | — | — | — | — | — |
| N0267 Hash (assembly:0 root/26/0/0/1/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0268 CTE Scan / CTE=nodes / alias=d_19 (assembly:0 root/26/0/0/1/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0269 Hash Join / join=Inner (assembly:0 root/26/0/0/2) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0270 CTE Scan / CTE=nodes / alias=s_2 (assembly:0 root/26/0/0/2/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0271 Hash (assembly:0 root/26/0/0/2/1) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0272 CTE Scan / CTE=nodes / alias=d_20 (assembly:0 root/26/0/0/2/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0273 Hash Join / join=Inner (assembly:0 root/26/0/0/3) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0274 CTE Scan / CTE=nodes / alias=d_21 (assembly:0 root/26/0/0/3/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0275 Hash (assembly:0 root/26/0/0/3/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0276 CTE Scan / CTE=nodes / alias=c_6 (assembly:0 root/26/0/0/3/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0277 Hash Join / join=Inner (assembly:0 root/26/0/0/4) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0278 CTE Scan / CTE=nodes / alias=d_22 (assembly:0 root/26/0/0/4/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0279 Hash (assembly:0 root/26/0/0/4/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0280 CTE Scan / CTE=nodes / alias=c_7 (assembly:0 root/26/0/0/4/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0281 Hash Join / join=Inner (assembly:0 root/26/0/0/5) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0282 CTE Scan / CTE=nodes / alias=p_13 (assembly:0 root/26/0/0/5/0) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0283 Hash (assembly:0 root/26/0/0/5/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0284 CTE Scan / CTE=nodes / alias=c_8 (assembly:0 root/26/0/0/5/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0285 CTE Scan / CTE=nodes / alias=i_8 (assembly:0 root/26/0/0/6) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0286 Hash Join / join=Inner (assembly:0 root/26/0/0/7) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0287 CTE Scan / CTE=nodes / alias=i_9 (assembly:0 root/26/0/0/7/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0288 Hash (assembly:0 root/26/0/0/7/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0289 CTE Scan / CTE=nodes / alias=a_8 (assembly:0 root/26/0/0/7/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0290 Hash Join / join=Inner (assembly:0 root/26/0/0/8) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0291 CTE Scan / CTE=nodes / alias=i_10 (assembly:0 root/26/0/0/8/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0292 Hash (assembly:0 root/26/0/0/8/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0293 CTE Scan / CTE=nodes / alias=r_6 (assembly:0 root/26/0/0/8/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0294 CTE Scan / CTE=nodes / alias=p_14 (assembly:0 root/26/0/0/9) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0295 CTE Scan / CTE=nodes / alias=a_9 (assembly:0 root/26/0/0/10) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0296 Hash Join / join=Inner (assembly:0 root/26/0/0/11) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0297 CTE Scan / CTE=nodes / alias=p_15 (assembly:0 root/26/0/0/11/0) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0298 Hash (assembly:0 root/26/0/0/11/1) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0299 CTE Scan / CTE=nodes / alias=q_9 (assembly:0 root/26/0/0/11/1/0) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0300 Hash Join / join=Inner (assembly:0 root/26/0/0/12) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0301 CTE Scan / CTE=nodes / alias=a_10 (assembly:0 root/26/0/0/12/0) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0302 Hash (assembly:0 root/26/0/0/12/1) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0303 CTE Scan / CTE=nodes / alias=q_10 (assembly:0 root/26/0/0/12/1/0) | 1 × 251 | — | — | — | — | — | — | — | — | — |
| N0304 CTE Scan / CTE=nodes / alias=j_20 (assembly:0 root/26/0/0/13) | 1 × 1530 | — | — | — | — | — | — | — | — | — |
| N0305 CTE Scan / CTE=nodes / alias=j_21 (assembly:0 root/26/0/0/14) | 1 × 1530 | — | — | — | — | — | — | — | — | — |
| N0306 CTE Scan / CTE=nodes / alias=c_9 (assembly:0 root/26/0/0/15) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0307 CTE Scan / CTE=nodes / alias=a_11 (assembly:0 root/26/0/0/16) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0308 CTE admission_vertices / CTE Scan / CTE=nodes / alias=nodes (assembly:0 root/27) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0309 CTE admission_parents / Aggregate (assembly:0 root/28) | 1 × 6873 | — | — | — | — | — | — | — | — | — |
| N0310 Sort (assembly:0 root/28/0) | 1 × 8905 | — | — | — | — | — | — | — | — | — |
| N0311 CTE Scan / CTE=admission_edges / alias=admission_edges (assembly:0 root/28/0/0) | 1 × 8905 | — | — | — | — | — | — | — | — | — |
| N0312 CTE admission_reachable / Recursive Union (assembly:0 root/29) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0313 CTE Scan / CTE=admission_vertices / alias=admission_vertices (assembly:0 root/29/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0314 Merge Join / join=Inner (assembly:0 root/29/1) | 5 × 1781 | — | — | — | — | — | — | — | — | — |
| N0315 CTE Scan / CTE=admission_edges / alias=e_5 (assembly:0 root/29/1/0) | 5 × 8096 | — | — | — | — | — | — | — | — | — |
| N0316 Sort (assembly:0 root/29/1/1) | 5 × 1985 | — | — | — | — | — | — | — | — | — |
| N0317 WorkTable Scan / CTE=admission_reachable / alias=r_7 (assembly:0 root/29/1/1/0) | 5 × 1477 | — | — | — | — | — | — | — | — | — |
| N0318 CTE admission_unknown / Recursive Union (assembly:0 root/30) | 1 × 2024 | — | — | — | — | — | — | — | — | — |
| N0319 Merge Join / join=Left (assembly:0 root/30/0) | 1 × 1271 | — | — | — | — | — | — | — | — | — |
| N0320 Sort (assembly:0 root/30/0/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0321 CTE Scan / CTE=admission_vertices / alias=n_1 (assembly:0 root/30/0/0/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0322 Sort (assembly:0 root/30/0/1) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0323 CTE Scan / CTE=admission_reachable / alias=r_8 (assembly:0 root/30/0/1/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0324 Hash Join / join=Inner (assembly:0 root/30/1) | 3 × 418 | — | — | — | — | — | — | — | — | — |
| N0325 WorkTable Scan / CTE=admission_unknown / alias=u (assembly:0 root/30/1/0) | 3 × 675 | — | — | — | — | — | — | — | — | — |
| N0326 Hash (assembly:0 root/30/1/1) | 1 × 8905 | — | — | — | — | — | — | — | — | — |
| N0327 CTE Scan / CTE=admission_edges / alias=e_6 (assembly:0 root/30/1/1/0) | 1 × 8905 | — | — | — | — | — | — | — | — | — |
| N0328 CTE admitted_nodes / Merge Join / join=Left (assembly:0 root/31) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0329 Merge Join / join=Left (assembly:0 root/31/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0330 Sort (assembly:0 root/31/0/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0331 CTE Scan / CTE=nodes / alias=n_2 (assembly:0 root/31/0/0/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0332 Materialize (assembly:0 root/31/0/1) | 1 × 6873 | — | — | — | — | — | — | — | — | — |
| N0333 CTE Scan / CTE=admission_parents / alias=p_16 (assembly:0 root/31/0/1/0) | 1 × 6873 | — | — | — | — | — | — | — | — | — |
| N0334 Materialize (assembly:0 root/31/1) | 1 × 2024 | — | — | — | — | — | — | — | — | — |
| N0335 Sort (assembly:0 root/31/1/0) | 1 × 2024 | — | — | — | — | — | — | — | — | — |
| N0336 CTE Scan / CTE=admission_unknown / alias=u_1 (assembly:0 root/31/1/0/0) | 1 × 2024 | — | — | — | — | — | — | — | — | — |
| N0337 CTE component_status / Function Scan / alias=c_10 (assembly:0 root/32) | 1 × 5 | — | — | — | — | — | — | — | — | — |
| N0338 InitPlan 98 / CTE Scan / CTE=nodes / alias=n_4 (assembly:0 root/32/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0339 InitPlan 99 / CTE Scan / CTE=merge_sets / alias=q_11 (assembly:0 root/32/1) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0340 SubPlan 97 / CTE Scan / CTE=admitted_nodes / alias=n_3 (assembly:0 root/32/2) | 3 × 1 | — | — | — | — | — | — | — | — | — |
| N0341 SubPlan 101 / CTE Scan / CTE=support_sets / alias=q_12 (assembly:0 root/32/3) | 0 × 0 | — | — | — | — | — | — | — | — | — |
| N0342 CTE members / WindowAgg (assembly:0 root/33) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0343 Sort (assembly:0 root/33/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0344 CTE Scan / CTE=admitted_nodes / alias=admitted_nodes (assembly:0 root/33/0/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0345 CTE hashed / CTE Scan / CTE=members / alias=members (assembly:0 root/34) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0346 CTE proof / Result (assembly:0 root/35) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0347 InitPlan 105 / Aggregate (assembly:0 root/35/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0348 Sort (assembly:0 root/35/0/0) | 1 × 5 | — | — | — | — | — | — | — | — | — |
| N0349 CTE Scan / CTE=component_status / alias=component_status (assembly:0 root/35/0/0/0) | 1 × 5 | — | — | — | — | — | — | — | — | — |
| N0350 InitPlan 106 / Aggregate (assembly:0 root/35/1) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0351 Sort (assembly:0 root/35/1/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0352 CTE Scan / CTE=hashed / alias=hashed (assembly:0 root/35/1/0/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0353 InitPlan 108 / CTE Scan / CTE=invalid / alias=invalid (assembly:0 root/36) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0354 InitPlan 109 / Hash Join / join=Anti (assembly:0 root/37) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0355 CTE Scan / CTE=decision_ids / alias=i_11 (assembly:0 root/37/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0356 Hash (assembly:0 root/37/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0357 CTE Scan / CTE=decisions / alias=d_23 (assembly:0 root/37/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0358 InitPlan 110 / Hash Join / join=Anti (assembly:0 root/38) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0359 CTE Scan / CTE=assertion_ids / alias=i_12 (assembly:0 root/38/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0360 Hash (assembly:0 root/38/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0361 CTE Scan / CTE=assertions / alias=a_12 (assembly:0 root/38/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0362 InitPlan 111 / Hash Join / join=Anti (assembly:0 root/39) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0363 CTE Scan / CTE=evidence_ids / alias=i_13 (assembly:0 root/39/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0364 Hash (assembly:0 root/39/1) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0365 CTE Scan / CTE=evidence / alias=e_7 (assembly:0 root/39/1/0) | 1 × 510 | — | — | — | — | — | — | — | — | — |
| N0366 InitPlan 113 / CTE Scan / CTE=nodes / alias=n_5 (assembly:0 root/40) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0367 SubPlan 112 / Hash Join / join=Right Anti (assembly:0 root/40/0) | 7383 × 0 | — | — | — | — | — | — | — | — | — |
| N0368 CTE Scan / CTE=nodes / alias=target (assembly:0 root/40/0/0) | 5343 × 7383 | — | — | — | — | — | — | — | — | — |
| N0369 Hash (assembly:0 root/40/0/1) | 7383 × 1 | — | — | — | — | — | — | — | — | — |
| N0370 Function Scan / alias=dep (assembly:0 root/40/0/1/0) | 7383 × 1 | — | — | — | — | — | — | — | — | — |
| N0371 InitPlan 114 / Aggregate (assembly:0 root/41) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0372 CTE Scan / CTE=nodes / alias=nodes_1 (assembly:0 root/41/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0373 InitPlan 115 / Hash Join / join=Left (assembly:0 root/42) | 1 × 0 | — | — | — | — | — | — | — | — | — |
| N0374 Nested Loop / join=Left (assembly:0 root/42/0) | 1 × 8905 | — | — | — | — | — | — | — | — | — |
| N0375 CTE Scan / CTE=admission_edges / alias=e_8 (assembly:0 root/42/0/0) | 1 × 8905 | — | — | — | — | — | — | — | — | — |
| N0376 CTE Scan / CTE=admission_vertices / alias=p_17 (assembly:0 root/42/0/1) | 8905 × 7383 | — | — | — | — | — | — | — | — | — |
| N0377 Hash (assembly:0 root/42/1) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0378 CTE Scan / CTE=admission_vertices / alias=c_11 (assembly:0 root/42/1/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0379 InitPlan 116 / Aggregate (assembly:0 root/43) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0380 Aggregate (assembly:0 root/43/0) | 1 × 8 | — | — | — | — | — | — | — | — | — |
| N0381 Sort (assembly:0 root/43/0/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0382 CTE Scan / CTE=hashed / alias=hashed_1 (assembly:0 root/43/0/0/0) | 1 × 7383 | — | — | — | — | — | — | — | — | — |
| N0383 CTE Scan / CTE=finished / alias=finished (7adad0ed5b20:0 root) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0384 CTE started / Result (7adad0ed5b20:0 root/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0385 CTE acquired / CTE Scan / CTE=started / alias=started (7adad0ed5b20:0 root/1) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0386 CTE finished / CTE Scan / CTE=acquired / alias=acquired (7adad0ed5b20:0 root/2) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0387 CTE Scan / CTE=finished / alias=finished (outer:0 root) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0388 CTE started / Result (outer:0 root/0) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0389 CTE acquired / CTE Scan / CTE=started / alias=started (outer:0 root/1) | 1 × 1 | — | — | — | — | — | — | — | — | — |
| N0390 CTE finished / CTE Scan / CTE=acquired / alias=acquired (outer:0 root/2) | 1 × 1 | — | — | — | — | — | — | — | — | — |
