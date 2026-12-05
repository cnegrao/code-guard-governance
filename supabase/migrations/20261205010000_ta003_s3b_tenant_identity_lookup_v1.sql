-- TA-003-S3B: local/CI PG17 only. No hosted authorization.
-- Correct S3A additively, then add R-IDENTITY/R-LOOKUP. No M16/M17 routine changes.
-- Completeness always refers to database_snapshot, not eventual cutoff commits.
-- Mapping recorded time is attested by the exact immutable materialization event
-- and operation. Missing provenance invalidates the entire acquisition.
BEGIN;
DO $preflight$ BEGIN
 IF current_user<>'postgres' OR current_setting('server_version_num')::integer NOT BETWEEN 170000 AND 179999
 OR to_regprocedure('gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)') IS NULL
 OR to_regprocedure('gov_repo.hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text)') IS NOT NULL
 THEN RAISE EXCEPTION 'TA003_S3B_PREFLIGHT' USING ERRCODE='55000'; END IF;
END $preflight$;
CREATE OR REPLACE FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(
  p_verified_organisation_id uuid, p_verified_actor_user_id uuid,
  p_verified_session_iat bigint, p_verified_session_exp bigint,
  p_verified_credential_epoch timestamptz,
  p_effective_at timestamptz, p_recorded_cutoff timestamptz, p_page_size integer, p_acquisition_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET timezone = 'UTC'
SET datestyle = 'ISO, YMD'
SET lock_timeout = '5s'
AS $inventory$
DECLARE
  v_result jsonb;
  -- Versioned server configuration; never taken from a caller-controlled GUC.
  v_cutoff_safety_margin CONSTANT interval := interval '100 milliseconds';
  v_denied CONSTANT jsonb := '{"type":"HUB_ACCESS_DENIED_V1","mode":"TENANT_ASSURANCE","state":"ACCESS_DENIED"}'::jsonb;
BEGIN
  -- No inventory lookup before eligibility. Collapse all identity denials to
  -- the S2 target-free envelope (no org, target, reason, existence or count).
  BEGIN
    PERFORM 1 FROM gov_repo.l14_session_basis_v1(p_verified_organisation_id,
      p_verified_actor_user_id, p_verified_session_iat, p_verified_session_exp,
      p_verified_credential_epoch);
  EXCEPTION WHEN SQLSTATE 'GV001' OR SQLSTATE 'GV002' OR SQLSTATE 'GV003' OR SQLSTATE 'GV004' OR SQLSTATE 'GV005' OR SQLSTATE '55P03' THEN
    RETURN v_denied;
  END;
  IF p_effective_at IS NULL OR p_recorded_cutoff IS NULL
     OR NOT isfinite(p_effective_at) OR NOT isfinite(p_recorded_cutoff)
     OR p_effective_at > clock_timestamp() OR p_recorded_cutoff > clock_timestamp() - v_cutoff_safety_margin
     OR p_page_size IS NULL OR p_page_size NOT BETWEEN 1 AND 1000 OR p_acquisition_id IS NULL THEN
    RETURN '{"type":"HUB_TENANT_INVENTORY_UNKNOWN_V1","snapshot":{"state":"UNKNOWN","reason_codes":["INVALID_COORDINATES_OR_PAGE_SIZE"]}}'::jsonb;
  END IF;

  -- This is the ONLY inventory SELECT. No volatile resolver/table-reading
  -- function is used inside it. pg_current_snapshot is evidence of this SELECT,
  -- not an exported token permitting later reads. Hashes bind exact wire bytes.
  WITH objects AS MATERIALIZED (
    SELECT o.*, d.decided_at, d.recorded_at AS decision_recorded_at,
      d.contract_version, d.envelope_hash,
      d.family='OBJECT' AND d.outcome='CREATE_NEW'
        AND d.canonical_object_id=o.canonical_object_id AND d.canonical_object_kind=o.kind AS coherent
    FROM gov_repo.canonical_objects o
    LEFT JOIN gov_repo.reconciliation_decisions d
      ON d.organisation_id=o.organisation_id AND d.decision_id=o.created_by_decision_id
    WHERE o.organisation_id=p_verified_organisation_id
  ), relationships AS MATERIALIZED (
    SELECT r.*, d.contract_version, d.envelope_hash,
      d.family='RELATIONSHIP' AND d.outcome='CREATE_NEW' AND d.relationship_type_code=r.relationship_type
        AND s.kind=r.source_kind AND t.kind=r.target_kind
        AND s.coherent AND t.coherent
        AND s.created_at <= p_recorded_cutoff AND t.created_at <= p_recorded_cutoff
        AND s.decision_recorded_at <= p_recorded_cutoff AND t.decision_recorded_at <= p_recorded_cutoff
        AND s.decided_at <= p_effective_at AND t.decided_at <= p_effective_at AS coherent,
      d.recorded_at AS decision_recorded_at
    FROM gov_repo.canonical_relationships r
    LEFT JOIN gov_repo.reconciliation_decisions d
      ON d.organisation_id=r.organisation_id AND d.decision_id=r.created_by_decision_id
    LEFT JOIN objects s ON s.canonical_object_id=r.source_canonical_object_id
    LEFT JOIN objects t ON t.canonical_object_id=r.target_canonical_object_id
    WHERE r.organisation_id=p_verified_organisation_id
  ), selected AS MATERIALIZED (
    SELECT 'C:'||o.canonical_object_id AS key,
      o.revision=0 AND o.coherent IS TRUE AND o.contract_version IS NOT NULL AS coherent,
      jsonb_build_object('tag','CANONICAL_OBJECT','identity',jsonb_build_object(
        'organisation_id',o.organisation_id,'kind',o.kind,'canonical_object_id',o.canonical_object_id),
        'state_ref',jsonb_build_object('id',o.canonical_object_id,'version',o.revision::text,
          'digest',encode(sha256(convert_to(to_jsonb(o)::text,'UTF8')),'hex')),
        'creating_decision_ref',jsonb_build_object('id',o.created_by_decision_id,
          'version',o.contract_version,'digest',o.envelope_hash)) AS subject,
      to_char(o.decided_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS effective_from,
      to_char(greatest(o.created_at,o.decision_recorded_at),'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded_at
    FROM objects o
    WHERE o.created_at <= p_recorded_cutoff
      AND (o.decision_recorded_at <= p_recorded_cutoff OR o.decision_recorded_at IS NULL)
      AND (o.decided_at <= p_effective_at OR o.decided_at IS NULL)
    UNION ALL
    SELECT 'R:'||r.relationship_id,
      r.revision=0 AND r.coherent IS TRUE AND r.contract_version IS NOT NULL,
      jsonb_build_object('tag','RELATIONSHIP_STATE','organisation_id',r.organisation_id,
        'relationship_id',r.relationship_id,'relationship_state_id',r.relationship_state_id,
        'relationship_type',r.relationship_type,
        'source',jsonb_build_object('organisation_id',r.organisation_id,'kind',r.source_kind,'canonical_object_id',r.source_canonical_object_id),
        'target',jsonb_build_object('organisation_id',r.organisation_id,'kind',r.target_kind,'canonical_object_id',r.target_canonical_object_id),
        'state_ref',jsonb_build_object('id',r.relationship_state_id,'version',r.revision::text,
          'digest',encode(sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex')),
        'creating_decision_ref',jsonb_build_object('id',r.created_by_decision_id,
          'version',r.contract_version,'digest',r.envelope_hash)),
      to_char(r.valid_from,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      to_char(greatest(r.created_at,r.recorded_at,r.decision_recorded_at),'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
    FROM relationships r
    WHERE r.created_at <= p_recorded_cutoff AND r.recorded_at <= p_recorded_cutoff
      AND (r.decision_recorded_at <= p_recorded_cutoff OR r.decision_recorded_at IS NULL)
      AND r.valid_from <= p_effective_at AND (r.valid_to IS NULL OR p_effective_at < r.valid_to)
  ), members AS MATERIALIZED (
    SELECT key, coherent, jsonb_build_object('key',key,'subject',subject,
      'effective_from',effective_from,'recorded_at',recorded_at)::text AS payload,
      row_number() OVER (ORDER BY key COLLATE "C") AS ordinal
    FROM selected
  ), hashed AS MATERIALIZED (
    SELECT *, encode(sha256(convert_to(payload,'UTF8')),'hex') AS digest FROM members
  ), pages AS (
    SELECT (ordinal-1)/p_page_size AS page,
      jsonb_agg(jsonb_build_object('payload',payload,'digest',digest) ORDER BY ordinal) AS members
    FROM hashed GROUP BY (ordinal-1)/p_page_size
  ), proof AS MATERIALIZED (
    SELECT jsonb_build_object('organisation_id',p_verified_organisation_id,'acquisition_id',p_acquisition_id,
      'effective_at',to_char(p_effective_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'recorded_cutoff',to_char(p_recorded_cutoff,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'database_snapshot',pg_current_snapshot()::text,
      'resolver_version','TA003_S3A_V1','page_size',p_page_size,
      'resolver_digest',encode(sha256(convert_to(pg_get_functiondef(
        'gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)'::regprocedure),'UTF8')),'hex'),
      'membership_digest',encode(sha256(convert_to(coalesce((SELECT string_agg(digest,'' ORDER BY ordinal) FROM hashed),''),'UTF8')),'hex'),
      'session_binding',encode(sha256(convert_to(gov_repo.frame_identity(ARRAY[
        p_verified_organisation_id::text,p_verified_actor_user_id::text,p_verified_session_iat::text,
        p_verified_session_exp::text,p_verified_credential_epoch::text]),'UTF8')),'hex'))::text AS payload
  )
  SELECT CASE WHEN EXISTS (SELECT 1 FROM hashed WHERE coherent IS NOT TRUE) THEN
    '{"type":"HUB_TENANT_INVENTORY_UNKNOWN_V1","snapshot":{"state":"UNKNOWN","reason_codes":["UNRESOLVED_IDENTITY_VERSION"]}}'::jsonb
  ELSE jsonb_build_object('type','HUB_TENANT_INVENTORY_WIRE_V1',
    'proof',jsonb_build_object('payload',proof.payload,'digest',encode(sha256(convert_to(proof.payload,'UTF8')),'hex')),
    'pages',coalesce((SELECT jsonb_agg(jsonb_build_object('page',page,'members',members) ORDER BY page) FROM pages),'[]'::jsonb),
    'complete',true,'snapshot_state','ATOMIC') END
  INTO v_result FROM proof;

  BEGIN
    PERFORM 1 FROM gov_repo.l14_session_basis_v1(p_verified_organisation_id,
      p_verified_actor_user_id, p_verified_session_iat, p_verified_session_exp,
      p_verified_credential_epoch);
  EXCEPTION WHEN SQLSTATE 'GV001' OR SQLSTATE 'GV002' OR SQLSTATE 'GV003' OR SQLSTATE 'GV004' OR SQLSTATE 'GV005' OR SQLSTATE '55P03' THEN
    RETURN v_denied;
  END;
  RETURN v_result;
EXCEPTION WHEN SQLSTATE '55P03' OR SQLSTATE 'GV005' THEN
  RETURN v_denied;
END;
$inventory$;

ALTER FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) TO service_role;
COMMENT ON FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) IS
  'TA-003-S3A corrected by S3B: inventory_complete refers only to database_snapshot; cutoff safety margin 100 ms; GV005/55P03 collapse to target-free denial. Single-statement snapshot and principal revalidation before/after.';

CREATE FUNCTION gov_repo.hub_read_tenant_identity_lookup_v1(
  p_verified_organisation_id uuid, p_verified_actor_user_id uuid,
  p_verified_session_iat bigint, p_verified_session_exp bigint,
  p_verified_credential_epoch timestamptz,
  p_effective_at timestamptz, p_recorded_cutoff timestamptz, p_page_size integer, p_acquisition_id uuid,
  p_lookup_kind text, p_lookup_canonical_object_id text
)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET timezone = 'UTC'
SET datestyle = 'ISO, YMD'
SET lock_timeout = '5s'
AS $inventory$
DECLARE
  v_result jsonb;
  -- Versioned server configuration; never taken from a caller-controlled GUC.
  v_cutoff_safety_margin CONSTANT interval := interval '100 milliseconds';
  v_denied CONSTANT jsonb := '{"type":"HUB_ACCESS_DENIED_V1","mode":"TENANT_ASSURANCE","state":"ACCESS_DENIED"}'::jsonb;
BEGIN
  -- No inventory lookup before eligibility. Collapse all identity denials to
  -- the S2 target-free envelope (no org, target, reason, existence or count).
  BEGIN
    PERFORM 1 FROM gov_repo.l14_session_basis_v1(p_verified_organisation_id,
      p_verified_actor_user_id, p_verified_session_iat, p_verified_session_exp,
      p_verified_credential_epoch);
  EXCEPTION WHEN SQLSTATE 'GV001' OR SQLSTATE 'GV002' OR SQLSTATE 'GV003' OR SQLSTATE 'GV004' OR SQLSTATE 'GV005' OR SQLSTATE '55P03' THEN
    RETURN v_denied;
  END;
  IF p_effective_at IS NULL OR p_recorded_cutoff IS NULL
     OR NOT isfinite(p_effective_at) OR NOT isfinite(p_recorded_cutoff)
     OR p_effective_at > clock_timestamp() OR p_recorded_cutoff > clock_timestamp() - v_cutoff_safety_margin
     OR (p_lookup_kind IS NULL) <> (p_lookup_canonical_object_id IS NULL)
     OR (p_lookup_kind IS NOT NULL AND p_lookup_kind NOT IN ('AGENT','AGENT_VERSION','MODEL','TOOL','MCP_SERVER','API','PROMPT','KNOWLEDGE_BASE','DATA_ASSET','DATA_ELEMENT','SKILL'))
     OR p_page_size IS NULL OR p_page_size NOT BETWEEN 1 AND 1000 OR p_acquisition_id IS NULL THEN
    RETURN '{"type":"HUB_TENANT_IDENTITY_UNKNOWN_V1","snapshot":{"state":"UNKNOWN","reason_codes":["INVALID_COORDINATES_OR_PAGE_SIZE"]}}'::jsonb;
  END IF;

  -- This is the ONLY inventory SELECT. No volatile resolver/table-reading
  -- function is used inside it. pg_current_snapshot is evidence of this SELECT,
  -- not an exported token permitting later reads. Hashes bind exact wire bytes.
  WITH objects AS MATERIALIZED (
    SELECT o.*, d.decided_at, d.recorded_at AS decision_recorded_at,
      d.contract_version, d.envelope_hash,
      d.family='OBJECT' AND d.outcome='CREATE_NEW'
        AND d.canonical_object_id=o.canonical_object_id AND d.canonical_object_kind=o.kind AS coherent
    FROM gov_repo.canonical_objects o
    LEFT JOIN gov_repo.reconciliation_decisions d
      ON d.organisation_id=o.organisation_id AND d.decision_id=o.created_by_decision_id
    WHERE o.organisation_id=p_verified_organisation_id
  ), mappings AS MATERIALIZED (
    SELECT m.*, o.revision, o.created_at AS object_recorded_at, o.decided_at AS object_effective_at,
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
      AND (p_lookup_kind IS NULL OR (m.canonical_object_kind COLLATE "C"=p_lookup_kind COLLATE "C"
        AND m.canonical_object_id COLLATE "C"=p_lookup_canonical_object_id COLLATE "C"))
  ), selected AS MATERIALIZED (
    SELECT 'C:'||o.canonical_object_id AS key,
      o.revision=0 AND o.coherent IS TRUE AND o.contract_version IS NOT NULL AS coherent,
      jsonb_build_object('tag','CANONICAL_OBJECT','identity',jsonb_build_object(
        'organisation_id',o.organisation_id,'kind',o.kind,'canonical_object_id',o.canonical_object_id),
        'state_ref',jsonb_build_object('id',o.canonical_object_id,'version',o.revision::text,
          'digest',encode(sha256(convert_to(to_jsonb(o)::text,'UTF8')),'hex')),
        'creating_decision_ref',jsonb_build_object('id',o.created_by_decision_id,
          'version',o.contract_version,'digest',o.envelope_hash)) AS subject,
      to_char(o.decided_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS effective_from,
      to_char(greatest(o.created_at,o.decision_recorded_at),'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded_at, NULL::jsonb AS mapping
    FROM objects o
    WHERE (p_lookup_kind IS NULL OR (o.kind COLLATE "C"=p_lookup_kind COLLATE "C"
        AND o.canonical_object_id COLLATE "C"=p_lookup_canonical_object_id COLLATE "C")) AND o.created_at <= p_recorded_cutoff
      AND (o.decision_recorded_at <= p_recorded_cutoff OR o.decision_recorded_at IS NULL)
      AND (o.decided_at <= p_effective_at OR o.decided_at IS NULL)
    UNION ALL
    SELECT 'M:'||m.mapping_id,
      m.coherent IS TRUE AND m.operation_recorded_at IS NOT NULL AND m.event_recorded_at IS NOT NULL AND m.contract_version IS NOT NULL
        AND count(*) OVER (PARTITION BY m.mapping_id)=1,
      jsonb_build_object('tag','CANONICAL_OBJECT','identity',jsonb_build_object(
        'organisation_id',m.organisation_id,'kind',m.canonical_object_kind,'canonical_object_id',m.canonical_object_id),
        'state_ref',jsonb_build_object('id',m.canonical_object_id,'version','0',
          'digest',m.object_state_digest),
        'creating_decision_ref',jsonb_build_object('id',m.object_creating_decision_id,'version',m.object_contract_version,'digest',m.object_envelope_hash)),
      to_char(greatest(m.valid_from,m.decided_at,m.object_effective_at),'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      to_char(greatest(m.operation_recorded_at,m.event_recorded_at,m.decision_recorded_at,
        m.object_recorded_at,m.object_decision_recorded_at),'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      jsonb_build_object('mapping_id',m.mapping_id,'source_connection_id',m.source_connection_id,
        'mapping_ref',jsonb_build_object('id',m.mapping_id,'version','0','digest',encode(sha256(convert_to(to_jsonb(m)::text,'UTF8')),'hex')),
        'mapping_decision_ref',jsonb_build_object('id',m.created_by_decision_id,'version',m.contract_version,'digest',m.envelope_hash),
        'source_external_type',m.source_external_type,'source_external_id',m.source_external_id,
        'normalized_object_identity',m.normalized_object_identity,'candidate_id',m.candidate_id,
        'parent_canonical_object_id',m.parent_canonical_object_id,
        'materialization_operation_id',m.materialization_operation_id,'outbox_event_id',m.outbox_event_id,
        'recorded_at_basis','MATERIALIZATION_OPERATION_AND_EXACT_OUTBOX_EVENT')
    FROM mappings m
    WHERE m.valid_from<=p_effective_at AND (m.decided_at<=p_effective_at OR m.decided_at IS NULL)
      AND m.object_effective_at<=p_effective_at AND m.object_recorded_at<=p_recorded_cutoff
      AND m.object_decision_recorded_at<=p_recorded_cutoff
      AND (m.decision_recorded_at<=p_recorded_cutoff OR m.decision_recorded_at IS NULL)
      AND (m.operation_recorded_at<=p_recorded_cutoff OR m.operation_recorded_at IS NULL)
      AND (m.event_recorded_at<=p_recorded_cutoff OR m.event_recorded_at IS NULL)
  ), members AS MATERIALIZED (
    SELECT key, coherent, jsonb_build_object('key',key,'subject',subject,
      'effective_from',effective_from,'recorded_at',recorded_at,'mapping',mapping)::text AS payload,
      row_number() OVER (ORDER BY key COLLATE "C") AS ordinal
    FROM selected
  ), hashed AS MATERIALIZED (
    SELECT *, encode(sha256(convert_to(payload,'UTF8')),'hex') AS digest FROM members
  ), pages AS (
    SELECT (ordinal-1)/p_page_size AS page,
      jsonb_agg(jsonb_build_object('payload',payload,'digest',digest) ORDER BY ordinal) AS members
    FROM hashed GROUP BY (ordinal-1)/p_page_size
  ), proof AS MATERIALIZED (
    SELECT jsonb_build_object('organisation_id',p_verified_organisation_id,'acquisition_id',p_acquisition_id,
      'effective_at',to_char(p_effective_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'recorded_cutoff',to_char(p_recorded_cutoff,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'database_snapshot',pg_current_snapshot()::text,
      'lookup_kind',p_lookup_kind,'lookup_canonical_object_id',p_lookup_canonical_object_id,
      'resolver_version','TA003_S3B_V1','page_size',p_page_size,
      'resolver_digest',encode(sha256(convert_to(pg_get_functiondef(
        'gov_repo.hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text)'::regprocedure),'UTF8')),'hex'),
      'membership_digest',encode(sha256(convert_to(coalesce((SELECT string_agg(digest,'' ORDER BY ordinal) FROM hashed),''),'UTF8')),'hex'),
      'session_binding',encode(sha256(convert_to(gov_repo.frame_identity(ARRAY[
        p_verified_organisation_id::text,p_verified_actor_user_id::text,p_verified_session_iat::text,
        p_verified_session_exp::text,p_verified_credential_epoch::text]),'UTF8')),'hex'))::text AS payload
  )
  SELECT CASE WHEN EXISTS (SELECT 1 FROM hashed WHERE coherent IS NOT TRUE) THEN
    '{"type":"HUB_TENANT_IDENTITY_UNKNOWN_V1","snapshot":{"state":"UNKNOWN","reason_codes":["UNRESOLVED_IDENTITY_VERSION"]}}'::jsonb
  ELSE jsonb_build_object('type','HUB_TENANT_IDENTITY_WIRE_V1',
    'proof',jsonb_build_object('payload',proof.payload,'digest',encode(sha256(convert_to(proof.payload,'UTF8')),'hex')),
    'pages',coalesce((SELECT jsonb_agg(jsonb_build_object('page',page,'members',members) ORDER BY page) FROM pages),'[]'::jsonb),
    'complete',true,'snapshot_state','ATOMIC') END
  INTO v_result FROM proof;

  BEGIN
    PERFORM 1 FROM gov_repo.l14_session_basis_v1(p_verified_organisation_id,
      p_verified_actor_user_id, p_verified_session_iat, p_verified_session_exp,
      p_verified_credential_epoch);
  EXCEPTION WHEN SQLSTATE 'GV001' OR SQLSTATE 'GV002' OR SQLSTATE 'GV003' OR SQLSTATE 'GV004' OR SQLSTATE 'GV005' OR SQLSTATE '55P03' THEN
    RETURN v_denied;
  END;
  RETURN v_result;
EXCEPTION WHEN SQLSTATE '55P03' OR SQLSTATE 'GV005' THEN
  RETURN v_denied;
END;
$inventory$;

ALTER FUNCTION gov_repo.hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION gov_repo.hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION gov_repo.hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text) TO service_role;
COMMENT ON FUNCTION gov_repo.hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text) IS
  'TA-003-S3B / R-IDENTITY normalized source mappings and R-LOOKUP exact canonical org/kind/id; R-RECONCILIATION materialization pins; R-SESSION, R-ATOMIC component-only. Single-statement snapshot, internal pages, no legacy fallback or new authority.';

COMMIT;
