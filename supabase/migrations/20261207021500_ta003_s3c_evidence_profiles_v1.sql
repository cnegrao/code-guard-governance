-- TA-003-S3C. Authorized local/CI PG17 only. No hosted operation.
-- Historical migrations and all M16/M17 functions/authority remain unchanged.
BEGIN;
-- DEC-TA-003-S3C-PROFILE-TEMPORAL applied before unquarantining this draft.
DO $preflight$ BEGIN
 IF current_user <> 'postgres' OR current_setting('server_version_num')::integer NOT BETWEEN 170000 AND 179999
 OR to_regprocedure('gov_repo.hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text)') IS NULL
 OR to_regprocedure('gov_repo.hub_read_tenant_support_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)') IS NOT NULL
 THEN RAISE EXCEPTION 'TA003_S3C_PREFLIGHT' USING ERRCODE='55000'; END IF;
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
  v_authorized boolean := false;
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
    IF SQLSTATE = '55P03' AND v_authorized THEN
      RETURN '{"type":"HUB_COMPONENT_UNKNOWN_V1","snapshot":{"state":"UNKNOWN","reason_codes":["ACQUISITION_LOCK_TIMEOUT"]}}'::jsonb;
    END IF;
    RETURN v_denied;
  END;
  v_authorized := true;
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
      'resolver_version','TA003_S3A_V2','page_size',p_page_size,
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
    IF SQLSTATE = '55P03' AND v_authorized THEN
      RETURN '{"type":"HUB_COMPONENT_UNKNOWN_V1","snapshot":{"state":"UNKNOWN","reason_codes":["ACQUISITION_LOCK_TIMEOUT"]}}'::jsonb;
    END IF;
    RETURN v_denied;
  END;
  RETURN v_result;
EXCEPTION WHEN SQLSTATE '55P03' THEN
  IF NOT v_authorized THEN RETURN v_denied; END IF;
  RETURN '{"type":"HUB_COMPONENT_UNKNOWN_V1","snapshot":{"state":"UNKNOWN","reason_codes":["ACQUISITION_LOCK_TIMEOUT"]}}'::jsonb;
WHEN SQLSTATE 'GV005' THEN RETURN v_denied;
END;
$inventory$;

ALTER FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) TO service_role;
COMMENT ON FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) IS
  'TA-003-S3A corrected by S3B: inventory_complete refers only to database_snapshot; cutoff safety margin 100 ms; S3C resolver V2; initial denial, authorized lock timeout UNKNOWN. Single-statement snapshot and principal revalidation before/after.';

CREATE OR REPLACE FUNCTION gov_repo.hub_read_tenant_identity_lookup_v1(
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
  v_authorized boolean := false;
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
    IF SQLSTATE = '55P03' AND v_authorized THEN
      RETURN '{"type":"HUB_COMPONENT_UNKNOWN_V1","snapshot":{"state":"UNKNOWN","reason_codes":["ACQUISITION_LOCK_TIMEOUT"]}}'::jsonb;
    END IF;
    RETURN v_denied;
  END;
  v_authorized := true;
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
        AND m.mapping_count=1,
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
      'resolver_version','TA003_S3B_V2','page_size',p_page_size,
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
    IF SQLSTATE = '55P03' AND v_authorized THEN
      RETURN '{"type":"HUB_COMPONENT_UNKNOWN_V1","snapshot":{"state":"UNKNOWN","reason_codes":["ACQUISITION_LOCK_TIMEOUT"]}}'::jsonb;
    END IF;
    RETURN v_denied;
  END;
  RETURN v_result;
EXCEPTION WHEN SQLSTATE '55P03' THEN
  IF NOT v_authorized THEN RETURN v_denied; END IF;
  RETURN '{"type":"HUB_COMPONENT_UNKNOWN_V1","snapshot":{"state":"UNKNOWN","reason_codes":["ACQUISITION_LOCK_TIMEOUT"]}}'::jsonb;
WHEN SQLSTATE 'GV005' THEN RETURN v_denied;
END;
$inventory$;

ALTER FUNCTION gov_repo.hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION gov_repo.hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION gov_repo.hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text) TO service_role;
COMMENT ON FUNCTION gov_repo.hub_read_tenant_identity_lookup_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid,text,text) IS
  'TA-003-S3B / R-IDENTITY normalized source mappings and R-LOOKUP exact canonical org/kind/id; R-RECONCILIATION materialization pins; R-SESSION, R-ATOMIC component-only. Single-statement snapshot, internal pages, no legacy fallback or new authority.';



CREATE FUNCTION gov_repo.hub_read_tenant_support_v1(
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
 v_unknown CONSTANT jsonb := '{"type":"HUB_TENANT_SUPPORT_UNKNOWN_V1","snapshot":{"state":"UNKNOWN","reason_codes":["SUPPORT_ACQUISITION_UNPROVEN"]}}'::jsonb;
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
  ), assertions AS MATERIALIZED (
    SELECT a.* FROM gov_repo.source_assertions a JOIN assertion_ids i USING(assertion_id) WHERE a.organisation_id=p_verified_organisation_id
  ), evidence_ids(evidence_id) AS MATERIALIZED (
    SELECT j.evidence_id FROM gov_repo.reconciliation_decision_evidence j JOIN decisions d USING(decision_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION SELECT j.evidence_id FROM gov_repo.source_assertion_evidence j JOIN assertions a USING(assertion_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION SELECT j.evidence_id FROM gov_repo.agent_version_technical_profile_field_evidence j JOIN profiles p USING(canonical_object_id) WHERE j.organisation_id=p_verified_organisation_id
    UNION SELECT j.evidence_id FROM gov_repo.agent_version_technical_profile_proposal_field_evidence j JOIN proposals p USING(proposal_id) WHERE j.organisation_id=p_verified_organisation_id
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
  ), support_sets AS MATERIALIZED (
    -- An immutable declared set is a temporal membership proof; a mutable junction alone is not.
    SELECT 'DECISION'::text AS owner_type,d.decision_id AS owner_id,
      (d.envelope->'assertionIds' IS NOT DISTINCT FROM (SELECT coalesce(jsonb_agg(j.assertion_id ORDER BY j.assertion_id COLLATE "C"),'[]') FROM gov_repo.reconciliation_decision_assertions j WHERE j.organisation_id=p_verified_organisation_id AND j.decision_id=d.decision_id)
      AND d.envelope->'evidenceIds' IS NOT DISTINCT FROM (SELECT coalesce(jsonb_agg(j.evidence_id ORDER BY j.evidence_id COLLATE "C"),'[]') FROM gov_repo.reconciliation_decision_evidence j WHERE j.organisation_id=p_verified_organisation_id AND j.decision_id=d.decision_id)
      AND d.family<>'CANDIDATE_MERGE') AS proven FROM decisions d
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
      array_remove(ARRAY[CASE WHEN x.subject_candidate_id IS NOT NULL THEN 'CANDIDATE:'||x.subject_candidate_id END,CASE WHEN x.relationship_candidate_id IS NOT NULL THEN 'CANDIDATE:'||x.relationship_candidate_id END,CASE WHEN x.canonical_object_id IS NOT NULL THEN 'OBJECT:'||x.canonical_object_id END],NULL) AS dependencies,
      jsonb_build_object('family',x.family,'outcome',x.outcome,'candidate_kind',x.candidate_kind,'authority_kind',x.authority_kind,'authority_reference',x.authority_reference,'reason_code',x.reason_code,'subject_candidate_id',x.subject_candidate_id,'subject_candidate_merge_id',x.subject_candidate_merge_id,'canonical_object_id',x.canonical_object_id,'canonical_object_kind',x.canonical_object_kind,'relationship_candidate_id',x.relationship_candidate_id,'relationship_type_code',x.relationship_type_code,'candidate_merge_id',x.candidate_merge_id,'envelope_hash',x.envelope_hash) AS metadata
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

  ), classified AS MATERIALIZED (
    SELECT n.*,
      CASE WHEN record_type IN ('PROFILE','PROPOSAL','APPLICATION') OR (record_type='JUNCTION' AND metadata->>'kind' IN ('PROFILE_ASSERTION','PROFILE_EVIDENCE','PROPOSAL_ASSERTION','PROPOSAL_EVIDENCE')) THEN 'PROFILE'
        WHEN record_type='RUN' THEN 'RUNS'
        WHEN record_type IN ('ASSERTION','EVIDENCE') OR (record_type='JUNCTION' AND metadata->>'kind'='ASSERTION_EVIDENCE') THEN 'EVIDENCE'
        WHEN record_type IN ('OBJECT','RELATIONSHIP','MAPPING','CANDIDATE') THEN 'IDENTITY' ELSE 'RECONCILIATION' END AS component,
      CASE WHEN record_type IN ('PROFILE','RUN','REVIEW')
        OR (record_type='JUNCTION' AND metadata->>'kind' IN ('PROFILE_ASSERTION','PROFILE_EVIDENCE','PROPOSAL_ASSERTION','PROPOSAL_EVIDENCE','MERGE_CANDIDATE'))
        THEN false
        WHEN record_type='JUNCTION' AND metadata->>'kind' IN ('DECISION_ASSERTION','DECISION_EVIDENCE') THEN EXISTS(SELECT 1 FROM support_sets q WHERE q.owner_type='DECISION' AND q.owner_id=n.metadata->>'owner_id' AND q.proven)
        WHEN record_type='JUNCTION' AND metadata->>'kind'='ASSERTION_EVIDENCE' THEN EXISTS(SELECT 1 FROM support_sets q WHERE q.owner_type='ASSERTION' AND q.owner_id=n.metadata->>'owner_id' AND q.proven)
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
        ELSE 'IMMUTABLE_ROW_TIMES' END AS temporal_proof_basis
    FROM classified
  ), component_status AS MATERIALIZED (
    -- Empty profile/run components cannot attest historical absence either.
    SELECT c.component,
      c.component NOT IN ('PROFILE','RUNS')
        AND NOT EXISTS(SELECT 1 FROM nodes n WHERE n.component=c.component AND n.temporal_state='UNKNOWN')
        AND NOT(c.component='EVIDENCE' AND EXISTS(SELECT 1 FROM nodes n WHERE n.record_type='ASSERTION'))
        AND NOT EXISTS(SELECT 1 FROM support_sets q WHERE NOT q.proven AND c.component=CASE q.owner_type WHEN 'DECISION' THEN 'RECONCILIATION' ELSE 'EVIDENCE' END) AS complete
    FROM unnest(ARRAY['IDENTITY','EVIDENCE','RUNS','RECONCILIATION','PROFILE']) c(component)
  ), members AS MATERIALIZED (
    SELECT key, jsonb_build_object('key',key,'record_type',record_type,'record_id',record_id,'record_version',record_version,
      'organisation_id',organisation_id,'effective_from',to_char(effective_from,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'recorded_at',to_char(recorded_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'state_digest',state_digest,
      'dependencies',to_jsonb(dependencies),'metadata',metadata,'component',component,
      'temporal',jsonb_build_object('state',temporal_state,'proof_basis',temporal_proof_basis,
        'reason_codes',CASE WHEN temporal_state='UNKNOWN' THEN '["TEMPORAL_PROOF_UNAVAILABLE"]'::jsonb ELSE '[]'::jsonb END))::text AS payload,
      row_number() OVER(ORDER BY key COLLATE "C") AS ordinal
    FROM nodes
  ), hashed AS MATERIALIZED (
    SELECT *,encode(sha256(convert_to(payload,'UTF8')),'hex') AS digest FROM members
  ), pages AS (
    SELECT (ordinal-1)/p_page_size AS page,jsonb_agg(jsonb_build_object('payload',payload,'digest',digest) ORDER BY ordinal) AS members
    FROM hashed GROUP BY (ordinal-1)/p_page_size
  ), proof AS MATERIALIZED (
    SELECT jsonb_build_object('organisation_id',p_verified_organisation_id,'acquisition_id',p_acquisition_id,
      'effective_at',to_char(p_effective_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'recorded_cutoff',to_char(p_recorded_cutoff,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'database_snapshot',pg_current_snapshot()::text,
      'resolver_version','TA003_S3C_V1','page_size',p_page_size,
      'components',(SELECT jsonb_agg(jsonb_build_object('component',component,'complete',complete,
        'temporal_state',CASE WHEN complete THEN 'PROVEN' ELSE 'UNKNOWN' END,
        'reason_codes',CASE WHEN complete THEN '[]'::jsonb ELSE '["TEMPORAL_PROOF_UNAVAILABLE"]'::jsonb END) ORDER BY component COLLATE "C") FROM component_status),
      'resolver_digest',encode(sha256(convert_to(pg_get_functiondef('gov_repo.hub_read_tenant_support_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)'::regprocedure),'UTF8')),'hex'),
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
    THEN v_unknown ELSE jsonb_build_object('type','HUB_TENANT_SUPPORT_WIRE_V1',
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
ALTER FUNCTION gov_repo.hub_read_tenant_support_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION gov_repo.hub_read_tenant_support_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION gov_repo.hub_read_tenant_support_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) TO service_role;
COMMENT ON FUNCTION gov_repo.hub_read_tenant_support_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) IS
 'S3C DEC-TA-003-S3C-PROFILE-TEMPORAL applied: per-component immutable temporal proof or UNKNOWN/TEMPORAL_PROOF_UNAVAILABLE/complete=false. Pages complete only for database_snapshot. Metadata and exact lineage, never evidence content, new authority or cross-RPC composition. Partial/unsupported temporal provenance UNKNOWN.';
COMMIT;
