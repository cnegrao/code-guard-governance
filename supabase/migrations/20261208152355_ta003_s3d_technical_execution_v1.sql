-- TA-003-S3D: exact technical DATA_ASSET/DATA_ELEMENT and AGENT_VERSION execution fields.
-- S3C V2 graph reused inside this single acquisition, never by nested RPC.
-- Additive replacement: no table, permission, role or M16/M17 authority change.
BEGIN;
DO $preflight$ BEGIN
 IF current_user<>'postgres' OR current_setting('server_version_num')::integer NOT BETWEEN 170000 AND 179999
 OR to_regprocedure('gov_repo.hub_read_tenant_support_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)') IS NULL
 THEN RAISE EXCEPTION 'TA003_S3D_PREFLIGHT' USING ERRCODE='55000'; END IF;
END $preflight$;
CREATE FUNCTION gov_repo.hub_read_tenant_fields_v1(
 p_verified_organisation_id uuid, p_verified_actor_user_id uuid,
 p_verified_session_iat bigint, p_verified_session_exp bigint, p_verified_credential_epoch timestamptz,
 p_effective_at timestamptz, p_recorded_cutoff timestamptz, p_page_size integer, p_acquisition_id uuid
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp SET timezone='UTC' SET datestyle='ISO, YMD' SET lock_timeout='5s'
AS $support$
DECLARE
 v_result jsonb;
 v_authorized boolean := false;
 v_denied CONSTANT jsonb := '{"type":"HUB_ACCESS_DENIED_V1","mode":"TENANT_ASSURANCE","state":"ACCESS_DENIED"}'::jsonb;
 v_unknown CONSTANT jsonb := '{"type":"HUB_TENANT_FIELDS_UNKNOWN_V1","snapshot":{"state":"UNKNOWN","reason_codes":["FIELDS_ACQUISITION_UNPROVEN"]}}'::jsonb;
BEGIN
 BEGIN
  PERFORM 1 FROM gov_repo.l14_session_basis_v1(p_verified_organisation_id,p_verified_actor_user_id,
   p_verified_session_iat,p_verified_session_exp,p_verified_credential_epoch);
 EXCEPTION WHEN SQLSTATE 'GV001' OR SQLSTATE 'GV002' OR SQLSTATE 'GV003' OR SQLSTATE 'GV004' OR SQLSTATE 'GV005' OR SQLSTATE '55P03' THEN RETURN v_denied;
 END;
 v_authorized := true;
 IF p_effective_at IS NULL OR p_recorded_cutoff IS NULL OR NOT isfinite(p_effective_at) OR NOT isfinite(p_recorded_cutoff)
 OR p_effective_at>clock_timestamp() OR p_recorded_cutoff>clock_timestamp()-interval '100 milliseconds'
 OR p_page_size IS NULL OR p_page_size NOT BETWEEN 1 AND 1000 OR p_acquisition_id IS NULL THEN RETURN v_unknown; END IF;

 -- One plain SELECT: every mutable hop, closure check, page and proof shares this snapshot.
 -- Digests of rows attest exact database states. Original envelope digests remain separate pins.
  WITH RECURSIVE objects AS MATERIALIZED (
    SELECT o.*, d.decided_at, d.recorded_at AS decision_recorded_at,
      d.contract_version, d.envelope_hash,
      d.family='OBJECT' AND d.outcome='CREATE_NEW'
        AND d.canonical_object_id=o.canonical_object_id AND d.canonical_object_kind=o.kind AS coherent
    FROM gov_repo.canonical_objects o
    LEFT JOIN gov_repo.reconciliation_decisions d
      ON d.organisation_id=o.organisation_id AND d.decision_id=o.created_by_decision_id
    WHERE o.organisation_id=p_verified_organisation_id
  ), mappings AS MATERIALIZED (
    SELECT m.*, count(*) OVER (PARTITION BY m.mapping_id) AS mapping_count, o.revision, o.created_at AS object_recorded_at, o.decided_at AS object_effective_at,
      o.decision_recorded_at AS object_decision_recorded_at,
      o.created_by_decision_id AS object_creating_decision_id, o.contract_version AS object_contract_version,
      o.envelope_hash AS object_envelope_hash, encode(sha256(convert_to(to_jsonb(o)::text,'UTF8')),'hex') AS object_state_digest,
      d.decided_at, d.recorded_at AS decision_recorded_at, d.contract_version, d.envelope_hash,
      op.created_at AS operation_recorded_at, op.materialization_operation_id,
      ev.created_at AS event_recorded_at, ev.outbox_event_id, ev.payload_hash,
      o.coherent AND o.revision=0 AND c.candidate_id IS NOT NULL
        AND c.candidate_family='OBJECT' AND c.candidate_kind=m.canonical_object_kind
        AND c.source_connection_id=m.source_connection_id AND c.source_external_type=m.source_external_type
        AND c.source_external_id=m.source_external_id
        AND d.family='OBJECT' AND d.outcome IN ('CREATE_NEW','MATCH_EXISTING')
        AND d.subject_candidate_id=m.candidate_id AND d.canonical_object_id=m.canonical_object_id
        AND d.canonical_object_kind=m.canonical_object_kind
        AND op.status='APPLIED' AND op.decision_family='OBJECT' AND op.outcome=d.outcome
        AND op.resulting_canonical_object_id=m.canonical_object_id AND op.applied_at=m.valid_from
        AND ev.payload->>'organisationId'=m.organisation_id::text
        AND ev.payload->>'canonicalObjectId'=m.canonical_object_id
        AND ev.payload->>'reconciliationDecisionId'=m.created_by_decision_id
        AND ev.payload_hash=encode(sha256(convert_to(ev.payload::text,'UTF8')),'hex')
        AND (m.canonical_object_kind NOT IN ('AGENT_VERSION','DATA_ELEMENT') OR m.parent_canonical_object_id IS NOT NULL)
        AND (m.parent_canonical_object_id IS NULL OR (parent.coherent AND parent.revision=0
          AND parent.kind=CASE m.canonical_object_kind WHEN 'AGENT_VERSION' THEN 'AGENT' WHEN 'DATA_ELEMENT' THEN 'DATA_ASSET' END
          AND parent.created_at<=p_recorded_cutoff AND parent.decision_recorded_at<=p_recorded_cutoff
          AND parent.decided_at<=p_effective_at)) AS coherent
    FROM gov_repo.canonical_normalized_object_mappings m
    LEFT JOIN objects o ON o.canonical_object_id=m.canonical_object_id AND o.kind=m.canonical_object_kind
    LEFT JOIN objects parent ON parent.canonical_object_id=m.parent_canonical_object_id
    LEFT JOIN gov_repo.discovery_candidates c ON c.organisation_id=m.organisation_id AND c.candidate_id=m.candidate_id
    LEFT JOIN gov_repo.reconciliation_decisions d ON d.organisation_id=m.organisation_id AND d.decision_id=m.created_by_decision_id
    LEFT JOIN gov_repo.materialization_operations op ON op.organisation_id=m.organisation_id AND op.reconciliation_decision_id=m.created_by_decision_id
    LEFT JOIN gov_repo.outbox_events ev ON ev.organisation_id=m.organisation_id
      AND ev.event_type='GOVERNANCE_CANONICAL_OBJECT_MATERIALIZED' AND ev.payload->>'mappingId'=m.mapping_id
      AND ev.payload->>'materializationOperationId'=op.materialization_operation_id
    WHERE m.organisation_id=p_verified_organisation_id

  ), roots AS MATERIALIZED (
    SELECT * FROM objects WHERE created_at<=p_recorded_cutoff
      AND (decision_recorded_at<=p_recorded_cutoff OR decision_recorded_at IS NULL)
      AND (decided_at<=p_effective_at OR decided_at IS NULL)
  ), links AS MATERIALIZED (
    SELECT * FROM mappings WHERE valid_from<=p_effective_at
      AND object_effective_at<=p_effective_at AND object_recorded_at<=p_recorded_cutoff
      AND object_decision_recorded_at<=p_recorded_cutoff
      AND (decided_at<=p_effective_at OR decided_at IS NULL)
      AND (decision_recorded_at<=p_recorded_cutoff OR decision_recorded_at IS NULL)
      AND (operation_recorded_at<=p_recorded_cutoff OR operation_recorded_at IS NULL)
      AND (event_recorded_at<=p_recorded_cutoff OR event_recorded_at IS NULL)
  ), relations AS MATERIALIZED (
    SELECT r.* FROM gov_repo.canonical_relationships r WHERE organisation_id=p_verified_organisation_id
      AND created_at<=p_recorded_cutoff AND recorded_at<=p_recorded_cutoff
      AND valid_from<=p_effective_at AND (valid_to IS NULL OR p_effective_at<valid_to)

  ), tech_decisions AS MATERIALIZED (
    SELECT t.* FROM gov_repo.technical_field_decisions t JOIN roots r ON r.canonical_object_id=t.canonical_object_id
    WHERE t.organisation_id=p_verified_organisation_id
  ), tech_states AS MATERIALIZED (
    SELECT t.* FROM gov_repo.technical_field_states t JOIN roots r ON r.canonical_object_id=t.canonical_object_id
    WHERE t.organisation_id=p_verified_organisation_id
  ), tech_proposals AS MATERIALIZED (
    SELECT t.* FROM gov_repo.technical_fact_proposals t WHERE t.organisation_id=p_verified_organisation_id
    AND (EXISTS(SELECT 1 FROM tech_decisions d WHERE d.proposal_id=t.proposal_id) OR EXISTS(SELECT 1 FROM tech_states s WHERE s.proposal_id=t.proposal_id))
  ), tech_observations AS MATERIALIZED (
    SELECT t.* FROM gov_repo.technical_fact_observations t WHERE t.organisation_id=p_verified_organisation_id
    AND (EXISTS(SELECT 1 FROM tech_proposals p WHERE p.proposal_id=t.proposal_id)
      OR EXISTS(SELECT 1 FROM tech_decisions d WHERE d.expected_source_observation_id=t.observation_id)
      OR EXISTS(SELECT 1 FROM gov_repo.technical_field_decision_observations j JOIN tech_decisions d USING(decision_id)
        WHERE j.organisation_id=p_verified_organisation_id AND j.observation_id=t.observation_id))
  ), tech_heads AS MATERIALIZED (
    SELECT t.* FROM gov_repo.technical_field_policy_heads t WHERE t.organisation_id=p_verified_organisation_id
    AND EXISTS(SELECT 1 FROM tech_decisions d WHERE d.policy_id=t.policy_id)
  ), tech_policies AS MATERIALIZED (
    SELECT t.* FROM gov_repo.technical_field_policies t WHERE t.organisation_id=p_verified_organisation_id
    AND (EXISTS(SELECT 1 FROM tech_decisions d WHERE d.policy_id=t.policy_id AND d.policy_version=t.version)
      OR EXISTS(SELECT 1 FROM tech_heads h WHERE h.policy_id=t.policy_id AND h.version=t.version))
  ), exec_decisions AS MATERIALIZED (
    SELECT t.* FROM gov_repo.execution_field_decisions t JOIN roots r ON r.canonical_object_id=t.canonical_object_id
    WHERE t.organisation_id=p_verified_organisation_id
  ), exec_states AS MATERIALIZED (
    SELECT t.* FROM gov_repo.execution_field_states t JOIN roots r ON r.canonical_object_id=t.canonical_object_id
    WHERE t.organisation_id=p_verified_organisation_id
  ), exec_snapshots AS MATERIALIZED (
    SELECT t.* FROM gov_repo.execution_source_snapshots t WHERE t.organisation_id=p_verified_organisation_id
    AND (EXISTS(SELECT 1 FROM exec_decisions d WHERE d.snapshot_id=t.snapshot_id)
      OR EXISTS(SELECT 1 FROM exec_states s WHERE s.snapshot_id=t.snapshot_id)
      OR EXISTS(SELECT 1 FROM links m WHERE m.canonical_object_kind='AGENT_VERSION' AND m.candidate_id=t.candidate_id
        AND m.normalized_object_identity=t.candidate_id AND m.source_connection_id=t.connection_id
        AND m.source_external_type=t.external_type AND m.source_external_id=t.external_id))
  ), exec_facts AS MATERIALIZED (
    SELECT t.* FROM gov_repo.execution_source_facts t JOIN exec_snapshots s USING(snapshot_id)
    WHERE t.organisation_id=p_verified_organisation_id
  ), exec_heads AS MATERIALIZED (
    SELECT t.* FROM gov_repo.execution_field_policy_heads t WHERE t.organisation_id=p_verified_organisation_id
    AND EXISTS(SELECT 1 FROM exec_decisions d WHERE d.policy_id=t.policy_id)
  ), exec_policies AS MATERIALIZED (
    SELECT t.* FROM gov_repo.execution_field_policies t WHERE t.organisation_id=p_verified_organisation_id
    AND (EXISTS(SELECT 1 FROM exec_decisions d WHERE d.policy_id=t.policy_id AND d.policy_version=t.version)
      OR EXISTS(SELECT 1 FROM exec_heads h WHERE h.policy_id=t.policy_id AND h.version=t.version))
  ), tech_review_observation AS MATERIALIZED (
 SELECT t.* FROM gov_repo.technical_field_decision_observations t JOIN tech_decisions o USING(decision_id) WHERE t.organisation_id=p_verified_organisation_id
  ), tech_observation_assertion AS MATERIALIZED (
 SELECT t.* FROM gov_repo.technical_fact_observation_assertions t JOIN tech_observations o USING(observation_id) WHERE t.organisation_id=p_verified_organisation_id
  ), tech_observation_evidence AS MATERIALIZED (
 SELECT t.* FROM gov_repo.technical_fact_observation_evidence t JOIN tech_observations o USING(observation_id) WHERE t.organisation_id=p_verified_organisation_id
  ), profiles AS MATERIALIZED (
    SELECT p.* FROM gov_repo.agent_version_technical_profiles p
    JOIN roots o ON o.canonical_object_id=p.canonical_object_id
    WHERE p.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff
  ), applications AS MATERIALIZED (
    SELECT m.* FROM gov_repo.agent_version_technical_profile_materializations m
    JOIN profiles p ON p.canonical_object_id=m.canonical_object_id WHERE m.organisation_id=p_verified_organisation_id
  ), proposals AS MATERIALIZED (
    SELECT p.* FROM gov_repo.agent_version_technical_profile_proposals p
    WHERE p.organisation_id=p_verified_organisation_id AND (EXISTS(SELECT 1 FROM applications m WHERE m.proposal_id=p.proposal_id)
      OR EXISTS(SELECT 1 FROM profiles g WHERE g.source_proposal_id=p.proposal_id))
  ), decision_ids(decision_id) AS (
    (SELECT created_by_decision_id FROM roots UNION SELECT created_by_decision_id FROM links UNION SELECT created_by_decision_id FROM relations)
    UNION
    SELECT m.decision_id FROM decision_ids i
      JOIN gov_repo.reconciliation_decisions d ON d.decision_id=i.decision_id AND d.organisation_id=p_verified_organisation_id
      JOIN gov_repo.reconciliation_decisions m ON m.candidate_merge_id=d.subject_candidate_merge_id AND m.organisation_id=p_verified_organisation_id
  ), decisions AS MATERIALIZED (
    SELECT d.* FROM gov_repo.reconciliation_decisions d JOIN decision_ids i USING(decision_id) WHERE d.organisation_id=p_verified_organisation_id
  ), candidates AS MATERIALIZED (
    SELECT c.* FROM gov_repo.discovery_candidates c WHERE c.organisation_id=p_verified_organisation_id
    AND (EXISTS(SELECT 1 FROM decisions d WHERE c.candidate_id IN (d.subject_candidate_id,d.relationship_candidate_id))
      OR EXISTS(SELECT 1 FROM proposals p WHERE p.agent_version_candidate_id=c.candidate_id)
      OR EXISTS(SELECT 1 FROM gov_repo.reconciliation_decision_merge_members j JOIN decisions d USING(decision_id)
        WHERE j.organisation_id=p_verified_organisation_id AND j.candidate_id=c.candidate_id))
    UNION SELECT c.* FROM gov_repo.discovery_candidates c WHERE c.organisation_id=p_verified_organisation_id
      AND (EXISTS(SELECT 1 FROM tech_proposals p WHERE p.candidate_id=c.candidate_id)
        OR EXISTS(SELECT 1 FROM tech_observations o WHERE o.candidate_id=c.candidate_id)
        OR EXISTS(SELECT 1 FROM exec_snapshots s WHERE s.candidate_id=c.candidate_id)
        OR EXISTS(SELECT 1 FROM exec_facts f WHERE f.tool_candidate_id=c.candidate_id))
  ), invocations AS MATERIALIZED (
    SELECT i.* FROM gov_repo.reconciliation_invocations i JOIN decisions d ON d.decision_id=i.reconciliation_decision_id
      WHERE i.organisation_id=p_verified_organisation_id
  ), reviews AS MATERIALIZED (
    SELECT r.* FROM gov_repo.review_subjects r WHERE r.organisation_id=p_verified_organisation_id
      AND EXISTS(SELECT 1 FROM invocations i WHERE i.review_subject_id=r.review_subject_id)
  ), authorizations AS MATERIALIZED (
    SELECT a.* FROM gov_repo.authorization_decisions a WHERE a.organisation_id=p_verified_organisation_id
      AND EXISTS(SELECT 1 FROM invocations i WHERE i.authorization_decision_id=a.authorization_decision_id)
  ), assertion_ids(assertion_id) AS MATERIALIZED (
    SELECT j.assertion_id FROM gov_repo.reconciliation_decision_assertions j JOIN decisions d USING(decision_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION SELECT j.assertion_id FROM gov_repo.agent_version_technical_profile_field_assertions j JOIN profiles p USING(canonical_object_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION SELECT j.assertion_id FROM gov_repo.agent_version_technical_profile_proposal_field_assertions j JOIN proposals p USING(proposal_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION SELECT j.assertion_id FROM gov_repo.technical_fact_observation_assertions j JOIN tech_observations o USING(observation_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION SELECT f.assertion_id FROM exec_facts f
  ), assertions AS MATERIALIZED (
    SELECT a.* FROM gov_repo.source_assertions a JOIN assertion_ids i USING(assertion_id) WHERE a.organisation_id=p_verified_organisation_id
  ), evidence_ids(evidence_id) AS MATERIALIZED (
    SELECT j.evidence_id FROM gov_repo.reconciliation_decision_evidence j JOIN decisions d USING(decision_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION SELECT j.evidence_id FROM gov_repo.source_assertion_evidence j JOIN assertions a USING(assertion_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION SELECT j.evidence_id FROM gov_repo.agent_version_technical_profile_field_evidence j JOIN profiles p USING(canonical_object_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION SELECT j.evidence_id FROM gov_repo.agent_version_technical_profile_proposal_field_evidence j JOIN proposals p USING(proposal_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION SELECT j.evidence_id FROM gov_repo.technical_fact_observation_evidence j JOIN tech_observations o USING(observation_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION SELECT f.evidence_id FROM exec_facts f
  ), evidence AS MATERIALIZED (
    SELECT e.* FROM gov_repo.discovery_evidence e JOIN evidence_ids i USING(evidence_id) WHERE e.organisation_id=p_verified_organisation_id
  ), runs AS MATERIALIZED (
    SELECT r.* FROM gov_repo.acquisition_runs r WHERE r.organisation_id=p_verified_organisation_id
      AND (EXISTS(SELECT 1 FROM assertions a WHERE a.run_id=r.run_id) OR EXISTS(SELECT 1 FROM candidates c WHERE c.acquisition_run_id=r.run_id))
  ), junctions AS MATERIALIZED (
    SELECT 'DECISION_ASSERTION'::text AS kind, j.decision_id AS owner_id, ''::text AS field_name, j.assertion_id AS target_id,
      'DECISION:'||j.decision_id AS owner_key,'ASSERTION:'||j.assertion_id AS target_key,d.decided_at AS effective_from,d.recorded_at
      FROM gov_repo.reconciliation_decision_assertions j JOIN decisions d USING(decision_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION ALL SELECT 'DECISION_EVIDENCE',j.decision_id,'',j.evidence_id,'DECISION:'||j.decision_id,'EVIDENCE:'||j.evidence_id,d.decided_at,d.recorded_at
      FROM gov_repo.reconciliation_decision_evidence j JOIN decisions d USING(decision_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION ALL SELECT 'ASSERTION_EVIDENCE',j.assertion_id,'',j.evidence_id,'ASSERTION:'||j.assertion_id,'EVIDENCE:'||j.evidence_id,a.observed_at,greatest(a.created_at,a.recorded_at)
      FROM gov_repo.source_assertion_evidence j JOIN assertions a USING(assertion_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION ALL SELECT 'MERGE_CANDIDATE',j.decision_id,'',j.candidate_id,'DECISION:'||j.decision_id,'CANDIDATE:'||j.candidate_id,d.decided_at,d.recorded_at
      FROM gov_repo.reconciliation_decision_merge_members j JOIN decisions d USING(decision_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION ALL SELECT 'PROFILE_ASSERTION',j.canonical_object_id,j.field_name,j.assertion_id,'PROFILE:'||j.canonical_object_id,'ASSERTION:'||j.assertion_id,NULL::timestamptz,NULL::timestamptz
      FROM gov_repo.agent_version_technical_profile_field_assertions j JOIN profiles p USING(canonical_object_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION ALL SELECT 'PROFILE_EVIDENCE',j.canonical_object_id,j.field_name,j.evidence_id,'PROFILE:'||j.canonical_object_id,'EVIDENCE:'||j.evidence_id,NULL::timestamptz,NULL::timestamptz
      FROM gov_repo.agent_version_technical_profile_field_evidence j JOIN profiles p USING(canonical_object_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION ALL SELECT 'PROPOSAL_ASSERTION',j.proposal_id,j.field_name,j.assertion_id,'PROPOSAL:'||j.proposal_id,'ASSERTION:'||j.assertion_id,NULL::timestamptz,NULL::timestamptz
      FROM gov_repo.agent_version_technical_profile_proposal_field_assertions j JOIN proposals p USING(proposal_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION ALL SELECT 'PROPOSAL_EVIDENCE',j.proposal_id,j.field_name,j.evidence_id,'PROPOSAL:'||j.proposal_id,'EVIDENCE:'||j.evidence_id,NULL::timestamptz,NULL::timestamptz
      FROM gov_repo.agent_version_technical_profile_proposal_field_evidence j JOIN proposals p USING(proposal_id) WHERE j.organisation_id=p_verified_organisation_id
  ), invalid AS MATERIALIZED (
    SELECT 1 FROM decisions d WHERE NOT EXISTS(SELECT 1 FROM invocations i WHERE i.reconciliation_decision_id=d.decision_id)
      OR (d.subject_candidate_merge_id IS NOT NULL AND (SELECT count(*) FROM decisions m WHERE m.candidate_merge_id=d.subject_candidate_merge_id)<>1)
    UNION ALL SELECT 1 FROM profiles p WHERE NOT EXISTS(SELECT 1 FROM applications m WHERE m.canonical_object_id=p.canonical_object_id AND m.proposal_id=p.source_proposal_id)
      OR NOT EXISTS(SELECT 1 FROM roots o WHERE o.canonical_object_id=p.canonical_object_id AND o.kind='AGENT_VERSION')
      OR EXISTS(SELECT 1 FROM applications m JOIN proposals q USING(proposal_id) WHERE m.canonical_object_id=p.canonical_object_id
        AND (q.behavior_fingerprint_algorithm<>p.behavior_fingerprint_algorithm OR q.behavior_fingerprint_schema_version<>p.behavior_fingerprint_schema_version OR q.behavior_fingerprint_value<>p.behavior_fingerprint_value
          OR (q.build_reference IS NOT NULL AND q.build_reference IS DISTINCT FROM p.build_reference)
          OR (q.runtime_framework_reference IS NOT NULL AND q.runtime_framework_reference IS DISTINCT FROM p.runtime_framework_reference)
          OR (q.entrypoint_reference IS NOT NULL AND q.entrypoint_reference IS DISTINCT FROM p.entrypoint_reference)
          OR (q.configuration_reference IS NOT NULL AND q.configuration_reference IS DISTINCT FROM p.configuration_reference)))
      OR (p.build_reference IS NOT NULL AND NOT EXISTS(SELECT 1 FROM applications m JOIN proposals q USING(proposal_id) WHERE m.canonical_object_id=p.canonical_object_id AND q.build_reference=p.build_reference))
      OR (p.runtime_framework_reference IS NOT NULL AND NOT EXISTS(SELECT 1 FROM applications m JOIN proposals q USING(proposal_id) WHERE m.canonical_object_id=p.canonical_object_id AND q.runtime_framework_reference=p.runtime_framework_reference))
      OR (p.entrypoint_reference IS NOT NULL AND NOT EXISTS(SELECT 1 FROM applications m JOIN proposals q USING(proposal_id) WHERE m.canonical_object_id=p.canonical_object_id AND q.entrypoint_reference=p.entrypoint_reference))
      OR (p.configuration_reference IS NOT NULL AND NOT EXISTS(SELECT 1 FROM applications m JOIN proposals q USING(proposal_id) WHERE m.canonical_object_id=p.canonical_object_id AND q.configuration_reference=p.configuration_reference))
    UNION ALL SELECT 1 FROM proposals q WHERE NOT EXISTS(SELECT 1 FROM links m WHERE m.candidate_id=q.agent_version_candidate_id AND m.canonical_object_kind='AGENT_VERSION'
      AND EXISTS(SELECT 1 FROM applications a WHERE a.canonical_object_id=m.canonical_object_id AND a.proposal_id=q.proposal_id))
  ), merge_sets AS MATERIALIZED (
    SELECT d.decision_id,
      jsonb_typeof(d.envelope->'contributingCandidateIds')='array'
      AND jsonb_array_length(CASE WHEN jsonb_typeof(d.envelope->'contributingCandidateIds')='array' THEN d.envelope->'contributingCandidateIds' ELSE '[]'::jsonb END)>=2
      AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d.envelope->'contributingCandidateIds')='array' THEN d.envelope->'contributingCandidateIds' ELSE '[]'::jsonb END) e WHERE jsonb_typeof(e.value)<>'string')
      AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(d.envelope->'contributingCandidateIds')='array' THEN d.envelope->'contributingCandidateIds' ELSE '[]'::jsonb END) e GROUP BY e.value HAVING count(*)<>1)
      AND (SELECT coalesce(jsonb_agg(e.value ORDER BY e.value COLLATE "C"),'[]'::jsonb) FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(d.envelope->'contributingCandidateIds')='array' THEN d.envelope->'contributingCandidateIds' ELSE '[]'::jsonb END) e)
        IS NOT DISTINCT FROM (SELECT coalesce(jsonb_agg(j.candidate_id ORDER BY j.candidate_id COLLATE "C"),'[]'::jsonb) FROM gov_repo.reconciliation_decision_merge_members j WHERE j.organisation_id=p_verified_organisation_id AND j.decision_id=d.decision_id) AS proven
    FROM decisions d WHERE d.family='CANDIDATE_MERGE'
  ), support_sets AS MATERIALIZED (
    -- An immutable declared set is a temporal membership proof; a mutable junction alone is not.
    SELECT 'DECISION'::text AS owner_type,d.decision_id AS owner_id,
      (d.envelope->'assertionIds' IS NOT DISTINCT FROM (SELECT coalesce(jsonb_agg(j.assertion_id ORDER BY j.assertion_id COLLATE "C"),'[]') FROM gov_repo.reconciliation_decision_assertions j WHERE j.organisation_id=p_verified_organisation_id AND j.decision_id=d.decision_id)
      AND d.envelope->'evidenceIds' IS NOT DISTINCT FROM (SELECT coalesce(jsonb_agg(j.evidence_id ORDER BY j.evidence_id COLLATE "C"),'[]') FROM gov_repo.reconciliation_decision_evidence j WHERE j.organisation_id=p_verified_organisation_id AND j.decision_id=d.decision_id)
      ) AS proven FROM decisions d
    UNION ALL SELECT 'ASSERTION',a.assertion_id,
      a.envelope->'evidenceIds' IS NOT DISTINCT FROM (SELECT coalesce(jsonb_agg(j.evidence_id ORDER BY j.evidence_id COLLATE "C"),'[]') FROM gov_repo.source_assertion_evidence j WHERE j.organisation_id=p_verified_organisation_id AND j.assertion_id=a.assertion_id)
      FROM assertions a
  ), nodes_raw AS MATERIALIZED (
    SELECT 'OBJECT:'||x.canonical_object_id AS key, 'OBJECT'::text AS record_type, x.canonical_object_id AS record_id, '0' AS record_version,
      x.organisation_id, x.decided_at AS effective_from, greatest(x.created_at,x.decision_recorded_at) AS recorded_at, (x.revision=0 AND x.coherent IS TRUE) AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY['DECISION:'||x.created_by_decision_id],NULL) AS dependencies,
      jsonb_build_object('kind',x.kind,'created_by_decision_id',x.created_by_decision_id) AS metadata
    FROM roots x
    UNION ALL
    SELECT 'RELATIONSHIP:'||x.relationship_state_id AS key, 'RELATIONSHIP'::text AS record_type, x.relationship_state_id AS record_id, x.revision::text AS record_version,
      x.organisation_id, x.valid_from AS effective_from, greatest(x.created_at,x.recorded_at) AS recorded_at, (x.revision=0
        AND EXISTS(SELECT 1 FROM decisions d WHERE d.decision_id=x.created_by_decision_id AND d.family='RELATIONSHIP' AND d.outcome='CREATE_NEW' AND d.relationship_type_code=x.relationship_type)
        AND EXISTS(SELECT 1 FROM roots s WHERE s.canonical_object_id=x.source_canonical_object_id AND s.kind=x.source_kind)
        AND EXISTS(SELECT 1 FROM roots t WHERE t.canonical_object_id=x.target_canonical_object_id AND t.kind=x.target_kind)) AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY['OBJECT:'||x.source_canonical_object_id,'OBJECT:'||x.target_canonical_object_id,'DECISION:'||x.created_by_decision_id],NULL) AS dependencies,
      jsonb_build_object('relationship_id',x.relationship_id,'relationship_type',x.relationship_type,'source_canonical_object_id',x.source_canonical_object_id,'source_kind',x.source_kind,'target_canonical_object_id',x.target_canonical_object_id,'target_kind',x.target_kind,'created_by_decision_id',x.created_by_decision_id) AS metadata
    FROM relations x
    UNION ALL
    SELECT 'MAPPING:'||x.mapping_id AS key, 'MAPPING'::text AS record_type, x.mapping_id AS record_id, '0' AS record_version,
      x.organisation_id, greatest(x.valid_from,x.decided_at,x.object_effective_at) AS effective_from, greatest(x.operation_recorded_at,x.event_recorded_at,x.decision_recorded_at,x.object_recorded_at,x.object_decision_recorded_at) AS recorded_at, (x.coherent IS TRUE AND x.mapping_count=1 AND x.operation_recorded_at IS NOT NULL AND x.event_recorded_at IS NOT NULL) AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY['OBJECT:'||x.canonical_object_id,'CANDIDATE:'||x.candidate_id,'DECISION:'||x.created_by_decision_id,CASE WHEN x.parent_canonical_object_id IS NOT NULL THEN 'OBJECT:'||x.parent_canonical_object_id END],NULL) AS dependencies,
      jsonb_build_object('canonical_object_id',x.canonical_object_id,'canonical_object_kind',x.canonical_object_kind,'candidate_id',x.candidate_id,'created_by_decision_id',x.created_by_decision_id,'source_connection_id',x.source_connection_id,'source_external_type',x.source_external_type,'source_external_id',x.source_external_id,'normalized_object_identity',x.normalized_object_identity,'parent_canonical_object_id',x.parent_canonical_object_id,'materialization_operation_id',x.materialization_operation_id,'outbox_event_id',x.outbox_event_id) AS metadata
    FROM links x
    UNION ALL
    SELECT 'DECISION:'||x.decision_id AS key, 'DECISION'::text AS record_type, x.decision_id AS record_id, x.contract_version AS record_version,
      x.organisation_id, x.decided_at AS effective_from, x.recorded_at AS recorded_at, (x.authority_kind='HUMAN' AND x.authority_reference IS NOT NULL) AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY[CASE WHEN x.subject_candidate_id IS NOT NULL THEN 'CANDIDATE:'||x.subject_candidate_id END,CASE WHEN x.relationship_candidate_id IS NOT NULL THEN 'CANDIDATE:'||x.relationship_candidate_id END,CASE WHEN x.canonical_object_id IS NOT NULL THEN 'OBJECT:'||x.canonical_object_id END],NULL) || CASE WHEN x.family='CANDIDATE_MERGE' THEN ARRAY(SELECT 'CANDIDATE:'||e.value FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(x.envelope->'contributingCandidateIds')='array' THEN x.envelope->'contributingCandidateIds' ELSE '[]'::jsonb END) e ORDER BY e.value COLLATE "C") ELSE ARRAY[]::text[] END AS dependencies,
      jsonb_build_object('family',x.family,'outcome',x.outcome,'candidate_kind',x.candidate_kind,'authority_kind',x.authority_kind,'authority_reference',x.authority_reference,'reason_code',x.reason_code,'subject_candidate_id',x.subject_candidate_id,'subject_candidate_merge_id',x.subject_candidate_merge_id,'canonical_object_id',x.canonical_object_id,'canonical_object_kind',x.canonical_object_kind,'relationship_candidate_id',x.relationship_candidate_id,'relationship_type_code',x.relationship_type_code,'candidate_merge_id',x.candidate_merge_id,'envelope_hash',x.envelope_hash,'contributing_candidate_ids_json',CASE WHEN x.family='CANDIDATE_MERGE' THEN (x.envelope->'contributingCandidateIds')::text ELSE NULL END) AS metadata
    FROM decisions x
    UNION ALL
    SELECT 'CANDIDATE:'||x.candidate_id AS key, 'CANDIDATE'::text AS record_type, x.candidate_id AS record_id, x.contract_version AS record_version,
      x.organisation_id, x.created_at AS effective_from, x.created_at AS recorded_at, (EXISTS(SELECT 1 FROM runs r WHERE r.run_id=x.acquisition_run_id AND r.source_connection_id=x.source_connection_id)) AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY['RUN:'||x.acquisition_run_id],NULL) AS dependencies,
      jsonb_build_object('candidate_kind',x.candidate_kind,'candidate_family',x.candidate_family,'finding_id',x.finding_id,'source_connection_id',x.source_connection_id,'source_external_type',x.source_external_type,'source_external_id',x.source_external_id,'acquisition_run_id',x.acquisition_run_id,'envelope_hash',x.envelope_hash) AS metadata
    FROM candidates x
    UNION ALL
    SELECT 'ASSERTION:'||x.assertion_id AS key, 'ASSERTION'::text AS record_type, x.assertion_id AS record_id, x.contract_version AS record_version,
      x.organisation_id, x.observed_at AS effective_from, greatest(x.recorded_at,x.created_at) AS recorded_at, (EXISTS(SELECT 1 FROM runs r WHERE r.run_id=x.run_id AND r.source_connection_id=x.source_connection_id)) AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY['RUN:'||x.run_id],NULL) AS dependencies,
      jsonb_build_object('run_id',x.run_id,'source_connection_id',x.source_connection_id,'source_external_type',x.source_external_type,'source_external_id',x.source_external_id,'snapshot_id',x.snapshot_id,'snapshot_content_hash',x.snapshot_content_hash,'snapshot_source_version',x.snapshot_source_version,'method_code',x.method_code,'method_version',x.method_version,'trust_state',x.trust_state,'envelope_hash',x.envelope_hash,
        'effective_valid_from',x.envelope#>>'{effectivePeriod,validFrom}','effective_valid_to',x.envelope#>>'{effectivePeriod,validTo}') AS metadata
    FROM assertions x
    UNION ALL
    SELECT 'EVIDENCE:'||x.evidence_id AS key, 'EVIDENCE'::text AS record_type, x.evidence_id AS record_id, x.contract_version AS record_version,
      x.organisation_id, x.captured_at AS effective_from, x.created_at AS recorded_at, (true) AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY[NULL::text],NULL) AS dependencies,
      jsonb_build_object('handling',x.handling,'content_hash',x.content_hash,'envelope_hash',x.envelope_hash) AS metadata
    FROM evidence x
    UNION ALL
    SELECT 'RUN:'||x.run_id AS key, 'RUN'::text AS record_type, x.run_id AS record_id, x.adapter_version AS record_version,
      x.organisation_id, x.started_at AS effective_from, greatest(x.created_at,x.updated_at) AS recorded_at, (x.status='SUCCEEDED' AND x.item_failures=0 AND x.completed_at>=x.started_at) AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY[NULL::text],NULL) AS dependencies,
      jsonb_build_object('source_connection_id',x.source_connection_id,'source_system_id',x.source_system_id,'adapter_name',x.adapter_name,'adapter_version',x.adapter_version,'mode',x.mode,'status',x.status,'source_version',x.source_version,
        'declared_started_at',to_char(x.started_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'declared_completed_at',to_char(x.completed_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) AS metadata
    FROM runs x
    UNION ALL
    SELECT 'INVOCATION:'||x.invocation_id AS key, 'INVOCATION'::text AS record_type, x.invocation_id AS record_id, '1' AS record_version,
      x.organisation_id, x.requested_at AS effective_from, x.recorded_at AS recorded_at, (EXISTS(SELECT 1 FROM decisions d WHERE d.decision_id=x.reconciliation_decision_id AND d.authority_reference=x.actor_reference AND d.outcome=x.requested_action) AND EXISTS(SELECT 1 FROM authorizations a WHERE a.authorization_decision_id=x.authorization_decision_id AND a.result='ALLOW' AND a.actor_reference=x.actor_reference AND a.requested_action=x.requested_action
        AND (a.review_subject_id IS NULL OR a.review_subject_id IS NOT DISTINCT FROM x.review_subject_id)
        AND EXISTS(SELECT 1 FROM decisions d WHERE d.decision_id=x.reconciliation_decision_id
          AND a.subject_candidate_id IS NOT DISTINCT FROM coalesce(d.subject_candidate_id,d.relationship_candidate_id)
          AND a.subject_candidate_merge_id IS NOT DISTINCT FROM coalesce(d.subject_candidate_merge_id,d.candidate_merge_id)))
      AND (x.review_subject_id IS NULL OR EXISTS(SELECT 1 FROM reviews r JOIN candidates c ON c.finding_id=r.finding_id
        AND c.candidate_kind=r.candidate_kind AND c.source_connection_id=r.source_connection_id
        AND c.source_external_type=r.source_external_type AND c.source_external_id=r.source_external_id
        JOIN decisions d ON c.candidate_id=coalesce(d.subject_candidate_id,d.relationship_candidate_id)
        WHERE r.review_subject_id=x.review_subject_id AND d.decision_id=x.reconciliation_decision_id))) AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY['DECISION:'||x.reconciliation_decision_id,'AUTHORIZATION:'||x.authorization_decision_id,CASE WHEN x.review_subject_id IS NOT NULL THEN 'REVIEW:'||x.review_subject_id END],NULL) AS dependencies,
      jsonb_build_object('reconciliation_decision_id',x.reconciliation_decision_id,'review_subject_id',x.review_subject_id,'authorization_decision_id',x.authorization_decision_id,'actor_kind',x.actor_kind,'actor_reference',x.actor_reference,'requested_action',x.requested_action,'reason_code',x.reason_code) AS metadata
    FROM invocations x
    UNION ALL
    SELECT 'AUTHORIZATION:'||x.authorization_decision_id AS key, 'AUTHORIZATION'::text AS record_type, x.authorization_decision_id AS record_id, '1' AS record_version,
      x.organisation_id, x.evaluated_at AS effective_from, x.recorded_at AS recorded_at, (x.result='ALLOW') AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY[NULL::text],NULL) AS dependencies,
      jsonb_build_object('actor_reference',x.actor_reference,'subject_kind',x.subject_kind,'subject_candidate_id',x.subject_candidate_id,'subject_candidate_merge_id',x.subject_candidate_merge_id,'requested_action',x.requested_action,'result',x.result,'policy_reference',x.policy_reference) AS metadata
    FROM authorizations x
    UNION ALL
    SELECT 'REVIEW:'||x.review_subject_id AS key, 'REVIEW'::text AS record_type, x.review_subject_id AS record_id, x.revision::text AS record_version,
      x.organisation_id, x.detected_at AS effective_from, greatest(x.created_at,x.updated_at) AS recorded_at, (EXISTS(SELECT 1 FROM candidates c WHERE c.finding_id=x.finding_id AND c.candidate_kind=x.candidate_kind AND c.source_connection_id=x.source_connection_id AND c.source_external_type=x.source_external_type AND c.source_external_id=x.source_external_id)) AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY[NULL::text],NULL) AS dependencies,
      jsonb_build_object('finding_id',x.finding_id,'candidate_kind',x.candidate_kind,'source_connection_id',x.source_connection_id,'source_external_type',x.source_external_type,'source_external_id',x.source_external_id,'state',x.state) AS metadata
    FROM reviews x
    UNION ALL
    SELECT 'PROFILE:'||x.canonical_object_id AS key, 'PROFILE'::text AS record_type, x.canonical_object_id AS record_id, x.revision::text AS record_version,
      x.organisation_id, x.updated_at AS effective_from, greatest(x.created_at,x.updated_at) AS recorded_at, (true) AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY['OBJECT:'||x.canonical_object_id,'PROPOSAL:'||x.source_proposal_id],NULL) AS dependencies,
      jsonb_build_object('source_proposal_id',x.source_proposal_id,'behavior_fingerprint_algorithm',x.behavior_fingerprint_algorithm,'behavior_fingerprint_schema_version',x.behavior_fingerprint_schema_version,'behavior_fingerprint_value',x.behavior_fingerprint_value,'build_reference',x.build_reference,'runtime_framework_reference',x.runtime_framework_reference,'entrypoint_reference',x.entrypoint_reference,'configuration_reference',x.configuration_reference) AS metadata
    FROM profiles x
    UNION ALL
    SELECT 'PROPOSAL:'||x.proposal_id AS key, 'PROPOSAL'::text AS record_type, x.proposal_id AS record_id, x.contract_version AS record_version,
      x.organisation_id, x.created_at AS effective_from, x.created_at AS recorded_at, (EXISTS(SELECT 1 FROM candidates c WHERE c.candidate_id=x.agent_version_candidate_id AND c.candidate_kind='AGENT_VERSION')) AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY['CANDIDATE:'||x.agent_version_candidate_id],NULL) AS dependencies,
      jsonb_build_object('agent_version_candidate_id',x.agent_version_candidate_id,'behavior_fingerprint_algorithm',x.behavior_fingerprint_algorithm,'behavior_fingerprint_schema_version',x.behavior_fingerprint_schema_version,'behavior_fingerprint_value',x.behavior_fingerprint_value,'build_reference',x.build_reference,'runtime_framework_reference',x.runtime_framework_reference,'entrypoint_reference',x.entrypoint_reference,'configuration_reference',x.configuration_reference) AS metadata
    FROM proposals x
    UNION ALL
    SELECT 'APPLICATION:'||x.materialization_id AS key, 'APPLICATION'::text AS record_type, x.materialization_id AS record_id, '1' AS record_version,
      x.organisation_id, x.applied_at AS effective_from, x.created_at AS recorded_at, (x.status='APPLIED') AS coherent,
      encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest,
      array_remove(ARRAY['PROFILE:'||x.canonical_object_id,'PROPOSAL:'||x.proposal_id],NULL) AS dependencies,
      jsonb_build_object('canonical_object_id',x.canonical_object_id,'proposal_id',x.proposal_id,'status',x.status) AS metadata
    FROM applications x
    UNION ALL
    SELECT 'JUNCTION:'||gov_repo.frame_identity(ARRAY[x.kind,x.owner_id,x.field_name,x.target_id]),'JUNCTION',
      gov_repo.frame_identity(ARRAY[x.kind,x.owner_id,x.field_name,x.target_id]),'1',p_verified_organisation_id,
      x.effective_from,x.recorded_at,true,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex'),
      ARRAY[x.owner_key,x.target_key],jsonb_build_object('kind',x.kind,'owner_id',x.owner_id,'field_name',x.field_name,'target_id',x.target_id)
    FROM junctions x

    UNION ALL SELECT 'TECH_STATE:'||t.state_id,'TECH_STATE',t.state_id,'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['OBJECT:'||t.canonical_object_id,'TECH_PROPOSAL:'||t.proposal_id,'TECH_DECISION:'||t.decision_id,CASE WHEN t.previous_state_id IS NULL THEN NULL ELSE 'TECH_STATE:'||t.previous_state_id END]::text[],NULL),
      jsonb_build_object('canonical_object_id',t.canonical_object_id::text,'object_kind',t.object_kind::text,'field_key',t.field_key::text,'proposal_id',t.proposal_id::text,'decision_id',t.decision_id::text,'previous_state_id',t.previous_state_id::text,'recorded_at',t.recorded_at::text) FROM tech_states t
    UNION ALL SELECT 'TECH_DECISION:'||t.decision_id,'TECH_DECISION',t.decision_id,'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['OBJECT:'||t.canonical_object_id,'TECH_PROPOSAL:'||t.proposal_id,'TECH_OBSERVATION:'||t.expected_source_observation_id,CASE WHEN t.expected_current_state_id IS NULL THEN NULL ELSE 'TECH_STATE:'||t.expected_current_state_id END,CASE WHEN t.policy_id IS NULL THEN NULL ELSE 'TECH_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.policy_version]) END]::text[],NULL),
      jsonb_build_object('canonical_object_id',t.canonical_object_id::text,'object_kind',t.object_kind::text,'field_key',t.field_key::text,'proposal_id',t.proposal_id::text,'expected_current_state_id',t.expected_current_state_id::text,'expected_source_observation_id',t.expected_source_observation_id::text,'expected_source_snapshot_id',t.expected_source_snapshot_id::text,'policy_id',t.policy_id::text,'policy_version',t.policy_version::text,'outcome',t.outcome::text,'actor_kind',t.actor_kind::text,'actor_reference',t.actor_reference::text,'rule_version',t.rule_version::text,'decided_at',t.decided_at::text) FROM tech_decisions t
    UNION ALL SELECT 'TECH_PROPOSAL:'||t.proposal_id,'TECH_PROPOSAL',t.proposal_id,'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['CANDIDATE:'||t.candidate_id]::text[],NULL),
      jsonb_build_object('candidate_id',t.candidate_id::text,'object_kind',t.object_kind::text,'field_key',t.field_key::text,'structural_kind',t.structural_kind::text,'technical_name',t.technical_name::text,'qualified_technical_locator',t.qualified_technical_locator::text,'technical_description',t.technical_description::text,'native_type',t.native_type::text,'connection_id',t.connection_id::text,'source_system_id',t.source_system_id::text,'external_type',t.external_type::text,'external_id',t.external_id::text,'normalized_object_identity',t.normalized_object_identity::text,'trust_state',t.trust_state::text,'attribute_code',t.attribute_code::text,'attribute_path',t.attribute_path::text) FROM tech_proposals t
    UNION ALL SELECT 'TECH_OBSERVATION:'||t.observation_id,'TECH_OBSERVATION',t.observation_id,'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['TECH_PROPOSAL:'||t.proposal_id,'CANDIDATE:'||t.candidate_id]::text[],NULL),
      jsonb_build_object('proposal_id',t.proposal_id::text,'candidate_id',t.candidate_id::text,'observed_at',t.observed_at::text,'snapshot_id',t.snapshot_id::text) FROM tech_observations t
    UNION ALL SELECT 'TECH_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.version]),'TECH_POLICY',gov_repo.frame_identity(ARRAY[t.policy_id,t.version]),t.version,t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY[]::text[],NULL),
      jsonb_build_object('policy_id',t.policy_id::text,'version',t.version::text,'object_kind',t.object_kind::text,'field_key',t.field_key::text,'source_system_id',t.source_system_id::text,'provider_code',t.provider_code::text,'connection_id',t.connection_id::text,'disposition',t.disposition::text,'rule_code',t.rule_code::text,'rule_version',t.rule_version::text) FROM tech_policies t
    UNION ALL SELECT 'TECH_POLICY_HEAD:'||t.policy_id,'TECH_POLICY_HEAD',t.policy_id,'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['TECH_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.version])]::text[],NULL),
      jsonb_build_object('policy_id',t.policy_id::text,'version',t.version::text) FROM tech_heads t
    UNION ALL SELECT 'EXEC_STATE:'||t.state_id,'EXEC_STATE',t.state_id,'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['OBJECT:'||t.canonical_object_id,'EXEC_SNAPSHOT:'||t.snapshot_id,'EXEC_DECISION:'||t.decision_id,CASE WHEN t.previous_state_id IS NULL THEN NULL ELSE 'EXEC_STATE:'||t.previous_state_id END]::text[],NULL),
      jsonb_build_object('canonical_object_id',t.canonical_object_id::text,'field_key',t.field_key::text,'snapshot_id',t.snapshot_id::text,'decision_id',t.decision_id::text,'previous_state_id',t.previous_state_id::text,'recorded_at',t.recorded_at::text) FROM exec_states t
    UNION ALL SELECT 'EXEC_DECISION:'||t.decision_id,'EXEC_DECISION',t.decision_id,'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['OBJECT:'||t.canonical_object_id,'EXEC_SNAPSHOT:'||t.snapshot_id,CASE WHEN t.expected_current_state_id IS NULL THEN NULL ELSE 'EXEC_STATE:'||t.expected_current_state_id END,CASE WHEN t.policy_id IS NULL THEN NULL ELSE 'EXEC_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.policy_version]) END]::text[],NULL),
      jsonb_build_object('canonical_object_id',t.canonical_object_id::text,'object_kind',t.object_kind::text,'snapshot_id',t.snapshot_id::text,'field_key',t.field_key::text,'expected_current_state_id',t.expected_current_state_id::text,'policy_id',t.policy_id::text,'policy_version',t.policy_version::text,'outcome',t.outcome::text,'actor_reference',t.actor_reference::text,'decided_at',t.decided_at::text,'content_digest',t.content_digest::text) FROM exec_decisions t
    UNION ALL SELECT 'EXEC_SNAPSHOT:'||t.snapshot_id,'EXEC_SNAPSHOT',t.snapshot_id,'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['CANDIDATE:'||t.candidate_id]::text[],NULL),
      jsonb_build_object('source_scope',t.source_scope::text,'candidate_id',t.candidate_id::text,'connection_id',t.connection_id::text,'source_system_id',t.source_system_id::text,'provider_code',t.provider_code::text,'external_type',t.external_type::text,'external_id',t.external_id::text,'declaration_key',t.declaration_key::text,'source_snapshot_id',t.source_snapshot_id::text,'fingerprint_value',t.fingerprint_value::text,'fingerprint_schema',t.fingerprint_schema::text,'authorization_state',t.authorization_state::text,'recorded_at',t.recorded_at::text,'content_digest',t.content_digest::text) FROM exec_snapshots t
    UNION ALL SELECT 'EXEC_FACT:'||gov_repo.frame_identity(ARRAY[t.snapshot_id,t.ordinal::text]),'EXEC_FACT',gov_repo.frame_identity(ARRAY[t.snapshot_id,t.ordinal::text]),'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['EXEC_SNAPSHOT:'||t.snapshot_id,'ASSERTION:'||t.assertion_id,'EVIDENCE:'||t.evidence_id,CASE WHEN t.tool_candidate_id IS NULL THEN NULL ELSE 'CANDIDATE:'||t.tool_candidate_id END]::text[],NULL),
      jsonb_build_object('snapshot_id',t.snapshot_id::text,'ordinal',t.ordinal::text,'field_key',t.field_key::text,'capability_reference',t.capability_reference::text,'tool_candidate_id',t.tool_candidate_id::text,'principal_kind',t.principal_kind::text,'principal_provider',t.principal_provider::text,'principal_authority',t.principal_authority::text,'principal_reference',t.principal_reference::text,'endpoint',t.endpoint::text,'protocol_kind',t.protocol_kind::text,'protocol_value',t.protocol_value::text,'scope_reference',t.scope_reference::text,'resource_reference',t.resource_reference::text,'assertion_id',t.assertion_id::text,'evidence_id',t.evidence_id::text) FROM exec_facts t
    UNION ALL SELECT 'EXEC_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.version]),'EXEC_POLICY',gov_repo.frame_identity(ARRAY[t.policy_id,t.version]),t.version,t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY[]::text[],NULL),
      jsonb_build_object('policy_id',t.policy_id::text,'version',t.version::text,'field_key',t.field_key::text,'source_system_id',t.source_system_id::text,'provider_code',t.provider_code::text,'connection_id',t.connection_id::text,'disposition',t.disposition::text) FROM exec_policies t
    UNION ALL SELECT 'EXEC_POLICY_HEAD:'||t.policy_id,'EXEC_POLICY_HEAD',t.policy_id,'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['EXEC_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.version])]::text[],NULL),
      jsonb_build_object('policy_id',t.policy_id::text,'version',t.version::text) FROM exec_heads t
    UNION ALL SELECT 'TECH_REVIEW_OBSERVATION:'||gov_repo.frame_identity(ARRAY[t.decision_id,t.observation_id]),'TECH_REVIEW_OBSERVATION',gov_repo.frame_identity(ARRAY[t.decision_id,t.observation_id]),'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['TECH_DECISION:'||t.decision_id,'TECH_OBSERVATION:'||t.observation_id]::text[],NULL),
      jsonb_build_object('decision_id',t.decision_id::text,'observation_id',t.observation_id::text) FROM tech_review_observation t
    UNION ALL SELECT 'TECH_OBSERVATION_ASSERTION:'||gov_repo.frame_identity(ARRAY[t.observation_id,t.assertion_id]),'TECH_OBSERVATION_ASSERTION',gov_repo.frame_identity(ARRAY[t.observation_id,t.assertion_id]),'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['TECH_OBSERVATION:'||t.observation_id,'ASSERTION:'||t.assertion_id]::text[],NULL),
      jsonb_build_object('observation_id',t.observation_id::text,'assertion_id',t.assertion_id::text) FROM tech_observation_assertion t
    UNION ALL SELECT 'TECH_OBSERVATION_EVIDENCE:'||gov_repo.frame_identity(ARRAY[t.observation_id,t.evidence_id]),'TECH_OBSERVATION_EVIDENCE',gov_repo.frame_identity(ARRAY[t.observation_id,t.evidence_id]),'1',t.organisation_id,
      NULL::timestamptz,NULL::timestamptz,true,encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),
      array_remove(ARRAY['TECH_OBSERVATION:'||t.observation_id,'EVIDENCE:'||t.evidence_id]::text[],NULL),
      jsonb_build_object('observation_id',t.observation_id::text,'evidence_id',t.evidence_id::text) FROM tech_observation_evidence t
  ), classified AS MATERIALIZED (
    SELECT n.*,
      CASE WHEN record_type LIKE 'TECH\_%' ESCAPE '\' THEN 'TECHNICAL' WHEN record_type LIKE 'EXEC\_%' ESCAPE '\' THEN 'EXECUTION'
        WHEN record_type IN ('PROFILE','PROPOSAL','APPLICATION') OR (record_type='JUNCTION' AND metadata->>'kind' IN ('PROFILE_ASSERTION','PROFILE_EVIDENCE','PROPOSAL_ASSERTION','PROPOSAL_EVIDENCE')) THEN 'PROFILE'
        WHEN record_type='RUN' THEN 'RUNS'
        WHEN record_type IN ('ASSERTION','EVIDENCE') OR (record_type='JUNCTION' AND metadata->>'kind'='ASSERTION_EVIDENCE') THEN 'EVIDENCE'
        WHEN record_type IN ('OBJECT','RELATIONSHIP','MAPPING','CANDIDATE') THEN 'IDENTITY' ELSE 'RECONCILIATION' END AS component,
      CASE WHEN record_type LIKE 'TECH\_%' ESCAPE '\' OR record_type LIKE 'EXEC\_%' ESCAPE '\' THEN false
        WHEN record_type IN ('PROFILE','RUN','REVIEW')
        OR (record_type='JUNCTION' AND metadata->>'kind' IN ('PROFILE_ASSERTION','PROFILE_EVIDENCE','PROPOSAL_ASSERTION','PROPOSAL_EVIDENCE'))
        THEN false
        WHEN record_type='JUNCTION' AND metadata->>'kind' IN ('DECISION_ASSERTION','DECISION_EVIDENCE') THEN EXISTS(SELECT 1 FROM support_sets q WHERE q.owner_type='DECISION' AND q.owner_id=n.metadata->>'owner_id' AND q.proven)
        WHEN record_type='JUNCTION' AND metadata->>'kind'='ASSERTION_EVIDENCE' THEN EXISTS(SELECT 1 FROM support_sets q WHERE q.owner_type='ASSERTION' AND q.owner_id=n.metadata->>'owner_id' AND q.proven)
        WHEN record_type='JUNCTION' AND metadata->>'kind'='MERGE_CANDIDATE' THEN EXISTS(SELECT 1 FROM merge_sets q WHERE q.decision_id=n.metadata->>'owner_id' AND q.proven IS TRUE)
        ELSE true END AS has_immutable_time_basis
    FROM nodes_raw n
  ), nodes AS MATERIALIZED (
    SELECT key,record_type,record_id,record_version,organisation_id,coherent,state_digest,dependencies,metadata,component,
      CASE WHEN has_immutable_time_basis THEN effective_from ELSE NULL::timestamptz END AS effective_from,
      CASE WHEN has_immutable_time_basis THEN recorded_at ELSE NULL::timestamptz END AS recorded_at,
      CASE WHEN has_immutable_time_basis THEN 'PROVEN' ELSE 'UNKNOWN' END AS temporal_state,
      CASE WHEN NOT has_immutable_time_basis THEN NULL
        WHEN record_type='MAPPING' THEN 'EXACT_MATERIALIZATION_OPERATION_AND_EVENT'
        WHEN record_type='JUNCTION' AND metadata->>'kind' IN ('DECISION_ASSERTION','DECISION_EVIDENCE') THEN 'IMMUTABLE_DECISION_DECLARED_SUPPORT_SET'
        WHEN record_type='JUNCTION' AND metadata->>'kind'='ASSERTION_EVIDENCE' THEN 'IMMUTABLE_ASSERTION_DECLARED_SUPPORT_SET'
        WHEN record_type='JUNCTION' AND metadata->>'kind'='MERGE_CANDIDATE' THEN 'IMMUTABLE_MERGE_DECLARED_SET'
        ELSE 'IMMUTABLE_ROW_TIMES' END AS temporal_proof_basis
    FROM classified
  ), admission_edges AS MATERIALIZED (
    -- Membership direction, deliberately distinct from semantic dependencies.
    -- Every observed admission path participates; a proved alternative cannot
    -- mask a path through an UNKNOWN junction.
    SELECT 'OBJECT:'||(m.metadata->>'canonical_object_id') AS parent_key,m.key AS child_key FROM nodes m WHERE m.record_type='MAPPING'
    UNION SELECT s.key,d.key FROM nodes s JOIN nodes d ON d.record_type='DECISION' AND s.metadata->>'created_by_decision_id'=d.record_id WHERE s.record_type IN ('OBJECT','RELATIONSHIP','MAPPING')
    UNION SELECT s.key,d.key FROM nodes s JOIN nodes d ON d.record_type='DECISION' AND s.metadata->>'subject_candidate_merge_id'=d.metadata->>'candidate_merge_id' WHERE s.record_type='DECISION'
    UNION SELECT d.key,c.key FROM nodes d JOIN nodes c ON c.record_type='CANDIDATE' AND c.record_id IN (d.metadata->>'subject_candidate_id',d.metadata->>'relationship_candidate_id') WHERE d.record_type='DECISION'
    UNION SELECT p.key,c.key FROM nodes p JOIN nodes c ON c.record_type='CANDIDATE' AND c.record_id=p.metadata->>'agent_version_candidate_id' WHERE p.record_type='PROPOSAL'
    UNION SELECT 'DECISION:'||(i.metadata->>'reconciliation_decision_id'),i.key FROM nodes i WHERE i.record_type='INVOCATION'
    UNION SELECT i.key,a.key FROM nodes i JOIN nodes a ON a.record_type='AUTHORIZATION' AND a.record_id=i.metadata->>'authorization_decision_id' WHERE i.record_type='INVOCATION'
    UNION SELECT i.key,r.key FROM nodes i JOIN nodes r ON r.record_type='REVIEW' AND r.record_id=i.metadata->>'review_subject_id' WHERE i.record_type='INVOCATION'
    UNION SELECT 'OBJECT:'||p.record_id,p.key FROM nodes p WHERE p.record_type='PROFILE'
    UNION SELECT 'PROFILE:'||(a.metadata->>'canonical_object_id'),a.key FROM nodes a WHERE a.record_type='APPLICATION'
    UNION SELECT p.key,q.key FROM nodes p JOIN nodes q ON q.record_type='PROPOSAL' AND q.record_id=p.metadata->>'source_proposal_id' WHERE p.record_type='PROFILE'
    UNION SELECT a.key,q.key FROM nodes a JOIN nodes q ON q.record_type='PROPOSAL' AND q.record_id=a.metadata->>'proposal_id' WHERE a.record_type='APPLICATION'
    UNION SELECT j.dependencies[1],j.key FROM nodes j WHERE j.record_type='JUNCTION'
    UNION SELECT j.key,j.dependencies[2] FROM nodes j WHERE j.record_type='JUNCTION'
    UNION SELECT c.key,'RUN:'||(c.metadata->>'acquisition_run_id') FROM nodes c WHERE c.record_type='CANDIDATE'
    UNION SELECT a.key,'RUN:'||(a.metadata->>'run_id') FROM nodes a WHERE a.record_type='ASSERTION'
    UNION SELECT 'OBJECT:'||t.canonical_object_id AS parent_key,'TECH_STATE:'||t.state_id AS child_key FROM tech_states t
    UNION SELECT 'OBJECT:'||t.canonical_object_id AS parent_key,'TECH_DECISION:'||t.decision_id AS child_key FROM tech_decisions t
    UNION SELECT 'TECH_PROPOSAL:'||t.proposal_id AS parent_key,'TECH_OBSERVATION:'||t.observation_id AS child_key FROM tech_observations t
    UNION SELECT 'OBJECT:'||t.canonical_object_id AS parent_key,'EXEC_STATE:'||t.state_id AS child_key FROM exec_states t
    UNION SELECT 'OBJECT:'||t.canonical_object_id AS parent_key,'EXEC_DECISION:'||t.decision_id AS child_key FROM exec_decisions t
    UNION SELECT 'EXEC_SNAPSHOT:'||t.snapshot_id AS parent_key,'EXEC_FACT:'||gov_repo.frame_identity(ARRAY[t.snapshot_id,t.ordinal::text]) AS child_key FROM exec_facts t
    UNION SELECT 'TECH_DECISION:'||t.decision_id AS parent_key,'TECH_REVIEW_OBSERVATION:'||gov_repo.frame_identity(ARRAY[t.decision_id,t.observation_id]) AS child_key FROM tech_review_observation t
    UNION SELECT 'TECH_OBSERVATION:'||t.observation_id AS parent_key,'TECH_OBSERVATION_ASSERTION:'||gov_repo.frame_identity(ARRAY[t.observation_id,t.assertion_id]) AS child_key FROM tech_observation_assertion t
    UNION SELECT 'TECH_OBSERVATION:'||t.observation_id AS parent_key,'TECH_OBSERVATION_EVIDENCE:'||gov_repo.frame_identity(ARRAY[t.observation_id,t.evidence_id]) AS child_key FROM tech_observation_evidence t
    UNION SELECT 'TECH_STATE:'||t.state_id,'TECH_PROPOSAL:'||t.proposal_id FROM tech_states t WHERE 'TECH_PROPOSAL:'||t.proposal_id IS NOT NULL
    UNION SELECT 'TECH_STATE:'||t.state_id,'TECH_DECISION:'||t.decision_id FROM tech_states t WHERE 'TECH_DECISION:'||t.decision_id IS NOT NULL
    UNION SELECT 'TECH_DECISION:'||t.decision_id,'TECH_PROPOSAL:'||t.proposal_id FROM tech_decisions t WHERE 'TECH_PROPOSAL:'||t.proposal_id IS NOT NULL
    UNION SELECT 'TECH_DECISION:'||t.decision_id,'TECH_OBSERVATION:'||t.expected_source_observation_id FROM tech_decisions t WHERE 'TECH_OBSERVATION:'||t.expected_source_observation_id IS NOT NULL
    UNION SELECT 'TECH_DECISION:'||t.decision_id,CASE WHEN t.policy_id IS NULL THEN NULL ELSE 'TECH_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.policy_version]) END FROM tech_decisions t WHERE CASE WHEN t.policy_id IS NULL THEN NULL ELSE 'TECH_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.policy_version]) END IS NOT NULL
    UNION SELECT 'TECH_PROPOSAL:'||t.proposal_id,'CANDIDATE:'||t.candidate_id FROM tech_proposals t WHERE 'CANDIDATE:'||t.candidate_id IS NOT NULL
    UNION SELECT 'TECH_OBSERVATION:'||t.observation_id,'TECH_PROPOSAL:'||t.proposal_id FROM tech_observations t WHERE 'TECH_PROPOSAL:'||t.proposal_id IS NOT NULL
    UNION SELECT 'TECH_OBSERVATION:'||t.observation_id,'CANDIDATE:'||t.candidate_id FROM tech_observations t WHERE 'CANDIDATE:'||t.candidate_id IS NOT NULL
    UNION SELECT 'TECH_POLICY_HEAD:'||t.policy_id,'TECH_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.version]) FROM tech_heads t WHERE 'TECH_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.version]) IS NOT NULL
    UNION SELECT 'EXEC_STATE:'||t.state_id,'EXEC_SNAPSHOT:'||t.snapshot_id FROM exec_states t WHERE 'EXEC_SNAPSHOT:'||t.snapshot_id IS NOT NULL
    UNION SELECT 'EXEC_STATE:'||t.state_id,'EXEC_DECISION:'||t.decision_id FROM exec_states t WHERE 'EXEC_DECISION:'||t.decision_id IS NOT NULL
    UNION SELECT 'EXEC_DECISION:'||t.decision_id,'EXEC_SNAPSHOT:'||t.snapshot_id FROM exec_decisions t WHERE 'EXEC_SNAPSHOT:'||t.snapshot_id IS NOT NULL
    UNION SELECT 'EXEC_DECISION:'||t.decision_id,CASE WHEN t.policy_id IS NULL THEN NULL ELSE 'EXEC_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.policy_version]) END FROM exec_decisions t WHERE CASE WHEN t.policy_id IS NULL THEN NULL ELSE 'EXEC_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.policy_version]) END IS NOT NULL
    UNION SELECT 'EXEC_SNAPSHOT:'||t.snapshot_id,'CANDIDATE:'||t.candidate_id FROM exec_snapshots t WHERE 'CANDIDATE:'||t.candidate_id IS NOT NULL
    UNION SELECT 'EXEC_FACT:'||gov_repo.frame_identity(ARRAY[t.snapshot_id,t.ordinal::text]),'EXEC_SNAPSHOT:'||t.snapshot_id FROM exec_facts t WHERE 'EXEC_SNAPSHOT:'||t.snapshot_id IS NOT NULL
    UNION SELECT 'EXEC_FACT:'||gov_repo.frame_identity(ARRAY[t.snapshot_id,t.ordinal::text]),'ASSERTION:'||t.assertion_id FROM exec_facts t WHERE 'ASSERTION:'||t.assertion_id IS NOT NULL
    UNION SELECT 'EXEC_FACT:'||gov_repo.frame_identity(ARRAY[t.snapshot_id,t.ordinal::text]),'EVIDENCE:'||t.evidence_id FROM exec_facts t WHERE 'EVIDENCE:'||t.evidence_id IS NOT NULL
    UNION SELECT 'EXEC_FACT:'||gov_repo.frame_identity(ARRAY[t.snapshot_id,t.ordinal::text]),CASE WHEN t.tool_candidate_id IS NULL THEN NULL ELSE 'CANDIDATE:'||t.tool_candidate_id END FROM exec_facts t WHERE CASE WHEN t.tool_candidate_id IS NULL THEN NULL ELSE 'CANDIDATE:'||t.tool_candidate_id END IS NOT NULL
    UNION SELECT 'EXEC_POLICY_HEAD:'||t.policy_id,'EXEC_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.version]) FROM exec_heads t WHERE 'EXEC_POLICY:'||gov_repo.frame_identity(ARRAY[t.policy_id,t.version]) IS NOT NULL
    UNION SELECT 'TECH_REVIEW_OBSERVATION:'||gov_repo.frame_identity(ARRAY[t.decision_id,t.observation_id]),'TECH_DECISION:'||t.decision_id FROM tech_review_observation t WHERE 'TECH_DECISION:'||t.decision_id IS NOT NULL
    UNION SELECT 'TECH_REVIEW_OBSERVATION:'||gov_repo.frame_identity(ARRAY[t.decision_id,t.observation_id]),'TECH_OBSERVATION:'||t.observation_id FROM tech_review_observation t WHERE 'TECH_OBSERVATION:'||t.observation_id IS NOT NULL
    UNION SELECT 'TECH_OBSERVATION_ASSERTION:'||gov_repo.frame_identity(ARRAY[t.observation_id,t.assertion_id]),'TECH_OBSERVATION:'||t.observation_id FROM tech_observation_assertion t WHERE 'TECH_OBSERVATION:'||t.observation_id IS NOT NULL
    UNION SELECT 'TECH_OBSERVATION_ASSERTION:'||gov_repo.frame_identity(ARRAY[t.observation_id,t.assertion_id]),'ASSERTION:'||t.assertion_id FROM tech_observation_assertion t WHERE 'ASSERTION:'||t.assertion_id IS NOT NULL
    UNION SELECT 'TECH_OBSERVATION_EVIDENCE:'||gov_repo.frame_identity(ARRAY[t.observation_id,t.evidence_id]),'TECH_OBSERVATION:'||t.observation_id FROM tech_observation_evidence t WHERE 'TECH_OBSERVATION:'||t.observation_id IS NOT NULL
    UNION SELECT 'TECH_OBSERVATION_EVIDENCE:'||gov_repo.frame_identity(ARRAY[t.observation_id,t.evidence_id]),'EVIDENCE:'||t.evidence_id FROM tech_observation_evidence t WHERE 'EVIDENCE:'||t.evidence_id IS NOT NULL
    UNION SELECT 'MAPPING:'||m.mapping_id,'EXEC_SNAPSHOT:'||s.snapshot_id FROM links m JOIN exec_snapshots s ON m.candidate_id=s.candidate_id AND m.normalized_object_identity=s.candidate_id AND m.canonical_object_kind='AGENT_VERSION' AND m.source_connection_id=s.connection_id AND m.source_external_type=s.external_type AND m.source_external_id=s.external_id
    UNION SELECT 'TECH_DECISION:'||d.decision_id,'TECH_POLICY_HEAD:'||h.policy_id FROM tech_decisions d JOIN tech_heads h ON h.policy_id=d.policy_id
    UNION SELECT 'EXEC_DECISION:'||d.decision_id,'EXEC_POLICY_HEAD:'||h.policy_id FROM exec_decisions d JOIN exec_heads h ON h.policy_id=d.policy_id
  ), admission_reachable(key) AS (
    SELECT key FROM nodes WHERE record_type IN ('OBJECT','RELATIONSHIP')
    UNION SELECT e.child_key FROM admission_reachable r JOIN admission_edges e ON e.parent_key=r.key
  ), admission_unknown(key) AS (
    SELECT n.key FROM nodes n WHERE n.temporal_state='UNKNOWN'
      OR NOT EXISTS(SELECT 1 FROM admission_reachable r WHERE r.key=n.key)
    UNION SELECT e.child_key FROM admission_unknown u JOIN admission_edges e ON e.parent_key=u.key
  ), admitted_nodes AS MATERIALIZED (
    SELECT n.*,ARRAY(SELECT e.parent_key FROM admission_edges e WHERE e.child_key=n.key ORDER BY e.parent_key COLLATE "C") AS admitted_by,
      CASE WHEN EXISTS(SELECT 1 FROM admission_unknown u WHERE u.key=n.key) THEN 'UNKNOWN' ELSE 'PROVEN' END AS admission_state
    FROM nodes n
  ), component_status AS MATERIALIZED (
    -- Empty profile/run components cannot attest historical absence either.
    SELECT c.component,
      c.component NOT IN ('PROFILE','RUNS','TECHNICAL','EXECUTION')
        AND NOT EXISTS(SELECT 1 FROM admitted_nodes n WHERE n.component=c.component AND (n.temporal_state='UNKNOWN' OR n.admission_state='UNKNOWN'))
        AND NOT(c.component='EVIDENCE' AND EXISTS(SELECT 1 FROM nodes n WHERE n.record_type='ASSERTION'))
        AND NOT(c.component IN ('IDENTITY','RECONCILIATION') AND EXISTS(SELECT 1 FROM merge_sets q WHERE q.proven IS NOT TRUE))
        AND NOT EXISTS(SELECT 1 FROM support_sets q WHERE NOT q.proven AND c.component=CASE q.owner_type WHEN 'DECISION' THEN 'RECONCILIATION' ELSE 'EVIDENCE' END) AS complete
    FROM unnest(ARRAY['IDENTITY','EVIDENCE','RUNS','RECONCILIATION','PROFILE','TECHNICAL','EXECUTION']) c(component)
  ), members AS MATERIALIZED (
    SELECT key, jsonb_build_object('key',key,'record_type',record_type,'record_id',record_id,'record_version',record_version,
      'organisation_id',organisation_id,'effective_from',to_char(effective_from,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'recorded_at',to_char(recorded_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'state_digest',state_digest,
      'dependencies',to_jsonb(dependencies),'metadata',metadata,'component',component,
      'temporal',jsonb_build_object('state',temporal_state,'proof_basis',temporal_proof_basis,
        'reason_codes',CASE WHEN temporal_state='UNKNOWN' THEN '["TEMPORAL_PROOF_UNAVAILABLE"]'::jsonb ELSE '[]'::jsonb END),
      'admitted_by',to_jsonb(admitted_by),'admission',jsonb_build_object('state',admission_state,
        'reason_codes',CASE WHEN admission_state='UNKNOWN' THEN '["TEMPORAL_PROOF_UNAVAILABLE"]'::jsonb ELSE '[]'::jsonb END))::text AS payload,
      row_number() OVER(ORDER BY key COLLATE "C") AS ordinal
    FROM admitted_nodes
  ), hashed AS MATERIALIZED (
    SELECT *,encode(sha256(convert_to(payload,'UTF8')),'hex') AS digest FROM members
  ), pages AS (
    SELECT (ordinal-1)/p_page_size AS page,jsonb_agg(jsonb_build_object('payload',payload,'digest',digest) ORDER BY ordinal) AS members
    FROM hashed GROUP BY (ordinal-1)/p_page_size
  ), proof AS MATERIALIZED (
    SELECT jsonb_build_object('organisation_id',p_verified_organisation_id,'acquisition_id',p_acquisition_id,
      'effective_at',to_char(p_effective_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'recorded_cutoff',to_char(p_recorded_cutoff,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'database_snapshot',pg_current_snapshot()::text,
      'resolver_version','TA003_S3D_V1','page_size',p_page_size,
      'components',(SELECT jsonb_agg(jsonb_build_object('component',component,'complete',complete,
        'temporal_state',CASE WHEN complete THEN 'PROVEN' ELSE 'UNKNOWN' END,
        'reason_codes',CASE WHEN complete THEN '[]'::jsonb ELSE '["TEMPORAL_PROOF_UNAVAILABLE"]'::jsonb END) ORDER BY component COLLATE "C") FROM component_status),
      'resolver_digest',encode(sha256(convert_to(pg_get_functiondef('gov_repo.hub_read_tenant_fields_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)'::regprocedure),'UTF8')),'hex'),
      'membership_digest',encode(sha256(convert_to(coalesce((SELECT string_agg(digest,'' ORDER BY ordinal) FROM hashed),''),'UTF8')),'hex'),
      'session_binding',encode(sha256(convert_to(gov_repo.frame_identity(ARRAY[p_verified_organisation_id::text,p_verified_actor_user_id::text,p_verified_session_iat::text,p_verified_session_exp::text,p_verified_credential_epoch::text]),'UTF8')),'hex'))::text AS payload
  )
  SELECT CASE WHEN EXISTS(SELECT 1 FROM invalid)
    OR EXISTS(SELECT 1 FROM decision_ids i WHERE NOT EXISTS(SELECT 1 FROM decisions d WHERE d.decision_id=i.decision_id))
    OR EXISTS(SELECT 1 FROM assertion_ids i WHERE NOT EXISTS(SELECT 1 FROM assertions a WHERE a.assertion_id=i.assertion_id))
    OR EXISTS(SELECT 1 FROM evidence_ids i WHERE NOT EXISTS(SELECT 1 FROM evidence e WHERE e.evidence_id=i.evidence_id))
    OR EXISTS(SELECT 1 FROM nodes n WHERE coherent IS NOT TRUE
      OR (temporal_state='PROVEN' AND (effective_from IS NULL OR recorded_at IS NULL
        OR NOT isfinite(effective_from) OR NOT isfinite(recorded_at) OR effective_from>p_effective_at OR recorded_at>p_recorded_cutoff))
      OR EXISTS(SELECT 1 FROM unnest(n.dependencies) dep WHERE NOT EXISTS(SELECT 1 FROM nodes target WHERE target.key=dep)))
    OR EXISTS(SELECT 1 FROM nodes GROUP BY key HAVING count(*)<>1)
    OR EXISTS(SELECT 1 FROM admission_edges e WHERE NOT EXISTS(SELECT 1 FROM nodes n WHERE n.key=e.parent_key) OR NOT EXISTS(SELECT 1 FROM nodes n WHERE n.key=e.child_key))

    -- Do not let an invalid tenant-bearing root disappear in an inner join.
    OR EXISTS(SELECT 1 FROM gov_repo.technical_field_states t WHERE t.organisation_id=p_verified_organisation_id
      AND NOT EXISTS(SELECT 1 FROM objects o WHERE o.canonical_object_id=t.canonical_object_id AND o.kind=t.object_kind))
    OR EXISTS(SELECT 1 FROM gov_repo.technical_field_decisions t WHERE t.organisation_id=p_verified_organisation_id
      AND NOT EXISTS(SELECT 1 FROM objects o WHERE o.canonical_object_id=t.canonical_object_id AND o.kind=t.object_kind))
    OR EXISTS(SELECT 1 FROM gov_repo.execution_field_states t WHERE t.organisation_id=p_verified_organisation_id
      AND NOT EXISTS(SELECT 1 FROM objects o WHERE o.canonical_object_id=t.canonical_object_id AND o.kind='AGENT_VERSION'))
    OR EXISTS(SELECT 1 FROM gov_repo.execution_field_decisions t WHERE t.organisation_id=p_verified_organisation_id
      AND NOT EXISTS(SELECT 1 FROM objects o WHERE o.canonical_object_id=t.canonical_object_id AND o.kind='AGENT_VERSION'))
    OR EXISTS(SELECT 1 FROM gov_repo.execution_source_facts t WHERE t.organisation_id=p_verified_organisation_id
      AND NOT EXISTS(SELECT 1 FROM gov_repo.execution_source_snapshots s WHERE s.organisation_id=t.organisation_id AND s.snapshot_id=t.snapshot_id))
    OR EXISTS(SELECT 1 FROM gov_repo.technical_field_decision_observations t WHERE t.organisation_id=p_verified_organisation_id
      AND NOT EXISTS(SELECT 1 FROM gov_repo.technical_field_decisions d WHERE d.organisation_id=t.organisation_id AND d.decision_id=t.decision_id))
    OR EXISTS(SELECT 1 FROM gov_repo.technical_fact_observation_assertions t WHERE t.organisation_id=p_verified_organisation_id
      AND NOT EXISTS(SELECT 1 FROM gov_repo.technical_fact_observations o WHERE o.organisation_id=t.organisation_id AND o.observation_id=t.observation_id))
    OR EXISTS(SELECT 1 FROM gov_repo.technical_fact_observation_evidence t WHERE t.organisation_id=p_verified_organisation_id
      AND NOT EXISTS(SELECT 1 FROM gov_repo.technical_fact_observations o WHERE o.organisation_id=t.organisation_id AND o.observation_id=t.observation_id))
    OR EXISTS(SELECT 1 FROM tech_decisions d WHERE NOT EXISTS(SELECT 1 FROM roots r WHERE r.canonical_object_id=d.canonical_object_id AND r.kind=d.object_kind)
      OR NOT EXISTS(SELECT 1 FROM tech_proposals p JOIN links m ON m.candidate_id=p.candidate_id AND m.canonical_object_id=d.canonical_object_id
        AND m.canonical_object_kind=p.object_kind AND m.source_connection_id=p.connection_id AND m.source_external_type=p.external_type
        AND m.source_external_id=p.external_id AND m.normalized_object_identity=p.normalized_object_identity
        WHERE p.proposal_id=d.proposal_id AND p.field_key=d.field_key AND p.object_kind=d.object_kind)
      OR NOT EXISTS(SELECT 1 FROM tech_observations o WHERE o.observation_id=d.expected_source_observation_id AND o.proposal_id=d.proposal_id AND o.snapshot_id=d.expected_source_snapshot_id)
      OR (d.policy_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM tech_policies p JOIN tech_proposals q ON q.proposal_id=d.proposal_id
        WHERE p.policy_id=d.policy_id AND p.version=d.policy_version AND p.field_key=d.field_key AND p.object_kind=d.object_kind
        AND p.source_system_id=q.source_system_id AND (p.connection_id IS NULL OR p.connection_id=q.connection_id))))
    OR EXISTS(SELECT 1 FROM tech_states s WHERE NOT EXISTS(SELECT 1 FROM tech_decisions d WHERE d.decision_id=s.decision_id
      AND d.canonical_object_id=s.canonical_object_id AND d.object_kind=s.object_kind AND d.field_key=s.field_key AND d.proposal_id=s.proposal_id
      AND d.outcome='ACCEPT_PROPOSED' AND d.expected_current_state_id IS NOT DISTINCT FROM s.previous_state_id AND d.decided_at=s.recorded_at))
    OR EXISTS(SELECT 1 FROM tech_states s WHERE s.previous_state_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM tech_states p
      WHERE p.state_id=s.previous_state_id AND p.canonical_object_id=s.canonical_object_id AND p.object_kind=s.object_kind AND p.field_key=s.field_key))
    OR EXISTS(SELECT 1 FROM tech_observations o WHERE NOT EXISTS(SELECT 1 FROM tech_proposals p JOIN candidates c ON c.candidate_id=o.candidate_id
      WHERE p.proposal_id=o.proposal_id AND c.candidate_kind=p.object_kind AND c.source_connection_id=p.connection_id AND c.source_external_type=p.external_type AND c.source_external_id=p.external_id))
    OR EXISTS(SELECT 1 FROM tech_review_observation j JOIN tech_decisions d USING(decision_id) JOIN tech_observations o USING(observation_id) WHERE o.proposal_id<>d.proposal_id)
    OR EXISTS(SELECT 1 FROM exec_snapshots s WHERE (SELECT count(*) FROM links m WHERE m.canonical_object_kind='AGENT_VERSION'
      AND m.candidate_id=s.candidate_id AND m.normalized_object_identity=s.candidate_id AND m.source_connection_id=s.connection_id
      AND m.source_external_type=s.external_type AND m.source_external_id=s.external_id)<>1)
    OR EXISTS(SELECT 1 FROM exec_decisions d WHERE NOT EXISTS(SELECT 1 FROM roots r WHERE r.canonical_object_id=d.canonical_object_id AND r.kind='AGENT_VERSION')
      OR NOT EXISTS(SELECT 1 FROM exec_snapshots s JOIN links m ON m.candidate_id=s.candidate_id AND m.normalized_object_identity=s.candidate_id
        AND m.source_connection_id=s.connection_id AND m.source_external_type=s.external_type AND m.source_external_id=s.external_id
        AND m.canonical_object_kind='AGENT_VERSION' AND m.canonical_object_id=d.canonical_object_id WHERE s.snapshot_id=d.snapshot_id)
      OR (d.policy_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM exec_policies p JOIN exec_snapshots s ON s.snapshot_id=d.snapshot_id
        WHERE p.policy_id=d.policy_id AND p.version=d.policy_version AND p.field_key=d.field_key AND p.source_system_id=s.source_system_id
        AND p.provider_code=s.provider_code AND (p.connection_id IS NULL OR p.connection_id=s.connection_id))))
    OR EXISTS(SELECT 1 FROM exec_states s WHERE NOT EXISTS(SELECT 1 FROM exec_decisions d WHERE d.decision_id=s.decision_id
      AND d.canonical_object_id=s.canonical_object_id AND d.field_key=s.field_key AND d.snapshot_id=s.snapshot_id
      AND d.outcome='ACCEPT_PROPOSED' AND d.expected_current_state_id IS NOT DISTINCT FROM s.previous_state_id AND d.decided_at=s.recorded_at))
    OR EXISTS(SELECT 1 FROM exec_states s WHERE s.previous_state_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM exec_states p
      WHERE p.state_id=s.previous_state_id AND p.canonical_object_id=s.canonical_object_id AND p.field_key=s.field_key))
    OR EXISTS(SELECT 1 FROM exec_facts f JOIN exec_snapshots s USING(snapshot_id) WHERE NOT EXISTS(SELECT 1 FROM assertions a JOIN evidence e ON e.evidence_id=f.evidence_id
      WHERE a.assertion_id=f.assertion_id AND a.trust_state='DECLARED' AND a.method_code='DIRECT_AGENT_EXECUTION_V1'
      AND a.source_connection_id=s.connection_id AND a.source_external_type=s.external_type AND a.source_external_id=s.external_id
      AND a.snapshot_id=s.source_snapshot_id AND e.handling='HASH_ONLY'))
    OR EXISTS(SELECT 1 FROM exec_facts GROUP BY snapshot_id HAVING min(ordinal)<>0 OR max(ordinal)<>count(*)-1)
    THEN v_unknown ELSE jsonb_build_object('type','HUB_TENANT_FIELDS_WIRE_V1',
      'proof',jsonb_build_object('payload',proof.payload,'digest',encode(sha256(convert_to(proof.payload,'UTF8')),'hex')),
      'pages',coalesce((SELECT jsonb_agg(jsonb_build_object('page',page,'members',members) ORDER BY page) FROM pages),'[]'::jsonb),
      'pages_complete',true,'complete',false,'snapshot_state','ATOMIC') END INTO v_result FROM proof;

 BEGIN
  PERFORM 1 FROM gov_repo.l14_session_basis_v1(p_verified_organisation_id,p_verified_actor_user_id,
   p_verified_session_iat,p_verified_session_exp,p_verified_credential_epoch);
 EXCEPTION WHEN SQLSTATE '55P03' THEN RETURN v_unknown;
 WHEN SQLSTATE 'GV001' OR SQLSTATE 'GV002' OR SQLSTATE 'GV003' OR SQLSTATE 'GV004' OR SQLSTATE 'GV005' THEN RETURN v_denied;
 END;
 RETURN v_result;
EXCEPTION WHEN SQLSTATE '55P03' THEN
 IF NOT v_authorized THEN RETURN v_denied; END IF;
 RETURN v_unknown;
WHEN SQLSTATE 'GV005' THEN RETURN v_denied;
END $support$;
ALTER FUNCTION gov_repo.hub_read_tenant_fields_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION gov_repo.hub_read_tenant_fields_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION gov_repo.hub_read_tenant_fields_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) TO service_role;
COMMENT ON FUNCTION gov_repo.hub_read_tenant_fields_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) IS
 'S3D DEC-TA-003-S3C-PROFILE-TEMPORAL applied: per-component immutable temporal proof or UNKNOWN/TEMPORAL_PROOF_UNAVAILABLE/complete=false. Pages complete only for database_snapshot. Metadata and exact lineage, never evidence content, new authority or cross-RPC composition. Partial/unsupported temporal provenance UNKNOWN.';
COMMIT;
