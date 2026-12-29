-- DEC-TA-003-RM1B-DEPENDENCY-PROJECTION. Exact successor of merged RM-1a.
-- Dependency closure only; no reader replacement, source DDL, admission or hosted change.
BEGIN;
DO $preflight$ BEGIN
 IF current_user<>'postgres' OR current_setting('server_version_num')::integer NOT BETWEEN 170000 AND 179999 OR to_regclass('gov_repo.hub_rm_node') IS NULL OR to_regclass('gov_repo.hub_rm_dependency') IS NOT NULL THEN RAISE EXCEPTION 'TA003_RM1B_DEP_PREFLIGHT' USING ERRCODE='55000'; END IF;
END $preflight$;
LOCK TABLE gov_repo.acquisition_runs,gov_repo.discovery_candidates,gov_repo.discovery_evidence,gov_repo.source_assertions,gov_repo.source_assertion_evidence,gov_repo.canonical_objects,gov_repo.canonical_relationships,gov_repo.canonical_normalized_object_mappings,gov_repo.materialization_operations,gov_repo.outbox_events,gov_repo.reconciliation_decisions,gov_repo.reconciliation_decision_assertions,gov_repo.reconciliation_decision_evidence,gov_repo.reconciliation_decision_merge_members,gov_repo.reconciliation_invocations,gov_repo.authorization_decisions,gov_repo.review_subjects,gov_repo.agent_version_technical_profiles,gov_repo.agent_version_technical_profile_proposals,gov_repo.agent_version_technical_profile_proposal_field_assertions,gov_repo.agent_version_technical_profile_proposal_field_evidence,gov_repo.agent_version_technical_profile_field_assertions,gov_repo.agent_version_technical_profile_field_evidence,gov_repo.agent_version_technical_profile_materializations IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE gov_repo.hub_rm_dependency (
 organisation_id uuid NOT NULL,dependent_key text COLLATE "C" NOT NULL,required_key text COLLATE "C" NOT NULL,dependency_kind text NOT NULL,
 ledger_seq bigint NOT NULL,recorded_at timestamptz NOT NULL,receipt_basis text NOT NULL,
 CONSTRAINT hub_rm_dependency_pkey PRIMARY KEY(organisation_id,dependent_key,required_key,dependency_kind),
 CONSTRAINT hub_rm_dependency_dependent_fkey FOREIGN KEY(organisation_id,dependent_key) REFERENCES gov_repo.hub_rm_node(organisation_id,node_key) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT hub_rm_dependency_required_fkey FOREIGN KEY(organisation_id,required_key) REFERENCES gov_repo.hub_rm_node(organisation_id,node_key) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT hub_rm_dependency_seq_key UNIQUE(organisation_id,ledger_seq),
 CONSTRAINT hub_rm_dependency_seq_check CHECK(ledger_seq>=1),
 CONSTRAINT hub_rm_dependency_receipt_check CHECK(receipt_basis IN ('LIVE','BACKFILL')),
 CONSTRAINT hub_rm_dependency_kind_check CHECK(dependency_kind IN ('SUPPORT_OBJECT_MAPPING','SUPPORT_CREATING_DECISION','SUPPORT_MERGE_DECISION','SUPPORT_DECISION_CANDIDATE','SUPPORT_PROPOSAL_CANDIDATE','SUPPORT_DECISION_INVOCATION','SUPPORT_INVOCATION_AUTHORIZATION','SUPPORT_INVOCATION_REVIEW','SUPPORT_OBJECT_PROFILE','SUPPORT_PROFILE_PROPOSAL','SUPPORT_PROFILE_APPLICATION','SUPPORT_APPLICATION_PROPOSAL','SUPPORT_CANDIDATE_RUN','SUPPORT_ASSERTION_RUN','SUPPORT_OWNER_JUNCTION','SUPPORT_JUNCTION_TARGET','MAPPING_PARENT_OBJECT','RELATIONSHIP_SOURCE_OBJECT','RELATIONSHIP_TARGET_OBJECT','MERGE_DECLARED_CANDIDATE','MAPPING_OPERATION','MAPPING_EVENT'))
);
ALTER TABLE gov_repo.hub_rm_dependency OWNER TO postgres;
ALTER TABLE gov_repo.hub_rm_dependency ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE gov_repo.hub_rm_dependency FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX hub_rm_dependency_required_idx ON gov_repo.hub_rm_dependency(organisation_id,required_key);
COMMENT ON TABLE gov_repo.hub_rm_dependency IS 'Append-only same-tenant S3C closure/reference projection. Separate from admission edges: no admission query may use this relation. Receipts are not temporal evidence; semantic checks remain in the reader.';
COMMENT ON COLUMN gov_repo.hub_rm_dependency.organisation_id IS 'Organisation partition, present in both node endpoint FKs.';
COMMENT ON COLUMN gov_repo.hub_rm_dependency.dependent_key IS 'Source node version whose complete support/reference closure requires the target.';
COMMENT ON COLUMN gov_repo.hub_rm_dependency.required_key IS 'Exact referenced/support node version; current incoming references rebind on UPDATE.';
COMMENT ON COLUMN gov_repo.hub_rm_dependency.dependency_kind IS 'Closed oracle-derived wire, semantic-support or auxiliary-hydration dependency; never an admission kind.';
COMMENT ON COLUMN gov_repo.hub_rm_dependency.ledger_seq IS 'Position allocated by the unchanged sorted-head RM-1a allocator.';
COMMENT ON COLUMN gov_repo.hub_rm_dependency.recorded_at IS 'Projection receipt timestamp only, not source recording proof.';
COMMENT ON COLUMN gov_repo.hub_rm_dependency.receipt_basis IS 'LIVE transaction receipt or BACKFILL of existing source state; neither changes population.';
COMMENT ON CONSTRAINT hub_rm_dependency_pkey ON gov_repo.hub_rm_dependency IS 'Write-time dependency integrity: pkey; no application write or read-time integrity inference.';
COMMENT ON CONSTRAINT hub_rm_dependency_dependent_fkey ON gov_repo.hub_rm_dependency IS 'Write-time dependency integrity: dependent_fkey; no application write or read-time integrity inference.';
COMMENT ON CONSTRAINT hub_rm_dependency_required_fkey ON gov_repo.hub_rm_dependency IS 'Write-time dependency integrity: required_fkey; no application write or read-time integrity inference.';
COMMENT ON CONSTRAINT hub_rm_dependency_seq_key ON gov_repo.hub_rm_dependency IS 'Write-time dependency integrity: seq_key; no application write or read-time integrity inference.';
COMMENT ON CONSTRAINT hub_rm_dependency_seq_check ON gov_repo.hub_rm_dependency IS 'Write-time dependency integrity: seq_check; no application write or read-time integrity inference.';
COMMENT ON CONSTRAINT hub_rm_dependency_receipt_check ON gov_repo.hub_rm_dependency IS 'Write-time dependency integrity: receipt_check; no application write or read-time integrity inference.';
COMMENT ON CONSTRAINT hub_rm_dependency_kind_check ON gov_repo.hub_rm_dependency IS 'Write-time dependency integrity: kind_check; no application write or read-time integrity inference.';
COMMENT ON INDEX gov_repo.hub_rm_dependency_pkey IS 'Exact organisation/dependent outgoing dependency lookup and identity uniqueness.';
COMMENT ON INDEX gov_repo.hub_rm_dependency_seq_key IS 'Unique dependency receipt position per organisation.';
COMMENT ON INDEX gov_repo.hub_rm_dependency_required_idx IS 'Indexed same-tenant incoming dependency rebinding on source version UPDATE; also supports inverse diagnostics.';
CREATE TRIGGER hub_rm_dependency_no_change BEFORE UPDATE OR DELETE ON gov_repo.hub_rm_dependency FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
ALTER TABLE gov_repo.hub_rm_dependency ENABLE ALWAYS TRIGGER hub_rm_dependency_no_change;
COMMENT ON TRIGGER hub_rm_dependency_no_change ON gov_repo.hub_rm_dependency IS 'Rejects UPDATE/DELETE including replica mode and owner writes; dependencies are immutable evidence rows.';
CREATE TRIGGER hub_rm_dependency_no_truncate BEFORE TRUNCATE ON gov_repo.hub_rm_dependency FOR EACH STATEMENT EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
ALTER TABLE gov_repo.hub_rm_dependency ENABLE ALWAYS TRIGGER hub_rm_dependency_no_truncate;
COMMENT ON TRIGGER hub_rm_dependency_no_truncate ON gov_repo.hub_rm_dependency IS 'Rejects TRUNCATE including replica mode and owner writes.';
CREATE FUNCTION gov_repo.hub_rm_source_dependencies_v1(p_table regclass,p_row jsonb)
 RETURNS TABLE(dependent_table regclass,dependent_pk jsonb,required_table regclass,required_pk jsonb,dependency_kind text)
 LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
 DECLARE v_org uuid:=(p_row->>'organisation_id')::uuid; BEGIN
 CASE p_table
 WHEN 'gov_repo.canonical_normalized_object_mappings'::regclass THEN
  IF p_row->>'parent_canonical_object_id' IS NOT NULL THEN RETURN QUERY SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',p_row->>'mapping_id') AS dependent_pk,'gov_repo.canonical_objects'::regclass AS required_table,jsonb_build_object('canonical_object_id',p_row->>'parent_canonical_object_id') AS required_pk,'MAPPING_PARENT_OBJECT'::text AS dependency_kind; END IF;
  RETURN QUERY SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',p_row->>'mapping_id') AS dependent_pk,'gov_repo.materialization_operations'::regclass AS required_table,jsonb_build_object('materialization_operation_id',o.materialization_operation_id) AS required_pk,'MAPPING_OPERATION'::text AS dependency_kind
 FROM gov_repo.materialization_operations o WHERE o.organisation_id=v_org AND o.reconciliation_decision_id=p_row->>'created_by_decision_id'; RETURN QUERY SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',p_row->>'mapping_id') AS dependent_pk,'gov_repo.outbox_events'::regclass AS required_table,jsonb_build_object('outbox_event_id',e.outbox_event_id) AS required_pk,'MAPPING_EVENT'::text AS dependency_kind
 FROM gov_repo.outbox_events e WHERE e.organisation_id=v_org AND e.event_type='GOVERNANCE_CANONICAL_OBJECT_MATERIALIZED' AND e.payload->>'mappingId'=p_row->>'mapping_id';
 WHEN 'gov_repo.canonical_relationships'::regclass THEN
  RETURN QUERY SELECT 'gov_repo.canonical_relationships'::regclass AS dependent_table,jsonb_build_object('relationship_id',p_row->>'relationship_id') AS dependent_pk,'gov_repo.canonical_objects'::regclass AS required_table,jsonb_build_object('canonical_object_id',p_row->>'source_canonical_object_id') AS required_pk,'RELATIONSHIP_SOURCE_OBJECT'::text AS dependency_kind;
  RETURN QUERY SELECT 'gov_repo.canonical_relationships'::regclass AS dependent_table,jsonb_build_object('relationship_id',p_row->>'relationship_id') AS dependent_pk,'gov_repo.canonical_objects'::regclass AS required_table,jsonb_build_object('canonical_object_id',p_row->>'target_canonical_object_id') AS required_pk,'RELATIONSHIP_TARGET_OBJECT'::text AS dependency_kind;
 WHEN 'gov_repo.reconciliation_decisions'::regclass THEN
  IF p_row->>'family'='CANDIDATE_MERGE' THEN RETURN QUERY
   SELECT 'gov_repo.reconciliation_decisions'::regclass AS dependent_table,jsonb_build_object('decision_id',p_row->>'decision_id') AS dependent_pk,'gov_repo.discovery_candidates'::regclass AS required_table,jsonb_build_object('organisation_id',v_org,'candidate_id',x.value#>>'{}') AS required_pk,'MERGE_DECLARED_CANDIDATE'::text AS dependency_kind
   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_row#>'{envelope,contributingCandidateIds}')='array' THEN p_row#>'{envelope,contributingCandidateIds}' ELSE '[]'::jsonb END) x
   WHERE jsonb_typeof(x.value)='string'; END IF;
 WHEN 'gov_repo.materialization_operations'::regclass THEN RETURN QUERY
  SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',m.mapping_id) AS dependent_pk,'gov_repo.materialization_operations'::regclass AS required_table,jsonb_build_object('materialization_operation_id',p_row->>'materialization_operation_id') AS required_pk,'MAPPING_OPERATION'::text AS dependency_kind
  FROM gov_repo.canonical_normalized_object_mappings m WHERE m.organisation_id=v_org AND m.created_by_decision_id=p_row->>'reconciliation_decision_id';
 WHEN 'gov_repo.outbox_events'::regclass THEN
  IF p_row->>'event_type'='GOVERNANCE_CANONICAL_OBJECT_MATERIALIZED' THEN RETURN QUERY
   SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',m.mapping_id) AS dependent_pk,'gov_repo.outbox_events'::regclass AS required_table,jsonb_build_object('outbox_event_id',p_row->>'outbox_event_id') AS required_pk,'MAPPING_EVENT'::text AS dependency_kind
   FROM gov_repo.canonical_normalized_object_mappings m WHERE m.organisation_id=v_org AND m.mapping_id=p_row#>>'{payload,mappingId}'; END IF;
 ELSE RETURN;
 END CASE; END $fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_source_dependencies_v1(regclass,jsonb) IS 'Closed extra S3C dependency inventory: mapping parent, relationship endpoints, declared merge candidates and exact mapping operation/event hydration. Reference identities only; no admission/temporal/coherence result. Existing admission branches separately yield support dependencies.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_source_dependencies_v1(regclass,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION gov_repo.hub_rm_dependency_link_v1(p_org uuid,p_dependent text,p_required text,p_kind text,p_basis text) RETURNS void
 LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
 BEGIN
 IF EXISTS(SELECT 1 FROM gov_repo.hub_rm_dependency WHERE organisation_id=p_org AND dependent_key=p_dependent AND required_key=p_required AND dependency_kind=p_kind) THEN RETURN; END IF;
 INSERT INTO gov_repo.hub_rm_dependency VALUES(p_org,p_dependent,p_required,p_kind,gov_repo.hub_rm_next_v1(p_org,1),clock_timestamp(),p_basis);
 END $fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_dependency_link_v1(uuid,text,text,text,text) IS 'Private idempotent dependency append under the already ordered RM-1a head lock; same per-append allocator, composite endpoint FKs and no application grant. Never writes admission edges or subject membership.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_dependency_link_v1(uuid,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION gov_repo.hub_rm_dependency_project_v1(p_table regclass,p_row jsonb,p_key text,p_previous text,p_basis text) RETURNS void
 LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
 DECLARE v_org uuid:=(p_row->>'organisation_id')::uuid; d record; v_dependent text;v_required text; BEGIN
 IF p_previous IS NOT NULL THEN
  FOR d IN SELECT x.* FROM gov_repo.hub_rm_dependency x WHERE x.organisation_id=v_org AND x.required_key=p_previous AND x.dependent_key<>p_previous LOOP
   SELECT gov_repo.hub_rm_current_key_v1(v_org,n.source_table,n.source_pk) INTO v_dependent FROM gov_repo.hub_rm_node n WHERE n.organisation_id=v_org AND n.node_key=d.dependent_key;
   PERFORM gov_repo.hub_rm_dependency_link_v1(v_org,v_dependent,p_key,d.dependency_kind,p_basis);
  END LOOP;
 END IF;
 FOR d IN SELECT * FROM gov_repo.hub_rm_source_dependencies_v1(p_table,p_row) LOOP
  v_dependent:=gov_repo.hub_rm_ensure_v1(v_org,d.dependent_table,d.dependent_pk,p_basis);
  v_required:=gov_repo.hub_rm_ensure_v1(v_org,d.required_table,d.required_pk,p_basis);
  PERFORM gov_repo.hub_rm_dependency_link_v1(v_org,v_dependent,v_required,d.dependency_kind,p_basis);
 END LOOP;
 END $fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_dependency_project_v1(regclass,jsonb,text,text,text) IS 'Projects extra references atomically with each deferred source node event. Current dependent versions rebind when a required node changes; owned outgoing references are regenerated, never copied from stale versions. Ordered heads and allocator remain RM-1a; no admission state/cache.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_dependency_project_v1(regclass,jsonb,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION gov_repo.hub_rm_link_v1(p_org uuid,p_parent text,p_child text,p_kind text,p_times jsonb,p_basis text) RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
BEGIN
 IF EXISTS(SELECT 1 FROM gov_repo.hub_rm_edge WHERE organisation_id=p_org AND parent_key=p_parent AND child_key=p_child AND edge_kind=p_kind) THEN RETURN; END IF;
 INSERT INTO gov_repo.hub_rm_edge VALUES(p_org,p_parent,p_child,p_kind,(p_times->>'valid_from')::timestamptz,(p_times->>'valid_to')::timestamptz,(p_times->>'decided_at')::timestamptz,(p_times->>'source_recorded_at')::timestamptz,(p_times->>'source_created_at')::timestamptz,(p_times->>'source_updated_at')::timestamptz,(p_times->>'source_observed_at')::timestamptz,(p_times->>'source_captured_at')::timestamptz,(p_times->>'source_started_at')::timestamptz,(p_times->>'source_completed_at')::timestamptz,(p_times->>'source_requested_at')::timestamptz,(p_times->>'source_evaluated_at')::timestamptz,(p_times->>'source_applied_at')::timestamptz,gov_repo.hub_rm_next_v1(p_org,1),clock_timestamp(),p_basis);
 PERFORM gov_repo.hub_rm_dependency_link_v1(p_org,p_parent,p_child,'SUPPORT_'||p_kind,p_basis);
 INSERT INTO gov_repo.hub_rm_subject_member
 SELECT p_org,m.subject_key,p_child,gov_repo.hub_rm_next_v1(p_org,1) FROM gov_repo.hub_rm_subject_member m
 LEFT JOIN gov_repo.hub_rm_subject_member old ON old.organisation_id=p_org AND old.subject_key=m.subject_key AND old.node_key=p_child
 WHERE m.organisation_id=p_org AND m.node_key=p_parent AND old.node_key IS NULL;
END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_link_v1(uuid,text,text,text,jsonb,text) IS 'Unchanged RM-1a admission edge and membership append plus separate SUPPORT dependency. Admission never reads dependency rows; same allocator/head order, atomic source transaction.';
CREATE OR REPLACE FUNCTION gov_repo.hub_rm_append_source_v1(p_table regclass,p_row jsonb,p_basis text,p_operation text) RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
DECLARE v_meta jsonb; v_pk jsonb; v_org uuid; v_prev gov_repo.hub_rm_node; v_version bigint; v_base text; v_key text; v_seq bigint; e record; v_parent text; v_child text; v_owned text[]; BEGIN
 v_meta:=gov_repo.hub_rm_source_metadata_v1(p_table); v_pk:=gov_repo.hub_rm_source_pk_v1(p_table,p_row); v_org:=(p_row->>'organisation_id')::uuid;
 PERFORM gov_repo.hub_rm_check_source_v1(p_table,p_row);
 CASE p_table
 WHEN 'gov_repo.acquisition_runs'::regclass THEN v_base:='RUN:'||(p_row->>'run_id');
 WHEN 'gov_repo.discovery_candidates'::regclass THEN v_base:='CANDIDATE:'||(p_row->>'candidate_id');
 WHEN 'gov_repo.discovery_evidence'::regclass THEN v_base:='EVIDENCE:'||(p_row->>'evidence_id');
 WHEN 'gov_repo.source_assertions'::regclass THEN v_base:='ASSERTION:'||(p_row->>'assertion_id');
 WHEN 'gov_repo.source_assertion_evidence'::regclass THEN v_base:='JUNCTION:'||gov_repo.frame_identity(ARRAY['ASSERTION_EVIDENCE',p_row->>'assertion_id','',p_row->>'evidence_id']);
 WHEN 'gov_repo.canonical_objects'::regclass THEN v_base:='OBJECT:'||(p_row->>'canonical_object_id');
 WHEN 'gov_repo.canonical_relationships'::regclass THEN v_base:='RELATIONSHIP:'||(p_row->>'relationship_id');
 WHEN 'gov_repo.canonical_normalized_object_mappings'::regclass THEN v_base:='MAPPING:'||(p_row->>'mapping_id');
 WHEN 'gov_repo.materialization_operations'::regclass THEN v_base:='MATERIALIZATION_OPERATION:'||(p_row->>'materialization_operation_id');
 WHEN 'gov_repo.outbox_events'::regclass THEN v_base:='OUTBOX_EVENT:'||(p_row->>'outbox_event_id');
 WHEN 'gov_repo.reconciliation_decisions'::regclass THEN v_base:='DECISION:'||(p_row->>'decision_id');
 WHEN 'gov_repo.reconciliation_decision_assertions'::regclass THEN v_base:='JUNCTION:'||gov_repo.frame_identity(ARRAY['DECISION_ASSERTION',p_row->>'decision_id','',p_row->>'assertion_id']);
 WHEN 'gov_repo.reconciliation_decision_evidence'::regclass THEN v_base:='JUNCTION:'||gov_repo.frame_identity(ARRAY['DECISION_EVIDENCE',p_row->>'decision_id','',p_row->>'evidence_id']);
 WHEN 'gov_repo.reconciliation_decision_merge_members'::regclass THEN v_base:='JUNCTION:'||gov_repo.frame_identity(ARRAY['MERGE_CANDIDATE',p_row->>'decision_id','',p_row->>'candidate_id']);
 WHEN 'gov_repo.reconciliation_invocations'::regclass THEN v_base:='INVOCATION:'||(p_row->>'invocation_id');
 WHEN 'gov_repo.authorization_decisions'::regclass THEN v_base:='AUTHORIZATION:'||(p_row->>'authorization_decision_id');
 WHEN 'gov_repo.review_subjects'::regclass THEN v_base:='REVIEW:'||(p_row->>'review_subject_id');
 WHEN 'gov_repo.agent_version_technical_profiles'::regclass THEN v_base:='PROFILE:'||(p_row->>'canonical_object_id');
 WHEN 'gov_repo.agent_version_technical_profile_proposals'::regclass THEN v_base:='PROPOSAL:'||(p_row->>'proposal_id');
 WHEN 'gov_repo.agent_version_technical_profile_proposal_field_assertions'::regclass THEN v_base:='JUNCTION:'||gov_repo.frame_identity(ARRAY['PROPOSAL_ASSERTION',p_row->>'proposal_id',p_row->>'field_name',p_row->>'assertion_id']);
 WHEN 'gov_repo.agent_version_technical_profile_proposal_field_evidence'::regclass THEN v_base:='JUNCTION:'||gov_repo.frame_identity(ARRAY['PROPOSAL_EVIDENCE',p_row->>'proposal_id',p_row->>'field_name',p_row->>'evidence_id']);
 WHEN 'gov_repo.agent_version_technical_profile_field_assertions'::regclass THEN v_base:='JUNCTION:'||gov_repo.frame_identity(ARRAY['PROFILE_ASSERTION',p_row->>'canonical_object_id',p_row->>'field_name',p_row->>'assertion_id']);
 WHEN 'gov_repo.agent_version_technical_profile_field_evidence'::regclass THEN v_base:='JUNCTION:'||gov_repo.frame_identity(ARRAY['PROFILE_EVIDENCE',p_row->>'canonical_object_id',p_row->>'field_name',p_row->>'evidence_id']);
 WHEN 'gov_repo.agent_version_technical_profile_materializations'::regclass THEN v_base:='APPLICATION:'||(p_row->>'materialization_id');
 ELSE RAISE EXCEPTION 'HUB_RM_SOURCE_NOT_ADMITTED' USING ERRCODE='42501'; END CASE;
 SELECT * INTO v_prev FROM gov_repo.hub_rm_node WHERE organisation_id=v_org AND source_table=p_table AND source_pk=v_pk ORDER BY ledger_seq DESC LIMIT 1;
 IF p_operation='UPDATE' AND v_prev.state_digest=encode(sha256(convert_to(p_row::text,'UTF8')),'hex') THEN RETURN v_prev.node_key; END IF;
 v_version:=coalesce(v_prev.record_version,0)+1; v_key:=v_base||':v'||v_version::text; v_seq:=gov_repo.hub_rm_next_v1(v_org,1);
 INSERT INTO gov_repo.hub_rm_node VALUES(v_org,v_key,v_meta->>'type',p_table,v_pk,v_version,v_meta->>'component',CASE p_table WHEN 'gov_repo.acquisition_runs'::regclass THEN (p_row->>'started_at')::timestamptz WHEN 'gov_repo.discovery_candidates'::regclass THEN (p_row->>'created_at')::timestamptz WHEN 'gov_repo.discovery_evidence'::regclass THEN (p_row->>'captured_at')::timestamptz WHEN 'gov_repo.source_assertions'::regclass THEN (p_row->>'observed_at')::timestamptz WHEN 'gov_repo.canonical_relationships'::regclass THEN (p_row->>'valid_from')::timestamptz WHEN 'gov_repo.canonical_normalized_object_mappings'::regclass THEN (p_row->>'valid_from')::timestamptz WHEN 'gov_repo.materialization_operations'::regclass THEN (p_row->>'applied_at')::timestamptz WHEN 'gov_repo.outbox_events'::regclass THEN (p_row->>'occurred_at')::timestamptz WHEN 'gov_repo.reconciliation_decisions'::regclass THEN (p_row->>'decided_at')::timestamptz WHEN 'gov_repo.reconciliation_invocations'::regclass THEN (p_row->>'requested_at')::timestamptz WHEN 'gov_repo.authorization_decisions'::regclass THEN (p_row->>'evaluated_at')::timestamptz WHEN 'gov_repo.review_subjects'::regclass THEN (p_row->>'detected_at')::timestamptz WHEN 'gov_repo.agent_version_technical_profiles'::regclass THEN (p_row->>'updated_at')::timestamptz WHEN 'gov_repo.agent_version_technical_profile_proposals'::regclass THEN (p_row->>'created_at')::timestamptz WHEN 'gov_repo.agent_version_technical_profile_materializations'::regclass THEN (p_row->>'applied_at')::timestamptz ELSE NULL::timestamptz END,
 (p_row->>'valid_from')::timestamptz,(p_row->>'valid_to')::timestamptz,(p_row->>'decided_at')::timestamptz,(p_row->>'recorded_at')::timestamptz,(p_row->>'created_at')::timestamptz,(p_row->>'updated_at')::timestamptz,(p_row->>'observed_at')::timestamptz,(p_row->>'captured_at')::timestamptz,(p_row->>'started_at')::timestamptz,(p_row->>'completed_at')::timestamptz,(p_row->>'requested_at')::timestamptz,(p_row->>'evaluated_at')::timestamptz,(p_row->>'applied_at')::timestamptz,
 encode(sha256(convert_to(p_row::text,'UTF8')),'hex'),v_seq,clock_timestamp(),p_basis);
 IF v_meta->>'type' IN ('OBJECT','RELATIONSHIP') THEN INSERT INTO gov_repo.hub_rm_subject_member VALUES(v_org,v_base,v_key,gov_repo.hub_rm_next_v1(v_org,1)); END IF;
 IF v_prev.node_key IS NOT NULL THEN
  INSERT INTO gov_repo.hub_rm_subject_member SELECT v_org,subject_key,v_key,gov_repo.hub_rm_next_v1(v_org,1) FROM gov_repo.hub_rm_subject_member WHERE organisation_id=v_org AND node_key=v_prev.node_key ON CONFLICT DO NOTHING;
  v_owned:=CASE p_table WHEN 'gov_repo.acquisition_runs'::regclass THEN ARRAY[]::text[] WHEN 'gov_repo.discovery_candidates'::regclass THEN ARRAY['CANDIDATE_RUN']::text[] WHEN 'gov_repo.discovery_evidence'::regclass THEN ARRAY[]::text[] WHEN 'gov_repo.source_assertions'::regclass THEN ARRAY['ASSERTION_RUN']::text[] WHEN 'gov_repo.source_assertion_evidence'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.canonical_objects'::regclass THEN ARRAY['CREATING_DECISION']::text[] WHEN 'gov_repo.canonical_relationships'::regclass THEN ARRAY['CREATING_DECISION']::text[] WHEN 'gov_repo.canonical_normalized_object_mappings'::regclass THEN ARRAY['OBJECT_MAPPING','CREATING_DECISION']::text[] WHEN 'gov_repo.materialization_operations'::regclass THEN ARRAY[]::text[] WHEN 'gov_repo.outbox_events'::regclass THEN ARRAY[]::text[] WHEN 'gov_repo.reconciliation_decisions'::regclass THEN ARRAY['MERGE_DECISION','DECISION_CANDIDATE']::text[] WHEN 'gov_repo.reconciliation_decision_assertions'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.reconciliation_decision_evidence'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.reconciliation_decision_merge_members'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.reconciliation_invocations'::regclass THEN ARRAY['DECISION_INVOCATION','INVOCATION_AUTHORIZATION','INVOCATION_REVIEW']::text[] WHEN 'gov_repo.authorization_decisions'::regclass THEN ARRAY[]::text[] WHEN 'gov_repo.review_subjects'::regclass THEN ARRAY[]::text[] WHEN 'gov_repo.agent_version_technical_profiles'::regclass THEN ARRAY['OBJECT_PROFILE','PROFILE_PROPOSAL']::text[] WHEN 'gov_repo.agent_version_technical_profile_proposals'::regclass THEN ARRAY['PROPOSAL_CANDIDATE']::text[] WHEN 'gov_repo.agent_version_technical_profile_proposal_field_assertions'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.agent_version_technical_profile_proposal_field_evidence'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.agent_version_technical_profile_field_assertions'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.agent_version_technical_profile_field_evidence'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.agent_version_technical_profile_materializations'::regclass THEN ARRAY['PROFILE_APPLICATION','APPLICATION_PROPOSAL']::text[] ELSE ARRAY[]::text[] END;
  FOR e IN SELECT * FROM gov_repo.hub_rm_edge WHERE organisation_id=v_org AND (parent_key=v_prev.node_key OR child_key=v_prev.node_key) AND NOT(edge_kind=ANY(v_owned)) LOOP
   IF e.parent_key=v_prev.node_key THEN v_parent:=v_key; ELSE SELECT gov_repo.hub_rm_current_key_v1(v_org,source_table,source_pk) INTO v_parent FROM gov_repo.hub_rm_node WHERE organisation_id=v_org AND node_key=e.parent_key; END IF;
   IF e.child_key=v_prev.node_key THEN v_child:=v_key; ELSE SELECT gov_repo.hub_rm_current_key_v1(v_org,source_table,source_pk) INTO v_child FROM gov_repo.hub_rm_node WHERE organisation_id=v_org AND node_key=e.child_key; END IF;
   PERFORM gov_repo.hub_rm_link_v1(v_org,v_parent,v_child,e.edge_kind,to_jsonb(e),p_basis);
  END LOOP;
 END IF;
 FOR e IN SELECT * FROM gov_repo.hub_rm_source_links_v1(p_table,p_row) LOOP
  v_parent:=gov_repo.hub_rm_ensure_v1(v_org,e.parent_table,e.parent_pk,p_basis); v_child:=gov_repo.hub_rm_ensure_v1(v_org,e.child_table,e.child_pk,p_basis);
  PERFORM gov_repo.hub_rm_link_v1(v_org,v_parent,v_child,e.edge_kind,to_jsonb(e),p_basis);
 END LOOP;
 PERFORM gov_repo.hub_rm_members_v1(v_org,v_key);
 PERFORM gov_repo.hub_rm_dependency_project_v1(p_table,p_row,v_key,v_prev.node_key,p_basis);
 RETURN v_key; END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_append_source_v1(regclass,jsonb,text,text) IS 'RM-1a source-event projection extended with separate closure dependencies and incoming-version rebinding. No-op digest, source-owned times, admission edges, membership and sorted head locks unchanged. No global admission cache or source-event queue.';
CREATE FUNCTION gov_repo.hub_rm_dependency_backfill_v1() RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
 DECLARE v_org uuid;v_missing bigint;v_count bigint;v_end bigint; BEGIN
 -- I2: all sources are locked before validation; any failure rolls back DDL and replacements.
 FOR v_org IN SELECT organisation_id FROM gov_repo.organisations ORDER BY organisation_id LOOP
  WITH current_nodes AS MATERIALIZED (
 SELECT DISTINCT ON (source_table,source_pk) * FROM gov_repo.hub_rm_node WHERE organisation_id=v_org ORDER BY source_table,source_pk,ledger_seq DESC
 ),refs AS MATERIALIZED (SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',m.mapping_id) AS dependent_pk,'gov_repo.canonical_objects'::regclass AS required_table,jsonb_build_object('canonical_object_id',m.parent_canonical_object_id) AS required_pk,'MAPPING_PARENT_OBJECT'::text AS dependency_kind FROM gov_repo.canonical_normalized_object_mappings m WHERE m.organisation_id=v_org AND m.parent_canonical_object_id IS NOT NULL
 UNION ALL
SELECT 'gov_repo.canonical_relationships'::regclass AS dependent_table,jsonb_build_object('relationship_id',r.relationship_id) AS dependent_pk,'gov_repo.canonical_objects'::regclass AS required_table,jsonb_build_object('canonical_object_id',r.source_canonical_object_id) AS required_pk,'RELATIONSHIP_SOURCE_OBJECT'::text AS dependency_kind FROM gov_repo.canonical_relationships r WHERE r.organisation_id=v_org
 UNION ALL
SELECT 'gov_repo.canonical_relationships'::regclass AS dependent_table,jsonb_build_object('relationship_id',r.relationship_id) AS dependent_pk,'gov_repo.canonical_objects'::regclass AS required_table,jsonb_build_object('canonical_object_id',r.target_canonical_object_id) AS required_pk,'RELATIONSHIP_TARGET_OBJECT'::text AS dependency_kind FROM gov_repo.canonical_relationships r WHERE r.organisation_id=v_org
 UNION ALL
SELECT 'gov_repo.reconciliation_decisions'::regclass AS dependent_table,jsonb_build_object('decision_id',d.decision_id) AS dependent_pk,'gov_repo.discovery_candidates'::regclass AS required_table,jsonb_build_object('organisation_id',v_org,'candidate_id',x.value#>>'{}') AS required_pk,'MERGE_DECLARED_CANDIDATE'::text AS dependency_kind FROM gov_repo.reconciliation_decisions d CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.envelope->'contributingCandidateIds')='array' THEN d.envelope->'contributingCandidateIds' ELSE '[]'::jsonb END) x WHERE d.organisation_id=v_org AND d.family='CANDIDATE_MERGE' AND jsonb_typeof(x.value)='string'
 UNION ALL
SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',m.mapping_id) AS dependent_pk,'gov_repo.materialization_operations'::regclass AS required_table,jsonb_build_object('materialization_operation_id',o.materialization_operation_id) AS required_pk,'MAPPING_OPERATION'::text AS dependency_kind FROM gov_repo.canonical_normalized_object_mappings m JOIN gov_repo.materialization_operations o ON o.organisation_id=m.organisation_id AND o.reconciliation_decision_id=m.created_by_decision_id WHERE m.organisation_id=v_org
 UNION ALL
SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',m.mapping_id) AS dependent_pk,'gov_repo.outbox_events'::regclass AS required_table,jsonb_build_object('outbox_event_id',e.outbox_event_id) AS required_pk,'MAPPING_EVENT'::text AS dependency_kind FROM gov_repo.canonical_normalized_object_mappings m JOIN gov_repo.outbox_events e ON e.organisation_id=m.organisation_id AND e.event_type='GOVERNANCE_CANONICAL_OBJECT_MATERIALIZED' AND e.payload->>'mappingId'=m.mapping_id WHERE m.organisation_id=v_org),resolved AS MATERIALIZED (
 SELECT DISTINCT d.node_key AS dependent_key,r.node_key AS required_key,x.dependency_kind FROM refs x
 LEFT JOIN current_nodes d ON d.source_table=x.dependent_table AND d.source_pk=x.dependent_pk
 LEFT JOIN current_nodes r ON r.source_table=x.required_table AND r.source_pk=x.required_pk
 )
  SELECT count(*) INTO v_missing FROM resolved WHERE dependent_key IS NULL OR required_key IS NULL;
  IF v_missing<>0 THEN RAISE EXCEPTION 'HUB_RM_DEPENDENCY_LEGACY_REFERENCE count=%',v_missing USING ERRCODE='23503'; END IF;
 END LOOP;
 FOR v_org IN SELECT organisation_id FROM gov_repo.organisations ORDER BY organisation_id LOOP
  WITH current_nodes AS MATERIALIZED (
 SELECT DISTINCT ON (source_table,source_pk) * FROM gov_repo.hub_rm_node WHERE organisation_id=v_org ORDER BY source_table,source_pk,ledger_seq DESC
 ),refs AS MATERIALIZED (SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',m.mapping_id) AS dependent_pk,'gov_repo.canonical_objects'::regclass AS required_table,jsonb_build_object('canonical_object_id',m.parent_canonical_object_id) AS required_pk,'MAPPING_PARENT_OBJECT'::text AS dependency_kind FROM gov_repo.canonical_normalized_object_mappings m WHERE m.organisation_id=v_org AND m.parent_canonical_object_id IS NOT NULL
 UNION ALL
SELECT 'gov_repo.canonical_relationships'::regclass AS dependent_table,jsonb_build_object('relationship_id',r.relationship_id) AS dependent_pk,'gov_repo.canonical_objects'::regclass AS required_table,jsonb_build_object('canonical_object_id',r.source_canonical_object_id) AS required_pk,'RELATIONSHIP_SOURCE_OBJECT'::text AS dependency_kind FROM gov_repo.canonical_relationships r WHERE r.organisation_id=v_org
 UNION ALL
SELECT 'gov_repo.canonical_relationships'::regclass AS dependent_table,jsonb_build_object('relationship_id',r.relationship_id) AS dependent_pk,'gov_repo.canonical_objects'::regclass AS required_table,jsonb_build_object('canonical_object_id',r.target_canonical_object_id) AS required_pk,'RELATIONSHIP_TARGET_OBJECT'::text AS dependency_kind FROM gov_repo.canonical_relationships r WHERE r.organisation_id=v_org
 UNION ALL
SELECT 'gov_repo.reconciliation_decisions'::regclass AS dependent_table,jsonb_build_object('decision_id',d.decision_id) AS dependent_pk,'gov_repo.discovery_candidates'::regclass AS required_table,jsonb_build_object('organisation_id',v_org,'candidate_id',x.value#>>'{}') AS required_pk,'MERGE_DECLARED_CANDIDATE'::text AS dependency_kind FROM gov_repo.reconciliation_decisions d CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.envelope->'contributingCandidateIds')='array' THEN d.envelope->'contributingCandidateIds' ELSE '[]'::jsonb END) x WHERE d.organisation_id=v_org AND d.family='CANDIDATE_MERGE' AND jsonb_typeof(x.value)='string'
 UNION ALL
SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',m.mapping_id) AS dependent_pk,'gov_repo.materialization_operations'::regclass AS required_table,jsonb_build_object('materialization_operation_id',o.materialization_operation_id) AS required_pk,'MAPPING_OPERATION'::text AS dependency_kind FROM gov_repo.canonical_normalized_object_mappings m JOIN gov_repo.materialization_operations o ON o.organisation_id=m.organisation_id AND o.reconciliation_decision_id=m.created_by_decision_id WHERE m.organisation_id=v_org
 UNION ALL
SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',m.mapping_id) AS dependent_pk,'gov_repo.outbox_events'::regclass AS required_table,jsonb_build_object('outbox_event_id',e.outbox_event_id) AS required_pk,'MAPPING_EVENT'::text AS dependency_kind FROM gov_repo.canonical_normalized_object_mappings m JOIN gov_repo.outbox_events e ON e.organisation_id=m.organisation_id AND e.event_type='GOVERNANCE_CANONICAL_OBJECT_MATERIALIZED' AND e.payload->>'mappingId'=m.mapping_id WHERE m.organisation_id=v_org),resolved AS MATERIALIZED (
 SELECT DISTINCT d.node_key AS dependent_key,r.node_key AS required_key,x.dependency_kind FROM refs x
 LEFT JOIN current_nodes d ON d.source_table=x.dependent_table AND d.source_pk=x.dependent_pk
 LEFT JOIN current_nodes r ON r.source_table=x.required_table AND r.source_pk=x.required_pk
 ), all_dependencies AS (
   SELECT * FROM resolved
   UNION
   SELECT e.parent_key,e.child_key,'SUPPORT_'||e.edge_kind FROM gov_repo.hub_rm_edge e
   JOIN current_nodes p ON p.node_key=e.parent_key JOIN current_nodes c ON c.node_key=e.child_key WHERE e.organisation_id=v_org
  ), numbered AS MATERIALIZED (SELECT *,row_number() OVER(ORDER BY dependent_key COLLATE "C",required_key COLLATE "C",dependency_kind COLLATE "C") AS ordinal FROM all_dependencies)
  SELECT count(*) INTO v_count FROM numbered;
  IF v_count=0 THEN CONTINUE; END IF;
  v_end:=gov_repo.hub_rm_next_v1(v_org,v_count);
  WITH current_nodes AS MATERIALIZED (
 SELECT DISTINCT ON (source_table,source_pk) * FROM gov_repo.hub_rm_node WHERE organisation_id=v_org ORDER BY source_table,source_pk,ledger_seq DESC
 ),refs AS MATERIALIZED (SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',m.mapping_id) AS dependent_pk,'gov_repo.canonical_objects'::regclass AS required_table,jsonb_build_object('canonical_object_id',m.parent_canonical_object_id) AS required_pk,'MAPPING_PARENT_OBJECT'::text AS dependency_kind FROM gov_repo.canonical_normalized_object_mappings m WHERE m.organisation_id=v_org AND m.parent_canonical_object_id IS NOT NULL
 UNION ALL
SELECT 'gov_repo.canonical_relationships'::regclass AS dependent_table,jsonb_build_object('relationship_id',r.relationship_id) AS dependent_pk,'gov_repo.canonical_objects'::regclass AS required_table,jsonb_build_object('canonical_object_id',r.source_canonical_object_id) AS required_pk,'RELATIONSHIP_SOURCE_OBJECT'::text AS dependency_kind FROM gov_repo.canonical_relationships r WHERE r.organisation_id=v_org
 UNION ALL
SELECT 'gov_repo.canonical_relationships'::regclass AS dependent_table,jsonb_build_object('relationship_id',r.relationship_id) AS dependent_pk,'gov_repo.canonical_objects'::regclass AS required_table,jsonb_build_object('canonical_object_id',r.target_canonical_object_id) AS required_pk,'RELATIONSHIP_TARGET_OBJECT'::text AS dependency_kind FROM gov_repo.canonical_relationships r WHERE r.organisation_id=v_org
 UNION ALL
SELECT 'gov_repo.reconciliation_decisions'::regclass AS dependent_table,jsonb_build_object('decision_id',d.decision_id) AS dependent_pk,'gov_repo.discovery_candidates'::regclass AS required_table,jsonb_build_object('organisation_id',v_org,'candidate_id',x.value#>>'{}') AS required_pk,'MERGE_DECLARED_CANDIDATE'::text AS dependency_kind FROM gov_repo.reconciliation_decisions d CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.envelope->'contributingCandidateIds')='array' THEN d.envelope->'contributingCandidateIds' ELSE '[]'::jsonb END) x WHERE d.organisation_id=v_org AND d.family='CANDIDATE_MERGE' AND jsonb_typeof(x.value)='string'
 UNION ALL
SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',m.mapping_id) AS dependent_pk,'gov_repo.materialization_operations'::regclass AS required_table,jsonb_build_object('materialization_operation_id',o.materialization_operation_id) AS required_pk,'MAPPING_OPERATION'::text AS dependency_kind FROM gov_repo.canonical_normalized_object_mappings m JOIN gov_repo.materialization_operations o ON o.organisation_id=m.organisation_id AND o.reconciliation_decision_id=m.created_by_decision_id WHERE m.organisation_id=v_org
 UNION ALL
SELECT 'gov_repo.canonical_normalized_object_mappings'::regclass AS dependent_table,jsonb_build_object('mapping_id',m.mapping_id) AS dependent_pk,'gov_repo.outbox_events'::regclass AS required_table,jsonb_build_object('outbox_event_id',e.outbox_event_id) AS required_pk,'MAPPING_EVENT'::text AS dependency_kind FROM gov_repo.canonical_normalized_object_mappings m JOIN gov_repo.outbox_events e ON e.organisation_id=m.organisation_id AND e.event_type='GOVERNANCE_CANONICAL_OBJECT_MATERIALIZED' AND e.payload->>'mappingId'=m.mapping_id WHERE m.organisation_id=v_org),resolved AS MATERIALIZED (
 SELECT DISTINCT d.node_key AS dependent_key,r.node_key AS required_key,x.dependency_kind FROM refs x
 LEFT JOIN current_nodes d ON d.source_table=x.dependent_table AND d.source_pk=x.dependent_pk
 LEFT JOIN current_nodes r ON r.source_table=x.required_table AND r.source_pk=x.required_pk
 ), all_dependencies AS (
   SELECT * FROM resolved UNION
   SELECT e.parent_key,e.child_key,'SUPPORT_'||e.edge_kind FROM gov_repo.hub_rm_edge e
   JOIN current_nodes p ON p.node_key=e.parent_key JOIN current_nodes c ON c.node_key=e.child_key WHERE e.organisation_id=v_org
  ) INSERT INTO gov_repo.hub_rm_dependency SELECT v_org,dependent_key,required_key,dependency_kind,
   v_end-v_count+row_number() OVER(ORDER BY dependent_key COLLATE "C",required_key COLLATE "C",dependency_kind COLLATE "C"),clock_timestamp(),'BACKFILL' FROM all_dependencies;
 END LOOP;
 END $fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_dependency_backfill_v1() IS 'One-time set-based current-reference backfill after locked-source I2 anti-join validation, count-only error, sorted organisations and a single block allocation per organisation; BACKFILL is not temporal proof. No per-source-row function call.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_dependency_backfill_v1() FROM PUBLIC,anon,authenticated,service_role;

SELECT gov_repo.hub_rm_dependency_backfill_v1();
DROP FUNCTION gov_repo.hub_rm_dependency_backfill_v1();
COMMIT;
