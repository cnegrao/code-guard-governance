-- TA-003-S3A: exact canonical identity inventory only. No assurance evaluation.
-- New migration; disposable local/CI PG17 ONLY. Never apply to hosted from this slice.
-- All mutable inventory dependencies are read by ONE plain SELECT below. Its
-- MATERIALIZED CTEs and all pages share that SELECT's MVCC snapshot, even in RC.
-- The unchanged M16 eligibility helper requires RC and holds org/user/role SHARE
-- locks until transaction end. Recheck after materialization catches time expiry.
-- Independent calls MUST NOT be combined. Pagination is inside one acquisition;
-- there is deliberately no offset/continuation RPC with a second snapshot.
BEGIN;

DO $preflight$
BEGIN
  IF current_user <> 'postgres'
     OR current_setting('server_version_num')::integer NOT BETWEEN 170000 AND 179999
     OR to_regprocedure('gov_repo.l14_session_basis_v1(uuid,uuid,bigint,bigint,timestamptz)') IS NULL
     OR to_regprocedure('gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'TA003_S3A_PREFLIGHT' USING ERRCODE='55000';
  END IF;
END;
$preflight$;

CREATE FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(
  p_verified_organisation_id uuid, p_verified_actor_user_id uuid,
  p_verified_session_iat bigint, p_verified_session_exp bigint,
  p_verified_credential_epoch timestamptz,
  p_effective_at timestamptz, p_recorded_cutoff timestamptz, p_page_size integer, p_acquisition_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET timezone = 'UTC'
SET lock_timeout = '5s'
AS $inventory$
DECLARE
  v_result jsonb;
  v_denied CONSTANT jsonb := '{"type":"HUB_ACCESS_DENIED_V1","mode":"TENANT_ASSURANCE","state":"ACCESS_DENIED"}'::jsonb;
BEGIN
  -- No inventory lookup before eligibility. Collapse all identity denials to
  -- the S2 target-free envelope (no org, target, reason, existence or count).
  BEGIN
    PERFORM 1 FROM gov_repo.l14_session_basis_v1(p_verified_organisation_id,
      p_verified_actor_user_id, p_verified_session_iat, p_verified_session_exp,
      p_verified_credential_epoch);
  EXCEPTION WHEN SQLSTATE 'GV001' OR SQLSTATE 'GV002' OR SQLSTATE 'GV003' OR SQLSTATE 'GV004' THEN
    RETURN v_denied;
  END;
  IF p_effective_at IS NULL OR p_recorded_cutoff IS NULL
     OR NOT isfinite(p_effective_at) OR NOT isfinite(p_recorded_cutoff)
     OR p_effective_at > clock_timestamp() OR p_recorded_cutoff > clock_timestamp()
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
  EXCEPTION WHEN SQLSTATE 'GV001' OR SQLSTATE 'GV002' OR SQLSTATE 'GV003' OR SQLSTATE 'GV004' THEN
    RETURN v_denied;
  END;
  RETURN v_result;
END;
$inventory$;

ALTER FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) TO service_role;
COMMENT ON FUNCTION gov_repo.hub_read_tenant_subject_inventory_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid) IS
  'TA-003-S3A / R-TENANT-SCOPE identity inventory component, R-IDENTITY, R-RELATIONSHIP, R-RECONCILIATION creation pins, R-SESSION, R-ATOMIC inventory-only. Single-statement snapshot; internally paged complete acquisition; no multi-call continuation, assurance result or new authority.';
COMMIT;
