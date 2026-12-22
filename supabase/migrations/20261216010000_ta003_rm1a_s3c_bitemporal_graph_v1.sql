-- TA-003-RM-1a / DEC-TA-003-RM1A-BITEMPORAL, exact successor of RM-0.
-- S3C reader is intentionally unchanged. Local/CI only; no hosted authority.
-- Inventory delivered before this migration: docs/codex/evidence/2026-12-16-ta003-rm1a-inventory.md.
BEGIN;
DO $preflight$ BEGIN
 IF current_user<>'postgres' OR current_setting('server_version_num')::integer NOT BETWEEN 170000 AND 179999 THEN RAISE EXCEPTION 'TA003_RM1A_PREFLIGHT' USING ERRCODE='55000'; END IF;
 IF to_regclass('gov_repo.hub_rm_node') IS NOT NULL THEN RAISE EXCEPTION 'TA003_RM1A_ALREADY_PRESENT' USING ERRCODE='55000'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('gov_repo.hub_read_tenant_support_v1(uuid,uuid,bigint,bigint,timestamptz,timestamptz,timestamptz,integer,uuid)') AND pg_get_userbyid(proowner)='postgres' AND prosecdef AND proacl::text='{postgres=X/postgres,service_role=X/postgres}' AND encode(sha256(convert_to(replace(prosrc,chr(13),''),'UTF8')),'hex')='803c99e0934b0e48fdb3bba22fdce76861ffaf6df183b3471593065db54f99cd') THEN RAISE EXCEPTION 'TA003_RM1A_PREDECESSOR_DRIFT' USING ERRCODE='55000'; END IF;
END $preflight$;
CREATE TABLE gov_repo.hub_rm_ledger_head (
 organisation_id uuid NOT NULL, last_seq bigint NOT NULL,
 CONSTRAINT hub_rm_ledger_head_pkey PRIMARY KEY(organisation_id),
 CONSTRAINT hub_rm_ledger_head_org_fkey FOREIGN KEY(organisation_id) REFERENCES gov_repo.organisations(organisation_id),
 CONSTRAINT hub_rm_ledger_head_counter_check CHECK(last_seq>=0));
CREATE TABLE gov_repo.hub_rm_node (
 organisation_id uuid NOT NULL, node_key text COLLATE "C" NOT NULL, record_type text NOT NULL,
 source_table regclass NOT NULL, source_pk jsonb NOT NULL, record_version bigint NOT NULL,
 component text NOT NULL, effective_from timestamptz,
 valid_from timestamptz,
 valid_to timestamptz,
 decided_at timestamptz,
 source_recorded_at timestamptz,
 source_created_at timestamptz,
 source_updated_at timestamptz,
 source_observed_at timestamptz,
 source_captured_at timestamptz,
 source_started_at timestamptz,
 source_completed_at timestamptz,
 source_requested_at timestamptz,
 source_evaluated_at timestamptz,
 source_applied_at timestamptz,
 state_digest text NOT NULL, ledger_seq bigint NOT NULL, recorded_at timestamptz NOT NULL, receipt_basis text NOT NULL,
 CONSTRAINT hub_rm_node_pkey PRIMARY KEY(organisation_id,node_key),
 CONSTRAINT hub_rm_node_org_fkey FOREIGN KEY(organisation_id) REFERENCES gov_repo.organisations(organisation_id),
 CONSTRAINT hub_rm_node_seq_key UNIQUE(organisation_id,ledger_seq),
 CONSTRAINT hub_rm_node_receipt_check CHECK(receipt_basis IN ('LIVE','BACKFILL')),
 CONSTRAINT hub_rm_node_identity_check CHECK(record_version>=1 AND ledger_seq>=1 AND jsonb_typeof(source_pk)='object'),
 CONSTRAINT hub_rm_node_digest_check CHECK(state_digest ~ '^[0-9a-f]{64}$'),
 CONSTRAINT hub_rm_node_type_check CHECK(record_type IN ('RUN','CANDIDATE','EVIDENCE','ASSERTION','OBJECT','RELATIONSHIP','MAPPING','MATERIALIZATION_OPERATION','OUTBOX_EVENT','DECISION','INVOCATION','AUTHORIZATION','REVIEW','PROFILE','PROPOSAL','APPLICATION','JUNCTION')),
 CONSTRAINT hub_rm_node_component_check CHECK(component IN ('IDENTITY','EVIDENCE','RUNS','RECONCILIATION','PROFILE')));
CREATE INDEX hub_rm_node_source_version_idx ON gov_repo.hub_rm_node(organisation_id,source_table,source_pk,ledger_seq DESC);
CREATE INDEX hub_rm_node_validity_idx ON gov_repo.hub_rm_node(organisation_id,valid_from,valid_to);
CREATE INDEX hub_rm_node_decided_idx ON gov_repo.hub_rm_node(organisation_id,decided_at);
CREATE INDEX hub_rm_node_source_recording_idx ON gov_repo.hub_rm_node(organisation_id,source_created_at,source_recorded_at);
CREATE TABLE gov_repo.hub_rm_edge (
 organisation_id uuid NOT NULL, parent_key text COLLATE "C" NOT NULL, child_key text COLLATE "C" NOT NULL, edge_kind text NOT NULL,
 valid_from timestamptz,
 valid_to timestamptz,
 decided_at timestamptz,
 source_recorded_at timestamptz,
 source_created_at timestamptz,
 source_updated_at timestamptz,
 source_observed_at timestamptz,
 source_captured_at timestamptz,
 source_started_at timestamptz,
 source_completed_at timestamptz,
 source_requested_at timestamptz,
 source_evaluated_at timestamptz,
 source_applied_at timestamptz,
 ledger_seq bigint NOT NULL, recorded_at timestamptz NOT NULL, receipt_basis text NOT NULL,
 CONSTRAINT hub_rm_edge_pkey PRIMARY KEY(organisation_id,parent_key,child_key,edge_kind),
 CONSTRAINT hub_rm_edge_parent_fkey FOREIGN KEY(organisation_id,parent_key) REFERENCES gov_repo.hub_rm_node(organisation_id,node_key) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT hub_rm_edge_child_fkey FOREIGN KEY(organisation_id,child_key) REFERENCES gov_repo.hub_rm_node(organisation_id,node_key) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT hub_rm_edge_receipt_check CHECK(receipt_basis IN ('LIVE','BACKFILL')),
 CONSTRAINT hub_rm_edge_kind_check CHECK(edge_kind IN ('OBJECT_MAPPING','CREATING_DECISION','MERGE_DECISION','DECISION_CANDIDATE','PROPOSAL_CANDIDATE','DECISION_INVOCATION','INVOCATION_AUTHORIZATION','INVOCATION_REVIEW','OBJECT_PROFILE','PROFILE_PROPOSAL','PROFILE_APPLICATION','APPLICATION_PROPOSAL','CANDIDATE_RUN','ASSERTION_RUN','OWNER_JUNCTION','JUNCTION_TARGET')));
CREATE INDEX hub_rm_edge_child_idx ON gov_repo.hub_rm_edge(organisation_id,child_key);
CREATE INDEX hub_rm_edge_ledger_idx ON gov_repo.hub_rm_edge(organisation_id,ledger_seq);
CREATE INDEX hub_rm_edge_validity_idx ON gov_repo.hub_rm_edge(organisation_id,valid_from,valid_to);
CREATE TABLE gov_repo.hub_rm_subject_member (
 organisation_id uuid NOT NULL, subject_key text COLLATE "C" NOT NULL, node_key text COLLATE "C" NOT NULL, ledger_seq bigint NOT NULL,
 CONSTRAINT hub_rm_subject_member_pkey PRIMARY KEY(organisation_id,subject_key,node_key),
 CONSTRAINT hub_rm_subject_member_node_fkey FOREIGN KEY(organisation_id,node_key) REFERENCES gov_repo.hub_rm_node(organisation_id,node_key));
CREATE INDEX hub_rm_subject_member_node_idx ON gov_repo.hub_rm_subject_member(organisation_id,node_key);

CREATE FUNCTION gov_repo.hub_rm_source_metadata_v1(p_table regclass) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
BEGIN CASE p_table
 WHEN 'gov_repo.acquisition_runs'::regclass THEN RETURN '{"pk":["run_id"],"type":"RUN","component":"RUNS","junction":null}'::jsonb;
 WHEN 'gov_repo.discovery_candidates'::regclass THEN RETURN '{"pk":["organisation_id","candidate_id"],"type":"CANDIDATE","component":"IDENTITY","junction":null}'::jsonb;
 WHEN 'gov_repo.discovery_evidence'::regclass THEN RETURN '{"pk":["organisation_id","evidence_id"],"type":"EVIDENCE","component":"EVIDENCE","junction":null}'::jsonb;
 WHEN 'gov_repo.source_assertions'::regclass THEN RETURN '{"pk":["organisation_id","assertion_id"],"type":"ASSERTION","component":"EVIDENCE","junction":null}'::jsonb;
 WHEN 'gov_repo.source_assertion_evidence'::regclass THEN RETURN '{"pk":["organisation_id","assertion_id","evidence_id"],"type":"JUNCTION","component":"EVIDENCE","junction":["ASSERTION_EVIDENCE","assertion_id",null,"evidence_id","source_assertions","ASSERTION","discovery_evidence","EVIDENCE"]}'::jsonb;
 WHEN 'gov_repo.canonical_objects'::regclass THEN RETURN '{"pk":["canonical_object_id"],"type":"OBJECT","component":"IDENTITY","junction":null}'::jsonb;
 WHEN 'gov_repo.canonical_relationships'::regclass THEN RETURN '{"pk":["relationship_id"],"type":"RELATIONSHIP","component":"IDENTITY","junction":null}'::jsonb;
 WHEN 'gov_repo.canonical_normalized_object_mappings'::regclass THEN RETURN '{"pk":["mapping_id"],"type":"MAPPING","component":"IDENTITY","junction":null}'::jsonb;
 WHEN 'gov_repo.materialization_operations'::regclass THEN RETURN '{"pk":["materialization_operation_id"],"type":"MATERIALIZATION_OPERATION","component":"RECONCILIATION","junction":null}'::jsonb;
 WHEN 'gov_repo.outbox_events'::regclass THEN RETURN '{"pk":["outbox_event_id"],"type":"OUTBOX_EVENT","component":"RECONCILIATION","junction":null}'::jsonb;
 WHEN 'gov_repo.reconciliation_decisions'::regclass THEN RETURN '{"pk":["decision_id"],"type":"DECISION","component":"RECONCILIATION","junction":null}'::jsonb;
 WHEN 'gov_repo.reconciliation_decision_assertions'::regclass THEN RETURN '{"pk":["decision_id","assertion_id"],"type":"JUNCTION","component":"RECONCILIATION","junction":["DECISION_ASSERTION","decision_id",null,"assertion_id","reconciliation_decisions","DECISION","source_assertions","ASSERTION"]}'::jsonb;
 WHEN 'gov_repo.reconciliation_decision_evidence'::regclass THEN RETURN '{"pk":["decision_id","evidence_id"],"type":"JUNCTION","component":"RECONCILIATION","junction":["DECISION_EVIDENCE","decision_id",null,"evidence_id","reconciliation_decisions","DECISION","discovery_evidence","EVIDENCE"]}'::jsonb;
 WHEN 'gov_repo.reconciliation_decision_merge_members'::regclass THEN RETURN '{"pk":["decision_id","candidate_id"],"type":"JUNCTION","component":"RECONCILIATION","junction":["MERGE_CANDIDATE","decision_id",null,"candidate_id","reconciliation_decisions","DECISION","discovery_candidates","CANDIDATE"]}'::jsonb;
 WHEN 'gov_repo.reconciliation_invocations'::regclass THEN RETURN '{"pk":["invocation_id"],"type":"INVOCATION","component":"RECONCILIATION","junction":null}'::jsonb;
 WHEN 'gov_repo.authorization_decisions'::regclass THEN RETURN '{"pk":["authorization_decision_id"],"type":"AUTHORIZATION","component":"RECONCILIATION","junction":null}'::jsonb;
 WHEN 'gov_repo.review_subjects'::regclass THEN RETURN '{"pk":["review_subject_id"],"type":"REVIEW","component":"RECONCILIATION","junction":null}'::jsonb;
 WHEN 'gov_repo.agent_version_technical_profiles'::regclass THEN RETURN '{"pk":["organisation_id","canonical_object_id"],"type":"PROFILE","component":"PROFILE","junction":null}'::jsonb;
 WHEN 'gov_repo.agent_version_technical_profile_proposals'::regclass THEN RETURN '{"pk":["organisation_id","proposal_id"],"type":"PROPOSAL","component":"PROFILE","junction":null}'::jsonb;
 WHEN 'gov_repo.agent_version_technical_profile_proposal_field_assertions'::regclass THEN RETURN '{"pk":["organisation_id","proposal_id","field_name","assertion_id"],"type":"JUNCTION","component":"PROFILE","junction":["PROPOSAL_ASSERTION","proposal_id","field_name","assertion_id","agent_version_technical_profile_proposals","PROPOSAL","source_assertions","ASSERTION"]}'::jsonb;
 WHEN 'gov_repo.agent_version_technical_profile_proposal_field_evidence'::regclass THEN RETURN '{"pk":["organisation_id","proposal_id","field_name","evidence_id"],"type":"JUNCTION","component":"PROFILE","junction":["PROPOSAL_EVIDENCE","proposal_id","field_name","evidence_id","agent_version_technical_profile_proposals","PROPOSAL","discovery_evidence","EVIDENCE"]}'::jsonb;
 WHEN 'gov_repo.agent_version_technical_profile_field_assertions'::regclass THEN RETURN '{"pk":["organisation_id","canonical_object_id","field_name","assertion_id"],"type":"JUNCTION","component":"PROFILE","junction":["PROFILE_ASSERTION","canonical_object_id","field_name","assertion_id","agent_version_technical_profiles","PROFILE","source_assertions","ASSERTION"]}'::jsonb;
 WHEN 'gov_repo.agent_version_technical_profile_field_evidence'::regclass THEN RETURN '{"pk":["organisation_id","canonical_object_id","field_name","evidence_id"],"type":"JUNCTION","component":"PROFILE","junction":["PROFILE_EVIDENCE","canonical_object_id","field_name","evidence_id","agent_version_technical_profiles","PROFILE","discovery_evidence","EVIDENCE"]}'::jsonb;
 WHEN 'gov_repo.agent_version_technical_profile_materializations'::regclass THEN RETURN '{"pk":["organisation_id","materialization_id"],"type":"APPLICATION","component":"PROFILE","junction":null}'::jsonb;
 ELSE RAISE EXCEPTION 'HUB_RM_SOURCE_NOT_ADMITTED' USING ERRCODE='42501'; END CASE; END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_source_metadata_v1(p_table regclass) IS 'Closed inventory of 24 S3C sources: exact primary keys, projection record types, components and junction identities. Rejects all other relations; no application entry point.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_source_metadata_v1(p_table regclass) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_source_pk_v1(p_table regclass,p_row jsonb) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
DECLARE v_pk jsonb; BEGIN
 SELECT jsonb_object_agg(k,p_row->k) INTO v_pk FROM jsonb_array_elements_text(gov_repo.hub_rm_source_metadata_v1(p_table)->'pk') k;
 RETURN v_pk; END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_source_pk_v1(p_table regclass,p_row jsonb) IS 'Extracts the exact source primary-key tuple, retaining each column name and value; no reference or timestamp is added to that tuple.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_source_pk_v1(p_table regclass,p_row jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_check_source_v1(p_table regclass,p_row jsonb) RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
DECLARE v_org uuid; BEGIN
 v_org:=(p_row->>'organisation_id')::uuid;
 PERFORM gov_repo.hub_rm_source_metadata_v1(p_table);
 CASE p_table WHEN 'gov_repo.acquisition_runs'::regclass THEN

NULL;
WHEN 'gov_repo.discovery_candidates'::regclass THEN
IF p_row->>'acquisition_run_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.acquisition_runs r WHERE r.organisation_id=v_org AND r.run_id=p_row->>'acquisition_run_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING discovery_candidates.acquisition_run_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.discovery_evidence'::regclass THEN

NULL;
WHEN 'gov_repo.source_assertions'::regclass THEN
IF p_row->>'run_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.acquisition_runs r WHERE r.organisation_id=v_org AND r.run_id=p_row->>'run_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING source_assertions.run_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.source_assertion_evidence'::regclass THEN
IF p_row->>'assertion_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.source_assertions r WHERE r.organisation_id=v_org AND r.assertion_id=p_row->>'assertion_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING source_assertion_evidence.assertion_id' USING ERRCODE='23503'; END IF;
IF p_row->>'evidence_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.discovery_evidence r WHERE r.organisation_id=v_org AND r.evidence_id=p_row->>'evidence_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING source_assertion_evidence.evidence_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.canonical_objects'::regclass THEN
IF p_row->>'created_by_decision_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.reconciliation_decisions r WHERE r.organisation_id=v_org AND r.decision_id=p_row->>'created_by_decision_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING canonical_objects.created_by_decision_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.canonical_relationships'::regclass THEN
IF p_row->>'created_by_decision_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.reconciliation_decisions r WHERE r.organisation_id=v_org AND r.decision_id=p_row->>'created_by_decision_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING canonical_relationships.created_by_decision_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.canonical_normalized_object_mappings'::regclass THEN
IF p_row->>'canonical_object_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.canonical_objects r WHERE r.organisation_id=v_org AND r.canonical_object_id=p_row->>'canonical_object_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING canonical_normalized_object_mappings.canonical_object_id' USING ERRCODE='23503'; END IF;
IF p_row->>'created_by_decision_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.reconciliation_decisions r WHERE r.organisation_id=v_org AND r.decision_id=p_row->>'created_by_decision_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING canonical_normalized_object_mappings.created_by_decision_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.materialization_operations'::regclass THEN

NULL;
WHEN 'gov_repo.outbox_events'::regclass THEN

NULL;
WHEN 'gov_repo.reconciliation_decisions'::regclass THEN
IF p_row->>'subject_candidate_merge_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.reconciliation_decisions r WHERE r.organisation_id=v_org AND r.candidate_merge_id=p_row->>'subject_candidate_merge_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING reconciliation_decisions.subject_candidate_merge_id' USING ERRCODE='23503'; END IF;
IF p_row->>'subject_candidate_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.discovery_candidates r WHERE r.organisation_id=v_org AND r.candidate_id=p_row->>'subject_candidate_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING reconciliation_decisions.subject_candidate_id' USING ERRCODE='23503'; END IF;
IF p_row->>'relationship_candidate_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.discovery_candidates r WHERE r.organisation_id=v_org AND r.candidate_id=p_row->>'relationship_candidate_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING reconciliation_decisions.relationship_candidate_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.reconciliation_decision_assertions'::regclass THEN
IF p_row->>'decision_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.reconciliation_decisions r WHERE r.organisation_id=v_org AND r.decision_id=p_row->>'decision_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING reconciliation_decision_assertions.decision_id' USING ERRCODE='23503'; END IF;
IF p_row->>'assertion_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.source_assertions r WHERE r.organisation_id=v_org AND r.assertion_id=p_row->>'assertion_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING reconciliation_decision_assertions.assertion_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.reconciliation_decision_evidence'::regclass THEN
IF p_row->>'decision_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.reconciliation_decisions r WHERE r.organisation_id=v_org AND r.decision_id=p_row->>'decision_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING reconciliation_decision_evidence.decision_id' USING ERRCODE='23503'; END IF;
IF p_row->>'evidence_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.discovery_evidence r WHERE r.organisation_id=v_org AND r.evidence_id=p_row->>'evidence_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING reconciliation_decision_evidence.evidence_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.reconciliation_decision_merge_members'::regclass THEN
IF p_row->>'decision_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.reconciliation_decisions r WHERE r.organisation_id=v_org AND r.decision_id=p_row->>'decision_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING reconciliation_decision_merge_members.decision_id' USING ERRCODE='23503'; END IF;
IF p_row->>'candidate_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.discovery_candidates r WHERE r.organisation_id=v_org AND r.candidate_id=p_row->>'candidate_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING reconciliation_decision_merge_members.candidate_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.reconciliation_invocations'::regclass THEN
IF p_row->>'reconciliation_decision_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.reconciliation_decisions r WHERE r.organisation_id=v_org AND r.decision_id=p_row->>'reconciliation_decision_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING reconciliation_invocations.reconciliation_decision_id' USING ERRCODE='23503'; END IF;
IF p_row->>'authorization_decision_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.authorization_decisions r WHERE r.organisation_id=v_org AND r.authorization_decision_id=p_row->>'authorization_decision_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING reconciliation_invocations.authorization_decision_id' USING ERRCODE='23503'; END IF;
IF p_row->>'review_subject_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.review_subjects r WHERE r.organisation_id=v_org AND r.review_subject_id=p_row->>'review_subject_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING reconciliation_invocations.review_subject_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.authorization_decisions'::regclass THEN

NULL;
WHEN 'gov_repo.review_subjects'::regclass THEN

NULL;
WHEN 'gov_repo.agent_version_technical_profiles'::regclass THEN
IF p_row->>'canonical_object_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.canonical_objects r WHERE r.organisation_id=v_org AND r.canonical_object_id=p_row->>'canonical_object_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profiles.canonical_object_id' USING ERRCODE='23503'; END IF;
IF p_row->>'source_proposal_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.agent_version_technical_profile_proposals r WHERE r.organisation_id=v_org AND r.proposal_id=p_row->>'source_proposal_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profiles.source_proposal_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.agent_version_technical_profile_proposals'::regclass THEN
IF p_row->>'agent_version_candidate_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.discovery_candidates r WHERE r.organisation_id=v_org AND r.candidate_id=p_row->>'agent_version_candidate_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profile_proposals.agent_version_candidate_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.agent_version_technical_profile_proposal_field_assertions'::regclass THEN
IF p_row->>'proposal_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.agent_version_technical_profile_proposals r WHERE r.organisation_id=v_org AND r.proposal_id=p_row->>'proposal_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profile_proposal_field_assertions.proposal_id' USING ERRCODE='23503'; END IF;
IF p_row->>'assertion_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.source_assertions r WHERE r.organisation_id=v_org AND r.assertion_id=p_row->>'assertion_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profile_proposal_field_assertions.assertion_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.agent_version_technical_profile_proposal_field_evidence'::regclass THEN
IF p_row->>'proposal_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.agent_version_technical_profile_proposals r WHERE r.organisation_id=v_org AND r.proposal_id=p_row->>'proposal_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profile_proposal_field_evidence.proposal_id' USING ERRCODE='23503'; END IF;
IF p_row->>'evidence_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.discovery_evidence r WHERE r.organisation_id=v_org AND r.evidence_id=p_row->>'evidence_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profile_proposal_field_evidence.evidence_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.agent_version_technical_profile_field_assertions'::regclass THEN
IF p_row->>'canonical_object_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.agent_version_technical_profiles r WHERE r.organisation_id=v_org AND r.canonical_object_id=p_row->>'canonical_object_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profile_field_assertions.canonical_object_id' USING ERRCODE='23503'; END IF;
IF p_row->>'assertion_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.source_assertions r WHERE r.organisation_id=v_org AND r.assertion_id=p_row->>'assertion_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profile_field_assertions.assertion_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.agent_version_technical_profile_field_evidence'::regclass THEN
IF p_row->>'canonical_object_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.agent_version_technical_profiles r WHERE r.organisation_id=v_org AND r.canonical_object_id=p_row->>'canonical_object_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profile_field_evidence.canonical_object_id' USING ERRCODE='23503'; END IF;
IF p_row->>'evidence_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.discovery_evidence r WHERE r.organisation_id=v_org AND r.evidence_id=p_row->>'evidence_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profile_field_evidence.evidence_id' USING ERRCODE='23503'; END IF;
NULL;
WHEN 'gov_repo.agent_version_technical_profile_materializations'::regclass THEN
IF p_row->>'canonical_object_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.agent_version_technical_profiles r WHERE r.organisation_id=v_org AND r.canonical_object_id=p_row->>'canonical_object_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profile_materializations.canonical_object_id' USING ERRCODE='23503'; END IF;
IF p_row->>'proposal_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM gov_repo.agent_version_technical_profile_proposals r WHERE r.organisation_id=v_org AND r.proposal_id=p_row->>'proposal_id') THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING agent_version_technical_profile_materializations.proposal_id' USING ERRCODE='23503'; END IF;
NULL; ELSE RAISE EXCEPTION 'HUB_RM_SOURCE_NOT_ADMITTED' USING ERRCODE='42501'; END CASE;
 IF p_table='gov_repo.authorization_decisions'::regclass AND p_row->>'result'='ALLOW' AND p_row->>'subject_candidate_id' IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM gov_repo.discovery_candidates c WHERE c.organisation_id=v_org AND c.candidate_id=p_row->>'subject_candidate_id') THEN
  RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING authorization subject' USING ERRCODE='23503'; END IF;
 IF p_table='gov_repo.review_subjects'::regclass AND EXISTS(
  SELECT 1 FROM gov_repo.reconciliation_invocations i JOIN gov_repo.reconciliation_decisions d
   ON d.organisation_id=i.organisation_id AND d.decision_id=i.reconciliation_decision_id
  LEFT JOIN gov_repo.discovery_candidates c ON c.organisation_id=d.organisation_id AND c.candidate_id=coalesce(d.subject_candidate_id,d.relationship_candidate_id)
   AND c.finding_id=p_row->>'finding_id' AND c.candidate_kind=p_row->>'candidate_kind'
   AND c.source_connection_id=p_row->>'source_connection_id' AND c.source_external_type=p_row->>'source_external_type' AND c.source_external_id=p_row->>'source_external_id'
  WHERE i.organisation_id=v_org AND i.review_subject_id=p_row->>'review_subject_id'
   AND coalesce(d.subject_candidate_id,d.relationship_candidate_id) IS NOT NULL AND c.candidate_id IS NULL
 ) THEN RAISE EXCEPTION 'HUB_RM_SOURCE_REFERENCE_BINDING review finding' USING ERRCODE='23503'; END IF;
 IF p_table='gov_repo.canonical_relationships'::regclass AND NOT EXISTS(
  SELECT 1 FROM gov_repo.reconciliation_decisions d
  WHERE d.organisation_id=v_org AND d.decision_id=p_row->>'created_by_decision_id'
   AND d.family='RELATIONSHIP' AND d.outcome='CREATE_NEW' AND d.relationship_type_code=p_row->>'relationship_type'
 ) THEN RAISE EXCEPTION 'HUB_RM_SOURCE_TYPED_REFERENCE relationship decision' USING ERRCODE='23514'; END IF;
END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_check_source_v1(p_table regclass,p_row jsonb) IS 'Write-time binding guard: every non-NULL source reference establishing an admission edge must exist in the same organisation; ALLOW authorization subjects and candidate-bound review findings stay same-tenant, and a relationship creation reference remains typed. Rejects rather than silently omitting invalid edges, including privileged replica-mode fixture injections. Does not evaluate temporal admission or promote UNKNOWN sources.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_check_source_v1(p_table regclass,p_row jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_next_v1(p_org uuid,p_count bigint) RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
DECLARE v_end bigint; BEGIN
 IF p_count<1 THEN RAISE EXCEPTION 'HUB_RM_POSITIVE_ALLOCATION_REQUIRED' USING ERRCODE='23514'; END IF;
 INSERT INTO gov_repo.hub_rm_ledger_head(organisation_id,last_seq) VALUES(p_org,0) ON CONFLICT DO NOTHING;
 UPDATE gov_repo.hub_rm_ledger_head SET last_seq=last_seq+p_count WHERE organisation_id=p_org RETURNING last_seq INTO v_end;
 RETURN v_end; END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_next_v1(p_org uuid,p_count bigint) IS 'Private projection allocator: initializes the organisation control head, locks its row and advances last_seq positively. LIVE invokes this only in deferred source-trigger execution; the lock lasts through commit, not the governed transaction body.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_next_v1(p_org uuid,p_count bigint) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_control_guard_v1() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
DECLARE v_context text; BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'HUB_RM_CONTROL_DELETE_FORBIDDEN' USING ERRCODE='55000'; END IF;
 IF (to_jsonb(NEW)-'last_seq') IS DISTINCT FROM (to_jsonb(OLD)-'last_seq') OR NEW.last_seq<=OLD.last_seq THEN RAISE EXCEPTION 'HUB_RM_MONOTONIC_COUNTER_REQUIRED' USING ERRCODE='23514'; END IF;
 GET DIAGNOSTICS v_context=PG_CONTEXT;
 IF current_user<>'postgres' OR position('hub_rm_next_v1(' in v_context)=0 THEN RAISE EXCEPTION 'HUB_RM_PRIVATE_PROJECTION_REQUIRED' USING ERRCODE='42501'; END IF;
 RETURN NEW; END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_control_guard_v1() IS 'DEC-TA-003-RM1A-LEDGER-HEAD guard: only a positive last_seq increment through the private allocator is accepted; other column changes, DELETE and TRUNCATE fail. Application roles have no DML grant.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_control_guard_v1() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_append_only_guard_v1() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
BEGIN RAISE EXCEPTION 'HUB_RM_APPEND_ONLY' USING ERRCODE='55000'; END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_append_only_guard_v1() IS 'Rejects UPDATE, DELETE and TRUNCATE of Hub projection evidence. Also rejects source DELETE after the completed 24-source inventory located no product DELETE workflow.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_append_only_guard_v1() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_prepare_batch_v1() RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
DECLARE v_obj record; v_col record; v_idx record; v_con record; v_count integer; BEGIN
 IF to_regclass('pg_temp.hub_rm_events') IS NULL THEN
 CREATE TEMP SEQUENCE hub_rm_stage_seq;
CREATE TEMP TABLE hub_rm_events(event_seq bigint NOT NULL,organisation_id uuid NOT NULL,source_table regclass NOT NULL,source_row jsonb NOT NULL,operation text NOT NULL) ON COMMIT DELETE ROWS;
CREATE INDEX hub_rm_events_org_idx ON pg_temp.hub_rm_events(organisation_id,event_seq);
CREATE TEMP TABLE hub_rm_locked_heads(organisation_id uuid PRIMARY KEY) ON COMMIT DELETE ROWS;
CREATE TEMP TABLE hub_rm_stage_node(LIKE gov_repo.hub_rm_node INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DELETE ROWS;
CREATE TEMP VIEW hub_rm_work_node AS SELECT * FROM gov_repo.hub_rm_node UNION ALL SELECT * FROM pg_temp.hub_rm_stage_node;
CREATE TEMP TABLE hub_rm_stage_edge(LIKE gov_repo.hub_rm_edge INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DELETE ROWS;
CREATE TEMP VIEW hub_rm_work_edge AS SELECT * FROM gov_repo.hub_rm_edge UNION ALL SELECT * FROM pg_temp.hub_rm_stage_edge;
CREATE TEMP TABLE hub_rm_stage_member(LIKE gov_repo.hub_rm_subject_member INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DELETE ROWS;
CREATE TEMP VIEW hub_rm_work_member AS SELECT * FROM gov_repo.hub_rm_subject_member UNION ALL SELECT * FROM pg_temp.hub_rm_stage_member;
REVOKE ALL ON TABLE pg_temp.hub_rm_events FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE pg_temp.hub_rm_events IS 'Private backend-local projection batch control hub_rm_events; never evidence, no application ACL, discarded with the session and emptied atomically at commit.';
REVOKE ALL ON TABLE pg_temp.hub_rm_stage_node FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE pg_temp.hub_rm_stage_node IS 'Private backend-local projection batch control hub_rm_stage_node; never evidence, no application ACL, discarded with the session and emptied atomically at commit.';
REVOKE ALL ON TABLE pg_temp.hub_rm_stage_edge FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE pg_temp.hub_rm_stage_edge IS 'Private backend-local projection batch control hub_rm_stage_edge; never evidence, no application ACL, discarded with the session and emptied atomically at commit.';
REVOKE ALL ON TABLE pg_temp.hub_rm_stage_member FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE pg_temp.hub_rm_stage_member IS 'Private backend-local projection batch control hub_rm_stage_member; never evidence, no application ACL, discarded with the session and emptied atomically at commit.';
REVOKE ALL ON SEQUENCE pg_temp.hub_rm_stage_seq FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON SEQUENCE pg_temp.hub_rm_stage_seq IS 'Private backend-local projection batch control hub_rm_stage_seq; never evidence, no application ACL, discarded with the session and emptied atomically at commit.';
REVOKE ALL ON TABLE pg_temp.hub_rm_work_node FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON VIEW pg_temp.hub_rm_work_node IS 'Private backend-local projection batch control hub_rm_work_node; never evidence, no application ACL, discarded with the session and emptied atomically at commit.';
REVOKE ALL ON TABLE pg_temp.hub_rm_work_edge FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON VIEW pg_temp.hub_rm_work_edge IS 'Private backend-local projection batch control hub_rm_work_edge; never evidence, no application ACL, discarded with the session and emptied atomically at commit.';
REVOKE ALL ON TABLE pg_temp.hub_rm_work_member FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON VIEW pg_temp.hub_rm_work_member IS 'Private backend-local projection batch control hub_rm_work_member; never evidence, no application ACL, discarded with the session and emptied atomically at commit.';
REVOKE ALL ON TABLE pg_temp.hub_rm_locked_heads FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE pg_temp.hub_rm_locked_heads IS 'Private backend-local projection batch control hub_rm_locked_heads; never evidence, no application ACL, discarded with the session and emptied atomically at commit.';
COMMENT ON INDEX pg_temp.hub_rm_events_org_idx IS 'Private event ordering by organisation and arrival within one commit batch; never locks a durable ledger head during the source body.';
FOR v_obj IN SELECT c.oid,c.relname,c.relkind FROM pg_class c WHERE c.oid IN (to_regclass('pg_temp.hub_rm_events'),to_regclass('pg_temp.hub_rm_stage_node'),to_regclass('pg_temp.hub_rm_stage_edge'),to_regclass('pg_temp.hub_rm_stage_member'),to_regclass('pg_temp.hub_rm_stage_seq'),to_regclass('pg_temp.hub_rm_work_node'),to_regclass('pg_temp.hub_rm_work_edge'),to_regclass('pg_temp.hub_rm_work_member'),to_regclass('pg_temp.hub_rm_locked_heads')) LOOP
 FOR v_col IN SELECT attname FROM pg_attribute WHERE attrelid=v_obj.oid AND attnum>0 AND NOT attisdropped AND v_obj.relkind<>'S' LOOP
  EXECUTE format('COMMENT ON COLUMN pg_temp.%I.%I IS %L',v_obj.relname,v_col.attname,'Private batch control copy of '||v_col.attname||'; same glossary as the durable source/model coordinate, never evidence.');
 END LOOP;
 FOR v_idx IN SELECT indexrelid::regclass FROM pg_index WHERE indrelid=v_obj.oid LOOP
  EXECUTE format('COMMENT ON INDEX %s IS %L',v_idx.indexrelid,'Private indexed batch identity and lookup; mirrors the durable model key and avoids buffer scans.');
 END LOOP;
 FOR v_con IN SELECT conname FROM pg_constraint WHERE conrelid=v_obj.oid LOOP
  EXECUTE format('COMMENT ON CONSTRAINT %I ON pg_temp.%I IS %L',v_con.conname,v_obj.relname,'Private batch copy of the durable model identity/receipt rule; final evidence is written with real FKs.');
 END LOOP;
END LOOP;
 END IF;
 SELECT count(*) INTO v_count FROM pg_class c WHERE c.oid IN (to_regclass('pg_temp.hub_rm_events'),to_regclass('pg_temp.hub_rm_stage_node'),to_regclass('pg_temp.hub_rm_stage_edge'),to_regclass('pg_temp.hub_rm_stage_member'),to_regclass('pg_temp.hub_rm_stage_seq'),to_regclass('pg_temp.hub_rm_work_node'),to_regclass('pg_temp.hub_rm_work_edge'),to_regclass('pg_temp.hub_rm_work_member'),to_regclass('pg_temp.hub_rm_locked_heads'))
  AND c.relnamespace=pg_my_temp_schema() AND c.relowner='postgres'::regrole
  AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(c.relacl,acldefault(CASE WHEN c.relkind='S' THEN 's'::"char" ELSE 'r'::"char" END,c.relowner))) a WHERE a.grantee<>'postgres'::regrole);
 IF v_count<>9 THEN RAISE EXCEPTION 'HUB_RM_PRIVATE_BATCH_REQUIRED' USING ERRCODE='42501'; END IF;
END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_prepare_batch_v1() IS 'Creates or validates postgres-owned backend-local private buffers. Fully qualified access only after owner and ACL validation rejects application-planted temporary objects. Buffers are control, not a fifth durable model table; source body takes no head lock.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_prepare_batch_v1() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_stage_next_v1(p_org uuid) RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
BEGIN
 RETURN coalesce((SELECT last_seq FROM gov_repo.hub_rm_ledger_head WHERE organisation_id=p_org),0)+nextval('pg_temp.hub_rm_stage_seq'::regclass);
END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_stage_next_v1(p_org uuid) IS 'Private constant-cost provisional batch ordinal. Does not UPDATE or lock the head; final compact organisation coordinates are assigned once by row_number during deferred batch append.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_stage_next_v1(p_org uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_current_key_v1(p_org uuid,p_table regclass,p_pk jsonb) RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
DECLARE v_key text; BEGIN
 SELECT node_key INTO v_key FROM pg_temp.hub_rm_work_node WHERE organisation_id=p_org AND source_table=p_table AND source_pk=p_pk ORDER BY ledger_seq DESC LIMIT 1;
 RETURN v_key; END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_current_key_v1(p_org uuid,p_table regclass,p_pk jsonb) IS 'Indexed exact-source lookup of the latest projection node version in one organisation; historical versions remain immutable.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_current_key_v1(p_org uuid,p_table regclass,p_pk jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_source_links_v1(p_table regclass,p_row jsonb) RETURNS TABLE(organisation_id uuid,parent_table regclass,parent_pk jsonb,child_table regclass,child_pk jsonb,edge_kind text,valid_from timestamptz,valid_to timestamptz,decided_at timestamptz,source_recorded_at timestamptz,source_created_at timestamptz,source_updated_at timestamptz,source_observed_at timestamptz,source_captured_at timestamptz,source_started_at timestamptz,source_completed_at timestamptz,source_requested_at timestamptz,source_evaluated_at timestamptz,source_applied_at timestamptz) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
BEGIN CASE p_table
 WHEN 'gov_repo.acquisition_runs'::regclass THEN RETURN;
 WHEN 'gov_repo.discovery_candidates'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.discovery_candidates'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'candidate_id',x.candidate_id) AS parent_pk,'gov_repo.acquisition_runs'::regclass AS child_table,jsonb_build_object('run_id',r.run_id) AS child_pk,'CANDIDATE_RUN'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.discovery_candidates,p_row) x JOIN gov_repo.acquisition_runs r ON r.organisation_id=x.organisation_id AND r.run_id=x.acquisition_run_id;
 WHEN 'gov_repo.discovery_evidence'::regclass THEN RETURN;
 WHEN 'gov_repo.source_assertions'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.source_assertions'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'assertion_id',x.assertion_id) AS parent_pk,'gov_repo.acquisition_runs'::regclass AS child_table,jsonb_build_object('run_id',r.run_id) AS child_pk,'ASSERTION_RUN'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.recorded_at,x.created_at,NULL::timestamptz,x.observed_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.source_assertions,p_row) x JOIN gov_repo.acquisition_runs r ON r.organisation_id=x.organisation_id AND r.run_id=x.run_id;
 WHEN 'gov_repo.source_assertion_evidence'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.source_assertions'::regclass AS parent_table,jsonb_build_object('organisation_id',r.organisation_id,'assertion_id',r.assertion_id) AS parent_pk,'gov_repo.source_assertion_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'assertion_id',x.assertion_id,'evidence_id',x.evidence_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.source_assertion_evidence,p_row) x JOIN gov_repo.source_assertions r ON r.organisation_id=x.organisation_id AND r.assertion_id=x.assertion_id
 UNION
SELECT x.organisation_id,'gov_repo.source_assertion_evidence'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'assertion_id',x.assertion_id,'evidence_id',x.evidence_id) AS parent_pk,'gov_repo.discovery_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'evidence_id',r.evidence_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.source_assertion_evidence,p_row) x JOIN gov_repo.discovery_evidence r ON r.organisation_id=x.organisation_id AND r.evidence_id=x.evidence_id;
 WHEN 'gov_repo.canonical_objects'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.canonical_objects'::regclass AS parent_table,jsonb_build_object('canonical_object_id',x.canonical_object_id) AS parent_pk,'gov_repo.reconciliation_decisions'::regclass AS child_table,jsonb_build_object('decision_id',r.decision_id) AS child_pk,'CREATING_DECISION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.canonical_objects,p_row) x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.created_by_decision_id;
 WHEN 'gov_repo.canonical_relationships'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.canonical_relationships'::regclass AS parent_table,jsonb_build_object('relationship_id',x.relationship_id) AS parent_pk,'gov_repo.reconciliation_decisions'::regclass AS child_table,jsonb_build_object('decision_id',r.decision_id) AS child_pk,'CREATING_DECISION'::text AS edge_kind,x.valid_from,x.valid_to,NULL::timestamptz,x.recorded_at,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.canonical_relationships,p_row) x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.created_by_decision_id;
 WHEN 'gov_repo.canonical_normalized_object_mappings'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.canonical_objects'::regclass AS parent_table,jsonb_build_object('canonical_object_id',r.canonical_object_id) AS parent_pk,'gov_repo.canonical_normalized_object_mappings'::regclass AS child_table,jsonb_build_object('mapping_id',x.mapping_id) AS child_pk,'OBJECT_MAPPING'::text AS edge_kind,x.valid_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.canonical_normalized_object_mappings,p_row) x JOIN gov_repo.canonical_objects r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id
 UNION
SELECT x.organisation_id,'gov_repo.canonical_normalized_object_mappings'::regclass AS parent_table,jsonb_build_object('mapping_id',x.mapping_id) AS parent_pk,'gov_repo.reconciliation_decisions'::regclass AS child_table,jsonb_build_object('decision_id',r.decision_id) AS child_pk,'CREATING_DECISION'::text AS edge_kind,x.valid_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.canonical_normalized_object_mappings,p_row) x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.created_by_decision_id;
 WHEN 'gov_repo.materialization_operations'::regclass THEN RETURN;
 WHEN 'gov_repo.outbox_events'::regclass THEN RETURN;
 WHEN 'gov_repo.reconciliation_decisions'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',x.decision_id) AS parent_pk,'gov_repo.reconciliation_decisions'::regclass AS child_table,jsonb_build_object('decision_id',r.decision_id) AS child_pk,'MERGE_DECISION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,x.decided_at,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.reconciliation_decisions,p_row) x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.candidate_merge_id=x.subject_candidate_merge_id
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',x.decision_id) AS parent_pk,'gov_repo.discovery_candidates'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'candidate_id',r.candidate_id) AS child_pk,'DECISION_CANDIDATE'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,x.decided_at,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.reconciliation_decisions,p_row) x JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.subject_candidate_id
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',x.decision_id) AS parent_pk,'gov_repo.discovery_candidates'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'candidate_id',r.candidate_id) AS child_pk,'DECISION_CANDIDATE'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,x.decided_at,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.reconciliation_decisions,p_row) x JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.relationship_candidate_id;
 WHEN 'gov_repo.reconciliation_decision_assertions'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',r.decision_id) AS parent_pk,'gov_repo.reconciliation_decision_assertions'::regclass AS child_table,jsonb_build_object('decision_id',x.decision_id,'assertion_id',x.assertion_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.reconciliation_decision_assertions,p_row) x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.decision_id
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decision_assertions'::regclass AS parent_table,jsonb_build_object('decision_id',x.decision_id,'assertion_id',x.assertion_id) AS parent_pk,'gov_repo.source_assertions'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'assertion_id',r.assertion_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.reconciliation_decision_assertions,p_row) x JOIN gov_repo.source_assertions r ON r.organisation_id=x.organisation_id AND r.assertion_id=x.assertion_id;
 WHEN 'gov_repo.reconciliation_decision_evidence'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',r.decision_id) AS parent_pk,'gov_repo.reconciliation_decision_evidence'::regclass AS child_table,jsonb_build_object('decision_id',x.decision_id,'evidence_id',x.evidence_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.reconciliation_decision_evidence,p_row) x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.decision_id
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decision_evidence'::regclass AS parent_table,jsonb_build_object('decision_id',x.decision_id,'evidence_id',x.evidence_id) AS parent_pk,'gov_repo.discovery_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'evidence_id',r.evidence_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.reconciliation_decision_evidence,p_row) x JOIN gov_repo.discovery_evidence r ON r.organisation_id=x.organisation_id AND r.evidence_id=x.evidence_id;
 WHEN 'gov_repo.reconciliation_decision_merge_members'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',r.decision_id) AS parent_pk,'gov_repo.reconciliation_decision_merge_members'::regclass AS child_table,jsonb_build_object('decision_id',x.decision_id,'candidate_id',x.candidate_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.reconciliation_decision_merge_members,p_row) x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.decision_id
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decision_merge_members'::regclass AS parent_table,jsonb_build_object('decision_id',x.decision_id,'candidate_id',x.candidate_id) AS parent_pk,'gov_repo.discovery_candidates'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'candidate_id',r.candidate_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.reconciliation_decision_merge_members,p_row) x JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.candidate_id;
 WHEN 'gov_repo.reconciliation_invocations'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',r.decision_id) AS parent_pk,'gov_repo.reconciliation_invocations'::regclass AS child_table,jsonb_build_object('invocation_id',x.invocation_id) AS child_pk,'DECISION_INVOCATION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.requested_at,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.reconciliation_invocations,p_row) x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.reconciliation_decision_id
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_invocations'::regclass AS parent_table,jsonb_build_object('invocation_id',x.invocation_id) AS parent_pk,'gov_repo.authorization_decisions'::regclass AS child_table,jsonb_build_object('authorization_decision_id',r.authorization_decision_id) AS child_pk,'INVOCATION_AUTHORIZATION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.requested_at,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.reconciliation_invocations,p_row) x JOIN gov_repo.authorization_decisions r ON r.organisation_id=x.organisation_id AND r.authorization_decision_id=x.authorization_decision_id
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_invocations'::regclass AS parent_table,jsonb_build_object('invocation_id',x.invocation_id) AS parent_pk,'gov_repo.review_subjects'::regclass AS child_table,jsonb_build_object('review_subject_id',r.review_subject_id) AS child_pk,'INVOCATION_REVIEW'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.requested_at,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.reconciliation_invocations,p_row) x JOIN gov_repo.review_subjects r ON r.organisation_id=x.organisation_id AND r.review_subject_id=x.review_subject_id;
 WHEN 'gov_repo.authorization_decisions'::regclass THEN RETURN;
 WHEN 'gov_repo.review_subjects'::regclass THEN RETURN;
 WHEN 'gov_repo.agent_version_technical_profiles'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.canonical_objects'::regclass AS parent_table,jsonb_build_object('canonical_object_id',r.canonical_object_id) AS parent_pk,'gov_repo.agent_version_technical_profiles'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id) AS child_pk,'OBJECT_PROFILE'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,x.updated_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profiles,p_row) x JOIN gov_repo.canonical_objects r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profiles'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id) AS parent_pk,'gov_repo.agent_version_technical_profile_proposals'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'proposal_id',r.proposal_id) AS child_pk,'PROFILE_PROPOSAL'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,x.updated_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profiles,p_row) x JOIN gov_repo.agent_version_technical_profile_proposals r ON r.organisation_id=x.organisation_id AND r.proposal_id=x.source_proposal_id;
 WHEN 'gov_repo.agent_version_technical_profile_proposals'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_proposals'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id) AS parent_pk,'gov_repo.discovery_candidates'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'candidate_id',r.candidate_id) AS child_pk,'PROPOSAL_CANDIDATE'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profile_proposals,p_row) x JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.agent_version_candidate_id;
 WHEN 'gov_repo.agent_version_technical_profile_proposal_field_assertions'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_proposals'::regclass AS parent_table,jsonb_build_object('organisation_id',r.organisation_id,'proposal_id',r.proposal_id) AS parent_pk,'gov_repo.agent_version_technical_profile_proposal_field_assertions'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id,'field_name',x.field_name,'assertion_id',x.assertion_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profile_proposal_field_assertions,p_row) x JOIN gov_repo.agent_version_technical_profile_proposals r ON r.organisation_id=x.organisation_id AND r.proposal_id=x.proposal_id
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_proposal_field_assertions'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id,'field_name',x.field_name,'assertion_id',x.assertion_id) AS parent_pk,'gov_repo.source_assertions'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'assertion_id',r.assertion_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profile_proposal_field_assertions,p_row) x JOIN gov_repo.source_assertions r ON r.organisation_id=x.organisation_id AND r.assertion_id=x.assertion_id;
 WHEN 'gov_repo.agent_version_technical_profile_proposal_field_evidence'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_proposals'::regclass AS parent_table,jsonb_build_object('organisation_id',r.organisation_id,'proposal_id',r.proposal_id) AS parent_pk,'gov_repo.agent_version_technical_profile_proposal_field_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id,'field_name',x.field_name,'evidence_id',x.evidence_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profile_proposal_field_evidence,p_row) x JOIN gov_repo.agent_version_technical_profile_proposals r ON r.organisation_id=x.organisation_id AND r.proposal_id=x.proposal_id
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_proposal_field_evidence'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id,'field_name',x.field_name,'evidence_id',x.evidence_id) AS parent_pk,'gov_repo.discovery_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'evidence_id',r.evidence_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profile_proposal_field_evidence,p_row) x JOIN gov_repo.discovery_evidence r ON r.organisation_id=x.organisation_id AND r.evidence_id=x.evidence_id;
 WHEN 'gov_repo.agent_version_technical_profile_field_assertions'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.agent_version_technical_profiles'::regclass AS parent_table,jsonb_build_object('organisation_id',r.organisation_id,'canonical_object_id',r.canonical_object_id) AS parent_pk,'gov_repo.agent_version_technical_profile_field_assertions'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id,'field_name',x.field_name,'assertion_id',x.assertion_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profile_field_assertions,p_row) x JOIN gov_repo.agent_version_technical_profiles r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_field_assertions'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id,'field_name',x.field_name,'assertion_id',x.assertion_id) AS parent_pk,'gov_repo.source_assertions'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'assertion_id',r.assertion_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profile_field_assertions,p_row) x JOIN gov_repo.source_assertions r ON r.organisation_id=x.organisation_id AND r.assertion_id=x.assertion_id;
 WHEN 'gov_repo.agent_version_technical_profile_field_evidence'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.agent_version_technical_profiles'::regclass AS parent_table,jsonb_build_object('organisation_id',r.organisation_id,'canonical_object_id',r.canonical_object_id) AS parent_pk,'gov_repo.agent_version_technical_profile_field_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id,'field_name',x.field_name,'evidence_id',x.evidence_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profile_field_evidence,p_row) x JOIN gov_repo.agent_version_technical_profiles r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_field_evidence'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id,'field_name',x.field_name,'evidence_id',x.evidence_id) AS parent_pk,'gov_repo.discovery_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'evidence_id',r.evidence_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profile_field_evidence,p_row) x JOIN gov_repo.discovery_evidence r ON r.organisation_id=x.organisation_id AND r.evidence_id=x.evidence_id;
 WHEN 'gov_repo.agent_version_technical_profile_materializations'::regclass THEN RETURN QUERY SELECT x.organisation_id,'gov_repo.agent_version_technical_profiles'::regclass AS parent_table,jsonb_build_object('organisation_id',r.organisation_id,'canonical_object_id',r.canonical_object_id) AS parent_pk,'gov_repo.agent_version_technical_profile_materializations'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'materialization_id',x.materialization_id) AS child_pk,'PROFILE_APPLICATION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.applied_at FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profile_materializations,p_row) x JOIN gov_repo.agent_version_technical_profiles r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_materializations'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'materialization_id',x.materialization_id) AS parent_pk,'gov_repo.agent_version_technical_profile_proposals'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'proposal_id',r.proposal_id) AS child_pk,'APPLICATION_PROPOSAL'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.applied_at FROM jsonb_populate_record(NULL::gov_repo.agent_version_technical_profile_materializations,p_row) x JOIN gov_repo.agent_version_technical_profile_proposals r ON r.organisation_id=x.organisation_id AND r.proposal_id=x.proposal_id;
 ELSE RAISE EXCEPTION 'HUB_RM_SOURCE_NOT_ADMITTED' USING ERRCODE='42501'; END CASE; END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_source_links_v1(p_table regclass,p_row jsonb) IS 'Projects the exact S3C admission_edges membership branches owned by one source row, using same-organisation equality joins. Every validity coordinate belongs to that establishing source; absent columns are NULL, never borrowed from endpoints.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_source_links_v1(p_table regclass,p_row jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_link_v1(p_org uuid,p_parent text,p_child text,p_kind text,p_times jsonb,p_basis text) RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_temp.hub_rm_work_edge WHERE organisation_id=p_org AND parent_key=p_parent AND child_key=p_child AND edge_kind=p_kind) THEN RETURN; END IF;
 INSERT INTO pg_temp.hub_rm_stage_edge VALUES(p_org,p_parent,p_child,p_kind,(p_times->>'valid_from')::timestamptz,(p_times->>'valid_to')::timestamptz,(p_times->>'decided_at')::timestamptz,(p_times->>'source_recorded_at')::timestamptz,(p_times->>'source_created_at')::timestamptz,(p_times->>'source_updated_at')::timestamptz,(p_times->>'source_observed_at')::timestamptz,(p_times->>'source_captured_at')::timestamptz,(p_times->>'source_started_at')::timestamptz,(p_times->>'source_completed_at')::timestamptz,(p_times->>'source_requested_at')::timestamptz,(p_times->>'source_evaluated_at')::timestamptz,(p_times->>'source_applied_at')::timestamptz,gov_repo.hub_rm_stage_next_v1(p_org),clock_timestamp(),p_basis);
 INSERT INTO pg_temp.hub_rm_stage_member
 SELECT p_org,m.subject_key,p_child,gov_repo.hub_rm_stage_next_v1(p_org) FROM pg_temp.hub_rm_work_member m
 LEFT JOIN pg_temp.hub_rm_work_member old ON old.organisation_id=p_org AND old.subject_key=m.subject_key AND old.node_key=p_child
 WHERE m.organisation_id=p_org AND m.node_key=p_parent AND old.node_key IS NULL;
END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_link_v1(p_org uuid,p_parent text,p_child text,p_kind text,p_times jsonb,p_basis text) IS 'Appends one exact same-organisation admission edge and immediate subject-membership supersets. Real endpoint foreign keys enforce graph integrity. No admission state is computed or persisted.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_link_v1(p_org uuid,p_parent text,p_child text,p_kind text,p_times jsonb,p_basis text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_members_v1(p_org uuid,p_key text) RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
DECLARE v_count bigint; v_start bigint; BEGIN
 WITH RECURSIVE members(subject_key,node_key) AS (
  SELECT subject_key,node_key FROM pg_temp.hub_rm_work_member WHERE organisation_id=p_org AND node_key=p_key
  UNION SELECT m.subject_key,e.child_key FROM members m JOIN pg_temp.hub_rm_work_edge e ON e.organisation_id=p_org AND e.parent_key=m.node_key
 ), missing AS MATERIALIZED (
  SELECT m.* FROM members m LEFT JOIN pg_temp.hub_rm_work_member old ON old.organisation_id=p_org AND old.subject_key=m.subject_key AND old.node_key=m.node_key WHERE old.node_key IS NULL
 ) INSERT INTO pg_temp.hub_rm_stage_member
 SELECT p_org,subject_key,node_key,gov_repo.hub_rm_stage_next_v1(p_org) FROM missing;
END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_members_v1(p_org uuid,p_key text) IS 'Maintains an append-only subject-membership superset along newly affected descendants. UNION is the visited set and terminates cycles; temporal graph filtering and admission remain read-time responsibilities under option B.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_members_v1(p_org uuid,p_key text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_ensure_v1(p_org uuid,p_table regclass,p_pk jsonb,p_basis text) RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
DECLARE v_key text; v_row jsonb; v_where text; BEGIN
 v_key:=gov_repo.hub_rm_current_key_v1(p_org,p_table,p_pk); IF v_key IS NOT NULL THEN RETURN v_key; END IF;
 SELECT string_agg(format('s.%I = k.%I',k,k),' AND ') INTO v_where FROM jsonb_array_elements_text(gov_repo.hub_rm_source_metadata_v1(p_table)->'pk') k;
 EXECUTE format('SELECT to_jsonb(s) FROM %s s CROSS JOIN jsonb_populate_record(NULL::%s,$1) k WHERE s.organisation_id=$2 AND %s',p_table,p_table,v_where) INTO v_row USING p_pk,p_org;
 IF v_row IS NULL THEN RAISE EXCEPTION 'HUB_RM_MISSING_SAME_TENANT_ENDPOINT' USING ERRCODE='23503'; END IF;
 RETURN gov_repo.hub_rm_append_source_v1(p_table,v_row,p_basis,'INSERT');
END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_ensure_v1(p_org uuid,p_table regclass,p_pk jsonb,p_basis text) IS 'Creates an endpoint version only when missing, by exact same-organisation source PK equality predicates from the closed inventory. Nodes are inserted before linking, so source arrival order and cycles do not create dangling references.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_ensure_v1(p_org uuid,p_table regclass,p_pk jsonb,p_basis text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_append_source_v1(p_table regclass,p_row jsonb,p_basis text,p_operation text) RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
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
 SELECT * INTO v_prev FROM pg_temp.hub_rm_work_node WHERE organisation_id=v_org AND source_table=p_table AND source_pk=v_pk ORDER BY ledger_seq DESC LIMIT 1;
 IF p_operation='UPDATE' AND v_prev.state_digest=encode(sha256(convert_to(p_row::text,'UTF8')),'hex') THEN RETURN v_prev.node_key; END IF;
 v_version:=coalesce(v_prev.record_version,0)+1; v_key:=v_base||':v'||v_version::text; v_seq:=gov_repo.hub_rm_stage_next_v1(v_org);
 INSERT INTO pg_temp.hub_rm_stage_node VALUES(v_org,v_key,v_meta->>'type',p_table,v_pk,v_version,v_meta->>'component',CASE p_table WHEN 'gov_repo.acquisition_runs'::regclass THEN (p_row->>'started_at')::timestamptz WHEN 'gov_repo.discovery_candidates'::regclass THEN (p_row->>'created_at')::timestamptz WHEN 'gov_repo.discovery_evidence'::regclass THEN (p_row->>'captured_at')::timestamptz WHEN 'gov_repo.source_assertions'::regclass THEN (p_row->>'observed_at')::timestamptz WHEN 'gov_repo.canonical_relationships'::regclass THEN (p_row->>'valid_from')::timestamptz WHEN 'gov_repo.canonical_normalized_object_mappings'::regclass THEN (p_row->>'valid_from')::timestamptz WHEN 'gov_repo.materialization_operations'::regclass THEN (p_row->>'applied_at')::timestamptz WHEN 'gov_repo.outbox_events'::regclass THEN (p_row->>'occurred_at')::timestamptz WHEN 'gov_repo.reconciliation_decisions'::regclass THEN (p_row->>'decided_at')::timestamptz WHEN 'gov_repo.reconciliation_invocations'::regclass THEN (p_row->>'requested_at')::timestamptz WHEN 'gov_repo.authorization_decisions'::regclass THEN (p_row->>'evaluated_at')::timestamptz WHEN 'gov_repo.review_subjects'::regclass THEN (p_row->>'detected_at')::timestamptz WHEN 'gov_repo.agent_version_technical_profiles'::regclass THEN (p_row->>'updated_at')::timestamptz WHEN 'gov_repo.agent_version_technical_profile_proposals'::regclass THEN (p_row->>'created_at')::timestamptz WHEN 'gov_repo.agent_version_technical_profile_materializations'::regclass THEN (p_row->>'applied_at')::timestamptz ELSE NULL::timestamptz END,
 (p_row->>'valid_from')::timestamptz,(p_row->>'valid_to')::timestamptz,(p_row->>'decided_at')::timestamptz,(p_row->>'recorded_at')::timestamptz,(p_row->>'created_at')::timestamptz,(p_row->>'updated_at')::timestamptz,(p_row->>'observed_at')::timestamptz,(p_row->>'captured_at')::timestamptz,(p_row->>'started_at')::timestamptz,(p_row->>'completed_at')::timestamptz,(p_row->>'requested_at')::timestamptz,(p_row->>'evaluated_at')::timestamptz,(p_row->>'applied_at')::timestamptz,
 encode(sha256(convert_to(p_row::text,'UTF8')),'hex'),v_seq,clock_timestamp(),p_basis);
 IF v_meta->>'type' IN ('OBJECT','RELATIONSHIP') THEN INSERT INTO pg_temp.hub_rm_stage_member VALUES(v_org,v_base,v_key,gov_repo.hub_rm_stage_next_v1(v_org)); END IF;
 IF v_prev.node_key IS NOT NULL THEN
  INSERT INTO pg_temp.hub_rm_stage_member SELECT v_org,subject_key,v_key,gov_repo.hub_rm_stage_next_v1(v_org) FROM pg_temp.hub_rm_work_member WHERE organisation_id=v_org AND node_key=v_prev.node_key ON CONFLICT DO NOTHING;
  v_owned:=CASE p_table WHEN 'gov_repo.acquisition_runs'::regclass THEN ARRAY[]::text[] WHEN 'gov_repo.discovery_candidates'::regclass THEN ARRAY['CANDIDATE_RUN']::text[] WHEN 'gov_repo.discovery_evidence'::regclass THEN ARRAY[]::text[] WHEN 'gov_repo.source_assertions'::regclass THEN ARRAY['ASSERTION_RUN']::text[] WHEN 'gov_repo.source_assertion_evidence'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.canonical_objects'::regclass THEN ARRAY['CREATING_DECISION']::text[] WHEN 'gov_repo.canonical_relationships'::regclass THEN ARRAY['CREATING_DECISION']::text[] WHEN 'gov_repo.canonical_normalized_object_mappings'::regclass THEN ARRAY['OBJECT_MAPPING','CREATING_DECISION']::text[] WHEN 'gov_repo.materialization_operations'::regclass THEN ARRAY[]::text[] WHEN 'gov_repo.outbox_events'::regclass THEN ARRAY[]::text[] WHEN 'gov_repo.reconciliation_decisions'::regclass THEN ARRAY['MERGE_DECISION','DECISION_CANDIDATE']::text[] WHEN 'gov_repo.reconciliation_decision_assertions'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.reconciliation_decision_evidence'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.reconciliation_decision_merge_members'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.reconciliation_invocations'::regclass THEN ARRAY['DECISION_INVOCATION','INVOCATION_AUTHORIZATION','INVOCATION_REVIEW']::text[] WHEN 'gov_repo.authorization_decisions'::regclass THEN ARRAY[]::text[] WHEN 'gov_repo.review_subjects'::regclass THEN ARRAY[]::text[] WHEN 'gov_repo.agent_version_technical_profiles'::regclass THEN ARRAY['OBJECT_PROFILE','PROFILE_PROPOSAL']::text[] WHEN 'gov_repo.agent_version_technical_profile_proposals'::regclass THEN ARRAY['PROPOSAL_CANDIDATE']::text[] WHEN 'gov_repo.agent_version_technical_profile_proposal_field_assertions'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.agent_version_technical_profile_proposal_field_evidence'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.agent_version_technical_profile_field_assertions'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.agent_version_technical_profile_field_evidence'::regclass THEN ARRAY['OWNER_JUNCTION','JUNCTION_TARGET']::text[] WHEN 'gov_repo.agent_version_technical_profile_materializations'::regclass THEN ARRAY['PROFILE_APPLICATION','APPLICATION_PROPOSAL']::text[] ELSE ARRAY[]::text[] END;
  FOR e IN SELECT * FROM pg_temp.hub_rm_work_edge WHERE organisation_id=v_org AND (parent_key=v_prev.node_key OR child_key=v_prev.node_key) AND NOT(edge_kind=ANY(v_owned)) LOOP
   IF e.parent_key=v_prev.node_key THEN v_parent:=v_key; ELSE SELECT gov_repo.hub_rm_current_key_v1(v_org,source_table,source_pk) INTO v_parent FROM pg_temp.hub_rm_work_node WHERE organisation_id=v_org AND node_key=e.parent_key; END IF;
   IF e.child_key=v_prev.node_key THEN v_child:=v_key; ELSE SELECT gov_repo.hub_rm_current_key_v1(v_org,source_table,source_pk) INTO v_child FROM pg_temp.hub_rm_work_node WHERE organisation_id=v_org AND node_key=e.child_key; END IF;
   PERFORM gov_repo.hub_rm_link_v1(v_org,v_parent,v_child,e.edge_kind,to_jsonb(e),p_basis);
  END LOOP;
 END IF;
 FOR e IN SELECT * FROM gov_repo.hub_rm_source_links_v1(p_table,p_row) LOOP
  v_parent:=gov_repo.hub_rm_ensure_v1(v_org,e.parent_table,e.parent_pk,p_basis); v_child:=gov_repo.hub_rm_ensure_v1(v_org,e.child_table,e.child_pk,p_basis);
  PERFORM gov_repo.hub_rm_link_v1(v_org,v_parent,v_child,e.edge_kind,to_jsonb(e),p_basis);
 END LOOP;
 PERFORM gov_repo.hub_rm_members_v1(v_org,v_key);
 RETURN v_key; END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_append_source_v1(p_table regclass,p_row jsonb,p_basis text,p_operation text) IS 'Private bitemporal source-event projector: every INSERT and digest-changing UPDATE appends an immutable node version with only source-owned times, rewires affected membership edges and preserves prior history. Counter allocation is deferred with the source transaction; neither LIVE nor BACKFILL precomputes admission or supplies missing temporal proof.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_append_source_v1(p_table regclass,p_row jsonb,p_basis text,p_operation text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_queue_source_v1() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
BEGIN
 PERFORM gov_repo.hub_rm_prepare_batch_v1();
 INSERT INTO pg_temp.hub_rm_events VALUES(nextval('pg_temp.hub_rm_stage_seq'::regclass),NEW.organisation_id,TG_RELID,to_jsonb(NEW),TG_OP);
 RETURN NULL;
END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_queue_source_v1() IS 'Private immediate event collector stores exact NEW/operation in ACL-private backend-local control buffers. No durable model write or head lock occurs in the governed source transaction body.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_queue_source_v1() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_flush_batch_v1() RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
DECLARE v_org uuid; e record; v_nodes bigint; v_edges bigint; v_members bigint; v_start bigint; BEGIN
 PERFORM gov_repo.hub_rm_prepare_batch_v1();
 IF NOT EXISTS(SELECT 1 FROM pg_temp.hub_rm_events) THEN RETURN; END IF;
 -- Acquire every organisation head before projecting any event, in UUID order.
 FOR v_org IN SELECT DISTINCT organisation_id FROM pg_temp.hub_rm_events ORDER BY organisation_id LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_temp.hub_rm_locked_heads WHERE organisation_id=v_org)
   AND EXISTS(SELECT 1 FROM pg_temp.hub_rm_locked_heads WHERE organisation_id>v_org) THEN
   RAISE EXCEPTION 'HUB_RM_LOCK_ORDER_RETRY' USING ERRCODE='40001';
  END IF;
  INSERT INTO gov_repo.hub_rm_ledger_head VALUES(v_org,0) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM gov_repo.hub_rm_ledger_head WHERE organisation_id=v_org FOR UPDATE;
  INSERT INTO pg_temp.hub_rm_locked_heads VALUES(v_org) ON CONFLICT DO NOTHING;
 END LOOP;
 FOR e IN SELECT * FROM pg_temp.hub_rm_events ORDER BY organisation_id,event_seq LOOP
  PERFORM gov_repo.hub_rm_append_source_v1(e.source_table,e.source_row,'LIVE',e.operation);
 END LOOP;
 FOR v_org IN SELECT DISTINCT organisation_id FROM pg_temp.hub_rm_events ORDER BY organisation_id LOOP
  SELECT count(*) INTO v_nodes FROM pg_temp.hub_rm_stage_node WHERE organisation_id=v_org;
  SELECT count(*) INTO v_edges FROM pg_temp.hub_rm_stage_edge WHERE organisation_id=v_org;
  SELECT count(*) INTO v_members FROM pg_temp.hub_rm_stage_member WHERE organisation_id=v_org;
  IF v_nodes+v_edges+v_members=0 THEN CONTINUE; END IF;
  v_start:=gov_repo.hub_rm_next_v1(v_org,v_nodes+v_edges+v_members)-v_nodes-v_edges-v_members;
  INSERT INTO gov_repo.hub_rm_node
   SELECT n.organisation_id,n.node_key,n.record_type,n.source_table,n.source_pk,n.record_version,n.component,n.effective_from,n.valid_from,n.valid_to,n.decided_at,n.source_recorded_at,n.source_created_at,n.source_updated_at,n.source_observed_at,n.source_captured_at,n.source_started_at,n.source_completed_at,n.source_requested_at,n.source_evaluated_at,n.source_applied_at,n.state_digest,v_start+row_number() OVER(ORDER BY n.ledger_seq),n.recorded_at,n.receipt_basis FROM pg_temp.hub_rm_stage_node n WHERE organisation_id=v_org;
  INSERT INTO gov_repo.hub_rm_edge
   SELECT n.organisation_id,n.parent_key,n.child_key,n.edge_kind,n.valid_from,n.valid_to,n.decided_at,n.source_recorded_at,n.source_created_at,n.source_updated_at,n.source_observed_at,n.source_captured_at,n.source_started_at,n.source_completed_at,n.source_requested_at,n.source_evaluated_at,n.source_applied_at,v_start+v_nodes+row_number() OVER(ORDER BY n.ledger_seq),n.recorded_at,n.receipt_basis FROM pg_temp.hub_rm_stage_edge n WHERE organisation_id=v_org;
  INSERT INTO gov_repo.hub_rm_subject_member
   SELECT organisation_id,subject_key,node_key,v_start+v_nodes+v_edges+row_number() OVER(ORDER BY ledger_seq) FROM pg_temp.hub_rm_stage_member WHERE organisation_id=v_org;
 END LOOP;
 TRUNCATE pg_temp.hub_rm_events,pg_temp.hub_rm_stage_node,pg_temp.hub_rm_stage_edge,pg_temp.hub_rm_stage_member;
END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_flush_batch_v1() IS 'One deferred append batch: lock all touched organisation heads in ascending UUID order, stage exact events, count all appended rows, reserve one exact block per organisation and assign row_number offsets. At most one head UPDATE per organisation per batch. Rollback includes buffers and durable writes; no receipt is temporal proof.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_flush_batch_v1() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_project_source_v1() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
BEGIN PERFORM gov_repo.hub_rm_flush_batch_v1(); RETURN NULL; END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_project_source_v1() IS 'Deferred entry flushes the transaction event batch once; later row events find an empty queue. Exact NEW tuples were captured privately, and all tenant head locks are acquired only here, in organisation order.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_project_source_v1() FROM PUBLIC,anon,authenticated,service_role;


CREATE FUNCTION gov_repo.hub_rm_validate_legacy_v1() RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
DECLARE v_counts jsonb; BEGIN
 WITH violations AS MATERIALIZED (SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.canonical_normalized_object_mappings x LEFT JOIN gov_repo.canonical_objects r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id WHERE x.canonical_object_id IS NOT NULL AND r.canonical_object_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.canonical_objects x LEFT JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.created_by_decision_id WHERE x.created_by_decision_id IS NOT NULL AND r.decision_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.canonical_relationships x LEFT JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.created_by_decision_id WHERE x.created_by_decision_id IS NOT NULL AND r.decision_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.canonical_normalized_object_mappings x LEFT JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.created_by_decision_id WHERE x.created_by_decision_id IS NOT NULL AND r.decision_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.reconciliation_decisions x LEFT JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.candidate_merge_id=x.subject_candidate_merge_id WHERE x.subject_candidate_merge_id IS NOT NULL AND r.candidate_merge_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.reconciliation_decisions x LEFT JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.subject_candidate_id WHERE x.subject_candidate_id IS NOT NULL AND r.candidate_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.reconciliation_decisions x LEFT JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.relationship_candidate_id WHERE x.relationship_candidate_id IS NOT NULL AND r.candidate_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profile_proposals x LEFT JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.agent_version_candidate_id WHERE x.agent_version_candidate_id IS NOT NULL AND r.candidate_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.reconciliation_invocations x LEFT JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.reconciliation_decision_id WHERE x.reconciliation_decision_id IS NOT NULL AND r.decision_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.reconciliation_invocations x LEFT JOIN gov_repo.authorization_decisions r ON r.organisation_id=x.organisation_id AND r.authorization_decision_id=x.authorization_decision_id WHERE x.authorization_decision_id IS NOT NULL AND r.authorization_decision_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.reconciliation_invocations x LEFT JOIN gov_repo.review_subjects r ON r.organisation_id=x.organisation_id AND r.review_subject_id=x.review_subject_id WHERE x.review_subject_id IS NOT NULL AND r.review_subject_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profiles x LEFT JOIN gov_repo.canonical_objects r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id WHERE x.canonical_object_id IS NOT NULL AND r.canonical_object_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profiles x LEFT JOIN gov_repo.agent_version_technical_profile_proposals r ON r.organisation_id=x.organisation_id AND r.proposal_id=x.source_proposal_id WHERE x.source_proposal_id IS NOT NULL AND r.proposal_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profile_materializations x LEFT JOIN gov_repo.agent_version_technical_profiles r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id WHERE x.canonical_object_id IS NOT NULL AND r.canonical_object_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profile_materializations x LEFT JOIN gov_repo.agent_version_technical_profile_proposals r ON r.organisation_id=x.organisation_id AND r.proposal_id=x.proposal_id WHERE x.proposal_id IS NOT NULL AND r.proposal_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.discovery_candidates x LEFT JOIN gov_repo.acquisition_runs r ON r.organisation_id=x.organisation_id AND r.run_id=x.acquisition_run_id WHERE x.acquisition_run_id IS NOT NULL AND r.run_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.source_assertions x LEFT JOIN gov_repo.acquisition_runs r ON r.organisation_id=x.organisation_id AND r.run_id=x.run_id WHERE x.run_id IS NOT NULL AND r.run_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.source_assertion_evidence x LEFT JOIN gov_repo.source_assertions r ON r.organisation_id=x.organisation_id AND r.assertion_id=x.assertion_id WHERE x.assertion_id IS NOT NULL AND r.assertion_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.source_assertion_evidence x LEFT JOIN gov_repo.discovery_evidence r ON r.organisation_id=x.organisation_id AND r.evidence_id=x.evidence_id WHERE x.evidence_id IS NOT NULL AND r.evidence_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.reconciliation_decision_assertions x LEFT JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.decision_id WHERE x.decision_id IS NOT NULL AND r.decision_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.reconciliation_decision_assertions x LEFT JOIN gov_repo.source_assertions r ON r.organisation_id=x.organisation_id AND r.assertion_id=x.assertion_id WHERE x.assertion_id IS NOT NULL AND r.assertion_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.reconciliation_decision_evidence x LEFT JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.decision_id WHERE x.decision_id IS NOT NULL AND r.decision_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.reconciliation_decision_evidence x LEFT JOIN gov_repo.discovery_evidence r ON r.organisation_id=x.organisation_id AND r.evidence_id=x.evidence_id WHERE x.evidence_id IS NOT NULL AND r.evidence_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.reconciliation_decision_merge_members x LEFT JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.decision_id WHERE x.decision_id IS NOT NULL AND r.decision_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.reconciliation_decision_merge_members x LEFT JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.candidate_id WHERE x.candidate_id IS NOT NULL AND r.candidate_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profile_field_assertions x LEFT JOIN gov_repo.agent_version_technical_profiles r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id WHERE x.canonical_object_id IS NOT NULL AND r.canonical_object_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profile_field_assertions x LEFT JOIN gov_repo.source_assertions r ON r.organisation_id=x.organisation_id AND r.assertion_id=x.assertion_id WHERE x.assertion_id IS NOT NULL AND r.assertion_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profile_field_evidence x LEFT JOIN gov_repo.agent_version_technical_profiles r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id WHERE x.canonical_object_id IS NOT NULL AND r.canonical_object_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profile_field_evidence x LEFT JOIN gov_repo.discovery_evidence r ON r.organisation_id=x.organisation_id AND r.evidence_id=x.evidence_id WHERE x.evidence_id IS NOT NULL AND r.evidence_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profile_proposal_field_assertions x LEFT JOIN gov_repo.agent_version_technical_profile_proposals r ON r.organisation_id=x.organisation_id AND r.proposal_id=x.proposal_id WHERE x.proposal_id IS NOT NULL AND r.proposal_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profile_proposal_field_assertions x LEFT JOIN gov_repo.source_assertions r ON r.organisation_id=x.organisation_id AND r.assertion_id=x.assertion_id WHERE x.assertion_id IS NOT NULL AND r.assertion_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profile_proposal_field_evidence x LEFT JOIN gov_repo.agent_version_technical_profile_proposals r ON r.organisation_id=x.organisation_id AND r.proposal_id=x.proposal_id WHERE x.proposal_id IS NOT NULL AND r.proposal_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text rule FROM gov_repo.agent_version_technical_profile_proposal_field_evidence x LEFT JOIN gov_repo.discovery_evidence r ON r.organisation_id=x.organisation_id AND r.evidence_id=x.evidence_id WHERE x.evidence_id IS NOT NULL AND r.evidence_id IS NULL
 UNION ALL
SELECT 'REFERENCE_BINDING'::text FROM gov_repo.authorization_decisions x LEFT JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.subject_candidate_id WHERE x.result='ALLOW' AND x.subject_candidate_id IS NOT NULL AND r.candidate_id IS NULL
 UNION ALL
SELECT 'RELATIONSHIP_DECISION'::text FROM gov_repo.canonical_relationships x LEFT JOIN gov_repo.reconciliation_decisions d ON d.organisation_id=x.organisation_id AND d.decision_id=x.created_by_decision_id AND d.family='RELATIONSHIP' AND d.outcome='CREATE_NEW' AND d.relationship_type_code=x.relationship_type WHERE d.decision_id IS NULL
 UNION ALL
SELECT 'REVIEW_FINDING'::text FROM (SELECT DISTINCT x.organisation_id,x.review_subject_id FROM gov_repo.review_subjects x JOIN gov_repo.reconciliation_invocations i ON i.organisation_id=x.organisation_id AND i.review_subject_id=x.review_subject_id JOIN gov_repo.reconciliation_decisions d ON d.organisation_id=i.organisation_id AND d.decision_id=i.reconciliation_decision_id LEFT JOIN gov_repo.discovery_candidates c ON c.organisation_id=d.organisation_id AND c.candidate_id=coalesce(d.subject_candidate_id,d.relationship_candidate_id) AND c.finding_id=x.finding_id AND c.candidate_kind=x.candidate_kind AND c.source_connection_id=x.source_connection_id AND c.source_external_type=x.source_external_type AND c.source_external_id=x.source_external_id WHERE coalesce(d.subject_candidate_id,d.relationship_candidate_id) IS NOT NULL AND c.candidate_id IS NULL) invalid_reviews), counts AS(SELECT rule,count(*) n FROM violations GROUP BY rule)
 SELECT jsonb_object_agg(r.rule,coalesce(c.n,0)) INTO v_counts FROM (VALUES('REFERENCE_BINDING'),('RELATIONSHIP_DECISION'),('REVIEW_FINDING')) r(rule) LEFT JOIN counts c ON c.rule=r.rule;
 IF v_counts->>'REFERENCE_BINDING'<>'0' OR v_counts->>'RELATIONSHIP_DECISION'<>'0' OR v_counts->>'REVIEW_FINDING'<>'0' THEN
  RAISE EXCEPTION 'HUB_RM_LEGACY_VIOLATIONS' USING ERRCODE='23514',DETAIL=v_counts::text;
 END IF;
END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_validate_legacy_v1() IS 'Pre-backfill set-based validation of the same source reference, typed relationship-decision and review-finding rules enforced by the LIVE guard. Locked source sets, equality anti-joins; abort reports counts by rule only, never row identities or data.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_validate_legacy_v1() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION gov_repo.hub_rm_backfill_v1() RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $fn$
DECLARE v_org uuid; v_end bigint; v_count bigint; BEGIN
 FOR v_org IN SELECT organisation_id FROM gov_repo.organisations ORDER BY organisation_id LOOP
  v_end:=0;
  WITH sources(organisation_id,base_key,record_type,source_table,source_pk,component,effective_from,valid_from,valid_to,decided_at,source_recorded_at,source_created_at,source_updated_at,source_observed_at,source_captured_at,source_started_at,source_completed_at,source_requested_at,source_evaluated_at,source_applied_at,state_digest) AS MATERIALIZED (SELECT x.organisation_id,'RUN:'||x.run_id AS base_key,'RUN'::text AS record_type,'gov_repo.acquisition_runs'::regclass AS source_table,jsonb_build_object('run_id',x.run_id) AS source_pk,'RUNS'::text AS component,x.started_at AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,x.updated_at,NULL::timestamptz,NULL::timestamptz,x.started_at,x.completed_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.acquisition_runs x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'CANDIDATE:'||x.candidate_id AS base_key,'CANDIDATE'::text AS record_type,'gov_repo.discovery_candidates'::regclass AS source_table,jsonb_build_object('organisation_id',x.organisation_id,'candidate_id',x.candidate_id) AS source_pk,'IDENTITY'::text AS component,x.created_at AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.discovery_candidates x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'EVIDENCE:'||x.evidence_id AS base_key,'EVIDENCE'::text AS record_type,'gov_repo.discovery_evidence'::regclass AS source_table,jsonb_build_object('organisation_id',x.organisation_id,'evidence_id',x.evidence_id) AS source_pk,'EVIDENCE'::text AS component,x.captured_at AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,x.captured_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.discovery_evidence x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'ASSERTION:'||x.assertion_id AS base_key,'ASSERTION'::text AS record_type,'gov_repo.source_assertions'::regclass AS source_table,jsonb_build_object('organisation_id',x.organisation_id,'assertion_id',x.assertion_id) AS source_pk,'EVIDENCE'::text AS component,x.observed_at AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.recorded_at,x.created_at,NULL::timestamptz,x.observed_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.source_assertions x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'JUNCTION:'||gov_repo.frame_identity(ARRAY['ASSERTION_EVIDENCE',x.assertion_id,''::text,x.evidence_id]) AS base_key,'JUNCTION'::text AS record_type,'gov_repo.source_assertion_evidence'::regclass AS source_table,jsonb_build_object('organisation_id',x.organisation_id,'assertion_id',x.assertion_id,'evidence_id',x.evidence_id) AS source_pk,'EVIDENCE'::text AS component,NULL::timestamptz AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.source_assertion_evidence x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'OBJECT:'||x.canonical_object_id AS base_key,'OBJECT'::text AS record_type,'gov_repo.canonical_objects'::regclass AS source_table,jsonb_build_object('canonical_object_id',x.canonical_object_id) AS source_pk,'IDENTITY'::text AS component,NULL::timestamptz AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.canonical_objects x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'RELATIONSHIP:'||x.relationship_id AS base_key,'RELATIONSHIP'::text AS record_type,'gov_repo.canonical_relationships'::regclass AS source_table,jsonb_build_object('relationship_id',x.relationship_id) AS source_pk,'IDENTITY'::text AS component,x.valid_from AS effective_from,x.valid_from,x.valid_to,NULL::timestamptz,x.recorded_at,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.canonical_relationships x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'MAPPING:'||x.mapping_id AS base_key,'MAPPING'::text AS record_type,'gov_repo.canonical_normalized_object_mappings'::regclass AS source_table,jsonb_build_object('mapping_id',x.mapping_id) AS source_pk,'IDENTITY'::text AS component,x.valid_from AS effective_from,x.valid_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.canonical_normalized_object_mappings x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'MATERIALIZATION_OPERATION:'||x.materialization_operation_id AS base_key,'MATERIALIZATION_OPERATION'::text AS record_type,'gov_repo.materialization_operations'::regclass AS source_table,jsonb_build_object('materialization_operation_id',x.materialization_operation_id) AS source_pk,'RECONCILIATION'::text AS component,x.applied_at AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.applied_at,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.materialization_operations x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'OUTBOX_EVENT:'||x.outbox_event_id AS base_key,'OUTBOX_EVENT'::text AS record_type,'gov_repo.outbox_events'::regclass AS source_table,jsonb_build_object('outbox_event_id',x.outbox_event_id) AS source_pk,'RECONCILIATION'::text AS component,x.occurred_at AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.outbox_events x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'DECISION:'||x.decision_id AS base_key,'DECISION'::text AS record_type,'gov_repo.reconciliation_decisions'::regclass AS source_table,jsonb_build_object('decision_id',x.decision_id) AS source_pk,'RECONCILIATION'::text AS component,x.decided_at AS effective_from,NULL::timestamptz,NULL::timestamptz,x.decided_at,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.reconciliation_decisions x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'JUNCTION:'||gov_repo.frame_identity(ARRAY['DECISION_ASSERTION',x.decision_id,''::text,x.assertion_id]) AS base_key,'JUNCTION'::text AS record_type,'gov_repo.reconciliation_decision_assertions'::regclass AS source_table,jsonb_build_object('decision_id',x.decision_id,'assertion_id',x.assertion_id) AS source_pk,'RECONCILIATION'::text AS component,NULL::timestamptz AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.reconciliation_decision_assertions x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'JUNCTION:'||gov_repo.frame_identity(ARRAY['DECISION_EVIDENCE',x.decision_id,''::text,x.evidence_id]) AS base_key,'JUNCTION'::text AS record_type,'gov_repo.reconciliation_decision_evidence'::regclass AS source_table,jsonb_build_object('decision_id',x.decision_id,'evidence_id',x.evidence_id) AS source_pk,'RECONCILIATION'::text AS component,NULL::timestamptz AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.reconciliation_decision_evidence x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'JUNCTION:'||gov_repo.frame_identity(ARRAY['MERGE_CANDIDATE',x.decision_id,''::text,x.candidate_id]) AS base_key,'JUNCTION'::text AS record_type,'gov_repo.reconciliation_decision_merge_members'::regclass AS source_table,jsonb_build_object('decision_id',x.decision_id,'candidate_id',x.candidate_id) AS source_pk,'RECONCILIATION'::text AS component,NULL::timestamptz AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.reconciliation_decision_merge_members x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'INVOCATION:'||x.invocation_id AS base_key,'INVOCATION'::text AS record_type,'gov_repo.reconciliation_invocations'::regclass AS source_table,jsonb_build_object('invocation_id',x.invocation_id) AS source_pk,'RECONCILIATION'::text AS component,x.requested_at AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.requested_at,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.reconciliation_invocations x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'AUTHORIZATION:'||x.authorization_decision_id AS base_key,'AUTHORIZATION'::text AS record_type,'gov_repo.authorization_decisions'::regclass AS source_table,jsonb_build_object('authorization_decision_id',x.authorization_decision_id) AS source_pk,'RECONCILIATION'::text AS component,x.evaluated_at AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.evaluated_at,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.authorization_decisions x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'REVIEW:'||x.review_subject_id AS base_key,'REVIEW'::text AS record_type,'gov_repo.review_subjects'::regclass AS source_table,jsonb_build_object('review_subject_id',x.review_subject_id) AS source_pk,'RECONCILIATION'::text AS component,x.detected_at AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,x.updated_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.review_subjects x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'PROFILE:'||x.canonical_object_id AS base_key,'PROFILE'::text AS record_type,'gov_repo.agent_version_technical_profiles'::regclass AS source_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id) AS source_pk,'PROFILE'::text AS component,x.updated_at AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,x.updated_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.agent_version_technical_profiles x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'PROPOSAL:'||x.proposal_id AS base_key,'PROPOSAL'::text AS record_type,'gov_repo.agent_version_technical_profile_proposals'::regclass AS source_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id) AS source_pk,'PROFILE'::text AS component,x.created_at AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.agent_version_technical_profile_proposals x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'JUNCTION:'||gov_repo.frame_identity(ARRAY['PROPOSAL_ASSERTION',x.proposal_id,x.field_name,x.assertion_id]) AS base_key,'JUNCTION'::text AS record_type,'gov_repo.agent_version_technical_profile_proposal_field_assertions'::regclass AS source_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id,'field_name',x.field_name,'assertion_id',x.assertion_id) AS source_pk,'PROFILE'::text AS component,NULL::timestamptz AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.agent_version_technical_profile_proposal_field_assertions x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'JUNCTION:'||gov_repo.frame_identity(ARRAY['PROPOSAL_EVIDENCE',x.proposal_id,x.field_name,x.evidence_id]) AS base_key,'JUNCTION'::text AS record_type,'gov_repo.agent_version_technical_profile_proposal_field_evidence'::regclass AS source_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id,'field_name',x.field_name,'evidence_id',x.evidence_id) AS source_pk,'PROFILE'::text AS component,NULL::timestamptz AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.agent_version_technical_profile_proposal_field_evidence x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'JUNCTION:'||gov_repo.frame_identity(ARRAY['PROFILE_ASSERTION',x.canonical_object_id,x.field_name,x.assertion_id]) AS base_key,'JUNCTION'::text AS record_type,'gov_repo.agent_version_technical_profile_field_assertions'::regclass AS source_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id,'field_name',x.field_name,'assertion_id',x.assertion_id) AS source_pk,'PROFILE'::text AS component,NULL::timestamptz AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.agent_version_technical_profile_field_assertions x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'JUNCTION:'||gov_repo.frame_identity(ARRAY['PROFILE_EVIDENCE',x.canonical_object_id,x.field_name,x.evidence_id]) AS base_key,'JUNCTION'::text AS record_type,'gov_repo.agent_version_technical_profile_field_evidence'::regclass AS source_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id,'field_name',x.field_name,'evidence_id',x.evidence_id) AS source_pk,'PROFILE'::text AS component,NULL::timestamptz AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.agent_version_technical_profile_field_evidence x WHERE x.organisation_id=v_org
 UNION ALL
SELECT x.organisation_id,'APPLICATION:'||x.materialization_id AS base_key,'APPLICATION'::text AS record_type,'gov_repo.agent_version_technical_profile_materializations'::regclass AS source_table,jsonb_build_object('organisation_id',x.organisation_id,'materialization_id',x.materialization_id) AS source_pk,'PROFILE'::text AS component,x.applied_at AS effective_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.applied_at,encode(sha256(convert_to(to_jsonb(x)::text,'UTF8')),'hex') AS state_digest FROM gov_repo.agent_version_technical_profile_materializations x WHERE x.organisation_id=v_org)
  INSERT INTO gov_repo.hub_rm_node
  SELECT organisation_id,base_key||':v1',record_type,source_table,source_pk,1,component,effective_from,valid_from,valid_to,decided_at,source_recorded_at,source_created_at,source_updated_at,source_observed_at,source_captured_at,source_started_at,source_completed_at,source_requested_at,source_evaluated_at,source_applied_at,state_digest,
   row_number() OVER(ORDER BY source_table,source_pk),clock_timestamp(),'BACKFILL' FROM sources;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count=0 THEN CONTINUE; END IF;
  v_end:=gov_repo.hub_rm_next_v1(v_org,v_count);
  WITH source_edges(organisation_id,parent_table,parent_pk,child_table,child_pk,edge_kind,valid_from,valid_to,decided_at,source_recorded_at,source_created_at,source_updated_at,source_observed_at,source_captured_at,source_started_at,source_completed_at,source_requested_at,source_evaluated_at,source_applied_at) AS MATERIALIZED (SELECT x.organisation_id,'gov_repo.canonical_objects'::regclass AS parent_table,jsonb_build_object('canonical_object_id',r.canonical_object_id) AS parent_pk,'gov_repo.canonical_normalized_object_mappings'::regclass AS child_table,jsonb_build_object('mapping_id',x.mapping_id) AS child_pk,'OBJECT_MAPPING'::text AS edge_kind,x.valid_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.canonical_normalized_object_mappings x JOIN gov_repo.canonical_objects r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.canonical_objects'::regclass AS parent_table,jsonb_build_object('canonical_object_id',x.canonical_object_id) AS parent_pk,'gov_repo.reconciliation_decisions'::regclass AS child_table,jsonb_build_object('decision_id',r.decision_id) AS child_pk,'CREATING_DECISION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.canonical_objects x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.created_by_decision_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.canonical_relationships'::regclass AS parent_table,jsonb_build_object('relationship_id',x.relationship_id) AS parent_pk,'gov_repo.reconciliation_decisions'::regclass AS child_table,jsonb_build_object('decision_id',r.decision_id) AS child_pk,'CREATING_DECISION'::text AS edge_kind,x.valid_from,x.valid_to,NULL::timestamptz,x.recorded_at,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.canonical_relationships x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.created_by_decision_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.canonical_normalized_object_mappings'::regclass AS parent_table,jsonb_build_object('mapping_id',x.mapping_id) AS parent_pk,'gov_repo.reconciliation_decisions'::regclass AS child_table,jsonb_build_object('decision_id',r.decision_id) AS child_pk,'CREATING_DECISION'::text AS edge_kind,x.valid_from,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.canonical_normalized_object_mappings x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.created_by_decision_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',x.decision_id) AS parent_pk,'gov_repo.reconciliation_decisions'::regclass AS child_table,jsonb_build_object('decision_id',r.decision_id) AS child_pk,'MERGE_DECISION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,x.decided_at,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.reconciliation_decisions x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.candidate_merge_id=x.subject_candidate_merge_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',x.decision_id) AS parent_pk,'gov_repo.discovery_candidates'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'candidate_id',r.candidate_id) AS child_pk,'DECISION_CANDIDATE'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,x.decided_at,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.reconciliation_decisions x JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.subject_candidate_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',x.decision_id) AS parent_pk,'gov_repo.discovery_candidates'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'candidate_id',r.candidate_id) AS child_pk,'DECISION_CANDIDATE'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,x.decided_at,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.reconciliation_decisions x JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.relationship_candidate_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_proposals'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id) AS parent_pk,'gov_repo.discovery_candidates'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'candidate_id',r.candidate_id) AS child_pk,'PROPOSAL_CANDIDATE'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.agent_version_technical_profile_proposals x JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.agent_version_candidate_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',r.decision_id) AS parent_pk,'gov_repo.reconciliation_invocations'::regclass AS child_table,jsonb_build_object('invocation_id',x.invocation_id) AS child_pk,'DECISION_INVOCATION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.requested_at,NULL::timestamptz,NULL::timestamptz FROM gov_repo.reconciliation_invocations x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.reconciliation_decision_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_invocations'::regclass AS parent_table,jsonb_build_object('invocation_id',x.invocation_id) AS parent_pk,'gov_repo.authorization_decisions'::regclass AS child_table,jsonb_build_object('authorization_decision_id',r.authorization_decision_id) AS child_pk,'INVOCATION_AUTHORIZATION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.requested_at,NULL::timestamptz,NULL::timestamptz FROM gov_repo.reconciliation_invocations x JOIN gov_repo.authorization_decisions r ON r.organisation_id=x.organisation_id AND r.authorization_decision_id=x.authorization_decision_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_invocations'::regclass AS parent_table,jsonb_build_object('invocation_id',x.invocation_id) AS parent_pk,'gov_repo.review_subjects'::regclass AS child_table,jsonb_build_object('review_subject_id',r.review_subject_id) AS child_pk,'INVOCATION_REVIEW'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.recorded_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.requested_at,NULL::timestamptz,NULL::timestamptz FROM gov_repo.reconciliation_invocations x JOIN gov_repo.review_subjects r ON r.organisation_id=x.organisation_id AND r.review_subject_id=x.review_subject_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.canonical_objects'::regclass AS parent_table,jsonb_build_object('canonical_object_id',r.canonical_object_id) AS parent_pk,'gov_repo.agent_version_technical_profiles'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id) AS child_pk,'OBJECT_PROFILE'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,x.updated_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.agent_version_technical_profiles x JOIN gov_repo.canonical_objects r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profiles'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id) AS parent_pk,'gov_repo.agent_version_technical_profile_proposals'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'proposal_id',r.proposal_id) AS child_pk,'PROFILE_PROPOSAL'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,x.updated_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.agent_version_technical_profiles x JOIN gov_repo.agent_version_technical_profile_proposals r ON r.organisation_id=x.organisation_id AND r.proposal_id=x.source_proposal_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profiles'::regclass AS parent_table,jsonb_build_object('organisation_id',r.organisation_id,'canonical_object_id',r.canonical_object_id) AS parent_pk,'gov_repo.agent_version_technical_profile_materializations'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'materialization_id',x.materialization_id) AS child_pk,'PROFILE_APPLICATION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.applied_at FROM gov_repo.agent_version_technical_profile_materializations x JOIN gov_repo.agent_version_technical_profiles r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_materializations'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'materialization_id',x.materialization_id) AS parent_pk,'gov_repo.agent_version_technical_profile_proposals'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'proposal_id',r.proposal_id) AS child_pk,'APPLICATION_PROPOSAL'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.applied_at FROM gov_repo.agent_version_technical_profile_materializations x JOIN gov_repo.agent_version_technical_profile_proposals r ON r.organisation_id=x.organisation_id AND r.proposal_id=x.proposal_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.discovery_candidates'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'candidate_id',x.candidate_id) AS parent_pk,'gov_repo.acquisition_runs'::regclass AS child_table,jsonb_build_object('run_id',r.run_id) AS child_pk,'CANDIDATE_RUN'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.created_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.discovery_candidates x JOIN gov_repo.acquisition_runs r ON r.organisation_id=x.organisation_id AND r.run_id=x.acquisition_run_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.source_assertions'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'assertion_id',x.assertion_id) AS parent_pk,'gov_repo.acquisition_runs'::regclass AS child_table,jsonb_build_object('run_id',r.run_id) AS child_pk,'ASSERTION_RUN'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,x.recorded_at,x.created_at,NULL::timestamptz,x.observed_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.source_assertions x JOIN gov_repo.acquisition_runs r ON r.organisation_id=x.organisation_id AND r.run_id=x.run_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.source_assertions'::regclass AS parent_table,jsonb_build_object('organisation_id',r.organisation_id,'assertion_id',r.assertion_id) AS parent_pk,'gov_repo.source_assertion_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'assertion_id',x.assertion_id,'evidence_id',x.evidence_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.source_assertion_evidence x JOIN gov_repo.source_assertions r ON r.organisation_id=x.organisation_id AND r.assertion_id=x.assertion_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.source_assertion_evidence'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'assertion_id',x.assertion_id,'evidence_id',x.evidence_id) AS parent_pk,'gov_repo.discovery_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'evidence_id',r.evidence_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.source_assertion_evidence x JOIN gov_repo.discovery_evidence r ON r.organisation_id=x.organisation_id AND r.evidence_id=x.evidence_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',r.decision_id) AS parent_pk,'gov_repo.reconciliation_decision_assertions'::regclass AS child_table,jsonb_build_object('decision_id',x.decision_id,'assertion_id',x.assertion_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.reconciliation_decision_assertions x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.decision_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decision_assertions'::regclass AS parent_table,jsonb_build_object('decision_id',x.decision_id,'assertion_id',x.assertion_id) AS parent_pk,'gov_repo.source_assertions'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'assertion_id',r.assertion_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.reconciliation_decision_assertions x JOIN gov_repo.source_assertions r ON r.organisation_id=x.organisation_id AND r.assertion_id=x.assertion_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',r.decision_id) AS parent_pk,'gov_repo.reconciliation_decision_evidence'::regclass AS child_table,jsonb_build_object('decision_id',x.decision_id,'evidence_id',x.evidence_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.reconciliation_decision_evidence x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.decision_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decision_evidence'::regclass AS parent_table,jsonb_build_object('decision_id',x.decision_id,'evidence_id',x.evidence_id) AS parent_pk,'gov_repo.discovery_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'evidence_id',r.evidence_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.reconciliation_decision_evidence x JOIN gov_repo.discovery_evidence r ON r.organisation_id=x.organisation_id AND r.evidence_id=x.evidence_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decisions'::regclass AS parent_table,jsonb_build_object('decision_id',r.decision_id) AS parent_pk,'gov_repo.reconciliation_decision_merge_members'::regclass AS child_table,jsonb_build_object('decision_id',x.decision_id,'candidate_id',x.candidate_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.reconciliation_decision_merge_members x JOIN gov_repo.reconciliation_decisions r ON r.organisation_id=x.organisation_id AND r.decision_id=x.decision_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.reconciliation_decision_merge_members'::regclass AS parent_table,jsonb_build_object('decision_id',x.decision_id,'candidate_id',x.candidate_id) AS parent_pk,'gov_repo.discovery_candidates'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'candidate_id',r.candidate_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.reconciliation_decision_merge_members x JOIN gov_repo.discovery_candidates r ON r.organisation_id=x.organisation_id AND r.candidate_id=x.candidate_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profiles'::regclass AS parent_table,jsonb_build_object('organisation_id',r.organisation_id,'canonical_object_id',r.canonical_object_id) AS parent_pk,'gov_repo.agent_version_technical_profile_field_assertions'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id,'field_name',x.field_name,'assertion_id',x.assertion_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.agent_version_technical_profile_field_assertions x JOIN gov_repo.agent_version_technical_profiles r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_field_assertions'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id,'field_name',x.field_name,'assertion_id',x.assertion_id) AS parent_pk,'gov_repo.source_assertions'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'assertion_id',r.assertion_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.agent_version_technical_profile_field_assertions x JOIN gov_repo.source_assertions r ON r.organisation_id=x.organisation_id AND r.assertion_id=x.assertion_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profiles'::regclass AS parent_table,jsonb_build_object('organisation_id',r.organisation_id,'canonical_object_id',r.canonical_object_id) AS parent_pk,'gov_repo.agent_version_technical_profile_field_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id,'field_name',x.field_name,'evidence_id',x.evidence_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.agent_version_technical_profile_field_evidence x JOIN gov_repo.agent_version_technical_profiles r ON r.organisation_id=x.organisation_id AND r.canonical_object_id=x.canonical_object_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_field_evidence'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'canonical_object_id',x.canonical_object_id,'field_name',x.field_name,'evidence_id',x.evidence_id) AS parent_pk,'gov_repo.discovery_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'evidence_id',r.evidence_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.agent_version_technical_profile_field_evidence x JOIN gov_repo.discovery_evidence r ON r.organisation_id=x.organisation_id AND r.evidence_id=x.evidence_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_proposals'::regclass AS parent_table,jsonb_build_object('organisation_id',r.organisation_id,'proposal_id',r.proposal_id) AS parent_pk,'gov_repo.agent_version_technical_profile_proposal_field_assertions'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id,'field_name',x.field_name,'assertion_id',x.assertion_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.agent_version_technical_profile_proposal_field_assertions x JOIN gov_repo.agent_version_technical_profile_proposals r ON r.organisation_id=x.organisation_id AND r.proposal_id=x.proposal_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_proposal_field_assertions'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id,'field_name',x.field_name,'assertion_id',x.assertion_id) AS parent_pk,'gov_repo.source_assertions'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'assertion_id',r.assertion_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.agent_version_technical_profile_proposal_field_assertions x JOIN gov_repo.source_assertions r ON r.organisation_id=x.organisation_id AND r.assertion_id=x.assertion_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_proposals'::regclass AS parent_table,jsonb_build_object('organisation_id',r.organisation_id,'proposal_id',r.proposal_id) AS parent_pk,'gov_repo.agent_version_technical_profile_proposal_field_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id,'field_name',x.field_name,'evidence_id',x.evidence_id) AS child_pk,'OWNER_JUNCTION'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.agent_version_technical_profile_proposal_field_evidence x JOIN gov_repo.agent_version_technical_profile_proposals r ON r.organisation_id=x.organisation_id AND r.proposal_id=x.proposal_id WHERE x.organisation_id=v_org
 UNION
SELECT x.organisation_id,'gov_repo.agent_version_technical_profile_proposal_field_evidence'::regclass AS parent_table,jsonb_build_object('organisation_id',x.organisation_id,'proposal_id',x.proposal_id,'field_name',x.field_name,'evidence_id',x.evidence_id) AS parent_pk,'gov_repo.discovery_evidence'::regclass AS child_table,jsonb_build_object('organisation_id',r.organisation_id,'evidence_id',r.evidence_id) AS child_pk,'JUNCTION_TARGET'::text AS edge_kind,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz FROM gov_repo.agent_version_technical_profile_proposal_field_evidence x JOIN gov_repo.discovery_evidence r ON r.organisation_id=x.organisation_id AND r.evidence_id=x.evidence_id WHERE x.organisation_id=v_org), linked AS MATERIALIZED (
   SELECT p.node_key AS parent_key,c.node_key AS child_key,e.* FROM source_edges e
   JOIN gov_repo.hub_rm_node p ON p.organisation_id=e.organisation_id AND p.source_table=e.parent_table AND p.source_pk=e.parent_pk
   JOIN gov_repo.hub_rm_node c ON c.organisation_id=e.organisation_id AND c.source_table=e.child_table AND c.source_pk=e.child_pk
  ) INSERT INTO gov_repo.hub_rm_edge SELECT v_org,parent_key,child_key,edge_kind,valid_from,valid_to,decided_at,source_recorded_at,source_created_at,source_updated_at,source_observed_at,source_captured_at,source_started_at,source_completed_at,source_requested_at,source_evaluated_at,source_applied_at,
   v_end+row_number() OVER(ORDER BY parent_key COLLATE "C",child_key COLLATE "C",edge_kind COLLATE "C"),clock_timestamp(),'BACKFILL' FROM linked;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count>0 THEN v_end:=gov_repo.hub_rm_next_v1(v_org,v_count); END IF;
  WITH RECURSIVE members(subject_key,node_key) AS (
   SELECT regexp_replace(node_key,':v[0-9]+$',''),node_key FROM gov_repo.hub_rm_node WHERE organisation_id=v_org AND record_type IN ('OBJECT','RELATIONSHIP')
   UNION SELECT m.subject_key,e.child_key FROM members m JOIN gov_repo.hub_rm_edge e ON e.organisation_id=v_org AND e.parent_key=m.node_key
  ) INSERT INTO gov_repo.hub_rm_subject_member SELECT v_org,subject_key,node_key,
   v_end+row_number() OVER(ORDER BY subject_key COLLATE "C",node_key COLLATE "C") FROM members;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count>0 THEN PERFORM gov_repo.hub_rm_next_v1(v_org,v_count); END IF;
 END LOOP;
END;
$fn$;
COMMENT ON FUNCTION gov_repo.hub_rm_backfill_v1() IS 'One-time BACKFILL projection by source sets and same-organisation equality joins; recursive UNION computes cycle-safe membership supersets. No correlated subselect, per-source-row SQL call or precomputed admission. Source-owned coordinates preserve history; BACKFILL receipts never prove temporal admission.';
REVOKE ALL ON FUNCTION gov_repo.hub_rm_backfill_v1() FROM PUBLIC,anon,authenticated,service_role;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.acquisition_runs FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.acquisition_runs IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.acquisition_runs ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.acquisition_runs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.acquisition_runs IS 'Deferred LIVE source projection for acquisition_runs; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.acquisition_runs ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.acquisition_runs FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.acquisition_runs IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.acquisition_runs ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.discovery_candidates FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.discovery_candidates IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.discovery_candidates ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.discovery_candidates DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.discovery_candidates IS 'Deferred LIVE source projection for discovery_candidates; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.discovery_candidates ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.discovery_candidates FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.discovery_candidates IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.discovery_candidates ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.discovery_evidence FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.discovery_evidence IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.discovery_evidence ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.discovery_evidence DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.discovery_evidence IS 'Deferred LIVE source projection for discovery_evidence; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.discovery_evidence ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.discovery_evidence FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.discovery_evidence IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.discovery_evidence ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.source_assertions FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.source_assertions IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.source_assertions ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.source_assertions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.source_assertions IS 'Deferred LIVE source projection for source_assertions; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.source_assertions ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.source_assertions FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.source_assertions IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.source_assertions ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.source_assertion_evidence FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.source_assertion_evidence IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.source_assertion_evidence ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.source_assertion_evidence DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.source_assertion_evidence IS 'Deferred LIVE source projection for source_assertion_evidence; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.source_assertion_evidence ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.source_assertion_evidence FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.source_assertion_evidence IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.source_assertion_evidence ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.canonical_objects FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.canonical_objects IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.canonical_objects ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.canonical_objects DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.canonical_objects IS 'Deferred LIVE source projection for canonical_objects; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.canonical_objects ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.canonical_objects FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.canonical_objects IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.canonical_objects ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.canonical_relationships FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.canonical_relationships IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.canonical_relationships ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.canonical_relationships DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.canonical_relationships IS 'Deferred LIVE source projection for canonical_relationships; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.canonical_relationships ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.canonical_relationships FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.canonical_relationships IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.canonical_relationships ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.canonical_normalized_object_mappings FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.canonical_normalized_object_mappings IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.canonical_normalized_object_mappings ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.canonical_normalized_object_mappings DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.canonical_normalized_object_mappings IS 'Deferred LIVE source projection for canonical_normalized_object_mappings; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.canonical_normalized_object_mappings ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.canonical_normalized_object_mappings FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.canonical_normalized_object_mappings IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.canonical_normalized_object_mappings ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.materialization_operations FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.materialization_operations IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.materialization_operations ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.materialization_operations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.materialization_operations IS 'Deferred LIVE source projection for materialization_operations; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.materialization_operations ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.materialization_operations FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.materialization_operations IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.materialization_operations ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.outbox_events FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.outbox_events IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.outbox_events ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.outbox_events DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.outbox_events IS 'Deferred LIVE source projection for outbox_events; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.outbox_events ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.outbox_events FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.outbox_events IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.outbox_events ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.reconciliation_decisions FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.reconciliation_decisions IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.reconciliation_decisions ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.reconciliation_decisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.reconciliation_decisions IS 'Deferred LIVE source projection for reconciliation_decisions; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.reconciliation_decisions ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.reconciliation_decisions FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.reconciliation_decisions IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.reconciliation_decisions ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.reconciliation_decision_assertions FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.reconciliation_decision_assertions IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.reconciliation_decision_assertions ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.reconciliation_decision_assertions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.reconciliation_decision_assertions IS 'Deferred LIVE source projection for reconciliation_decision_assertions; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.reconciliation_decision_assertions ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.reconciliation_decision_assertions FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.reconciliation_decision_assertions IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.reconciliation_decision_assertions ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.reconciliation_decision_evidence FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.reconciliation_decision_evidence IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.reconciliation_decision_evidence ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.reconciliation_decision_evidence DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.reconciliation_decision_evidence IS 'Deferred LIVE source projection for reconciliation_decision_evidence; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.reconciliation_decision_evidence ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.reconciliation_decision_evidence FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.reconciliation_decision_evidence IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.reconciliation_decision_evidence ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.reconciliation_decision_merge_members FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.reconciliation_decision_merge_members IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.reconciliation_decision_merge_members ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.reconciliation_decision_merge_members DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.reconciliation_decision_merge_members IS 'Deferred LIVE source projection for reconciliation_decision_merge_members; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.reconciliation_decision_merge_members ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.reconciliation_decision_merge_members FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.reconciliation_decision_merge_members IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.reconciliation_decision_merge_members ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.reconciliation_invocations FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.reconciliation_invocations IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.reconciliation_invocations ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.reconciliation_invocations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.reconciliation_invocations IS 'Deferred LIVE source projection for reconciliation_invocations; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.reconciliation_invocations ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.reconciliation_invocations FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.reconciliation_invocations IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.reconciliation_invocations ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.authorization_decisions FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.authorization_decisions IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.authorization_decisions ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.authorization_decisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.authorization_decisions IS 'Deferred LIVE source projection for authorization_decisions; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.authorization_decisions ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.authorization_decisions FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.authorization_decisions IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.authorization_decisions ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.review_subjects FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.review_subjects IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.review_subjects ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.review_subjects DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.review_subjects IS 'Deferred LIVE source projection for review_subjects; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.review_subjects ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.review_subjects FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.review_subjects IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.review_subjects ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profiles FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.agent_version_technical_profiles IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.agent_version_technical_profiles ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profiles DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.agent_version_technical_profiles IS 'Deferred LIVE source projection for agent_version_technical_profiles; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.agent_version_technical_profiles ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.agent_version_technical_profiles FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.agent_version_technical_profiles IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.agent_version_technical_profiles ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profile_proposals FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.agent_version_technical_profile_proposals IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.agent_version_technical_profile_proposals ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profile_proposals DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.agent_version_technical_profile_proposals IS 'Deferred LIVE source projection for agent_version_technical_profile_proposals; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.agent_version_technical_profile_proposals ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.agent_version_technical_profile_proposals FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.agent_version_technical_profile_proposals IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.agent_version_technical_profile_proposals ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profile_proposal_field_assertions FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.agent_version_technical_profile_proposal_field_assertions IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.agent_version_technical_profile_proposal_field_assertions ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profile_proposal_field_assertions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.agent_version_technical_profile_proposal_field_assertions IS 'Deferred LIVE source projection for agent_version_technical_profile_proposal_field_assertions; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.agent_version_technical_profile_proposal_field_assertions ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.agent_version_technical_profile_proposal_field_assertions FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.agent_version_technical_profile_proposal_field_assertions IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.agent_version_technical_profile_proposal_field_assertions ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profile_proposal_field_evidence FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.agent_version_technical_profile_proposal_field_evidence IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.agent_version_technical_profile_proposal_field_evidence ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profile_proposal_field_evidence DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.agent_version_technical_profile_proposal_field_evidence IS 'Deferred LIVE source projection for agent_version_technical_profile_proposal_field_evidence; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.agent_version_technical_profile_proposal_field_evidence ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.agent_version_technical_profile_proposal_field_evidence FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.agent_version_technical_profile_proposal_field_evidence IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.agent_version_technical_profile_proposal_field_evidence ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profile_field_assertions FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.agent_version_technical_profile_field_assertions IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.agent_version_technical_profile_field_assertions ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profile_field_assertions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.agent_version_technical_profile_field_assertions IS 'Deferred LIVE source projection for agent_version_technical_profile_field_assertions; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.agent_version_technical_profile_field_assertions ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.agent_version_technical_profile_field_assertions FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.agent_version_technical_profile_field_assertions IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.agent_version_technical_profile_field_assertions ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profile_field_evidence FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.agent_version_technical_profile_field_evidence IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.agent_version_technical_profile_field_evidence ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profile_field_evidence DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.agent_version_technical_profile_field_evidence IS 'Deferred LIVE source projection for agent_version_technical_profile_field_evidence; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.agent_version_technical_profile_field_evidence ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.agent_version_technical_profile_field_evidence FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.agent_version_technical_profile_field_evidence IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.agent_version_technical_profile_field_evidence ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

CREATE TRIGGER hub_rm_collect AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profile_materializations FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_queue_source_v1();
COMMENT ON TRIGGER hub_rm_collect ON gov_repo.agent_version_technical_profile_materializations IS 'Collect exact source events privately without a ledger head lock; name sorts before hub_rm_project also under explicit immediate constraints. Deferred projection drains the transaction batch.';
ALTER TABLE gov_repo.agent_version_technical_profile_materializations ENABLE ALWAYS TRIGGER hub_rm_collect;
CREATE CONSTRAINT TRIGGER hub_rm_project AFTER INSERT OR UPDATE ON gov_repo.agent_version_technical_profile_materializations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_project_source_v1();
COMMENT ON TRIGGER hub_rm_project ON gov_repo.agent_version_technical_profile_materializations IS 'Deferred LIVE source projection for agent_version_technical_profile_materializations; row event preserved until deferred execution, counter row lock only then, atomic rollback with source.';
ALTER TABLE gov_repo.agent_version_technical_profile_materializations ENABLE ALWAYS TRIGGER hub_rm_project;
CREATE TRIGGER hub_rm_source_no_delete BEFORE DELETE ON gov_repo.agent_version_technical_profile_materializations FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_source_no_delete ON gov_repo.agent_version_technical_profile_materializations IS 'DEC-TA-003-RM1A-SOURCE-DELETE: governance never silently deletes; reject source DELETE including replica mode. Governed elimination, tombstones and logical-restore procedure are required before the first real customer.';
ALTER TABLE gov_repo.agent_version_technical_profile_materializations ENABLE ALWAYS TRIGGER hub_rm_source_no_delete;

ALTER TABLE gov_repo.hub_rm_ledger_head OWNER TO postgres;
ALTER TABLE gov_repo.hub_rm_ledger_head ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE gov_repo.hub_rm_ledger_head FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE gov_repo.hub_rm_ledger_head IS 'Organisation control table: monotonic ledger allocator, never evidence; only private projection may advance last_seq.' ;
COMMENT ON COLUMN gov_repo.hub_rm_ledger_head.organisation_id IS 'Organisation owning this control counter; never evidence.';
COMMENT ON COLUMN gov_repo.hub_rm_ledger_head.last_seq IS 'Last allocated organisation ledger sequence; strictly increasing through private projection only.';
CREATE TRIGGER hub_rm_history_guard BEFORE UPDATE OR DELETE ON gov_repo.hub_rm_ledger_head FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_control_guard_v1();
COMMENT ON TRIGGER hub_rm_history_guard ON gov_repo.hub_rm_ledger_head IS 'Control guard: only positive last_seq advances through the private allocator; other columns and DELETE rejected.' ;
ALTER TABLE gov_repo.hub_rm_ledger_head ENABLE ALWAYS TRIGGER hub_rm_history_guard;
CREATE TRIGGER hub_rm_no_truncate BEFORE TRUNCATE ON gov_repo.hub_rm_ledger_head FOR EACH STATEMENT EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_no_truncate ON gov_repo.hub_rm_ledger_head IS 'Reject TRUNCATE; history and ledger control cannot be erased.';
ALTER TABLE gov_repo.hub_rm_ledger_head ENABLE ALWAYS TRIGGER hub_rm_no_truncate;

ALTER TABLE gov_repo.hub_rm_node OWNER TO postgres;
ALTER TABLE gov_repo.hub_rm_node ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE gov_repo.hub_rm_node FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE gov_repo.hub_rm_node IS 'Append-only S3C source versions with exact keys and source-owned bitemporal coordinates; no inferred temporal proof or admission state.' ;
COMMENT ON COLUMN gov_repo.hub_rm_node.organisation_id IS 'Organisation owning this immutable projected source version.';
COMMENT ON COLUMN gov_repo.hub_rm_node.node_key IS 'Canonical typed source key and immutable projection version suffix, collated C.';
COMMENT ON COLUMN gov_repo.hub_rm_node.record_type IS 'Closed Hub projection record type; never a canonical authority kind.';
COMMENT ON COLUMN gov_repo.hub_rm_node.source_table IS 'Exact S3C source relation of this projected version.';
COMMENT ON COLUMN gov_repo.hub_rm_node.source_pk IS 'Exact source primary-key tuple, preserving its column names and values.';
COMMENT ON COLUMN gov_repo.hub_rm_node.record_version IS 'Monotonic projection version of one exact source primary-key tuple; independent of textual source contract versions.';
COMMENT ON COLUMN gov_repo.hub_rm_node.component IS 'Hub read-contract component of this projected source record.';
COMMENT ON COLUMN gov_repo.hub_rm_node.effective_from IS 'Own primary effective coordinate of the source when present; NULL if absent. Explicit validity columns preserve the source-specific filter rules.';
COMMENT ON COLUMN gov_repo.hub_rm_node.source_recorded_at IS 'Own recorded_at of the source establishing this node version; NULL when that source has no recorded_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_node.state_digest IS 'SHA-256 of the exact source event row, including its own timestamps; immutable source-version identity, not the cutoff-dependent wire resolver digest.';
COMMENT ON COLUMN gov_repo.hub_rm_node.ledger_seq IS 'Organisation ledger allocation for this immutable source version.';
COMMENT ON COLUMN gov_repo.hub_rm_node.recorded_at IS 'Own projection recording receipt, assigned by the deferred projection.';
COMMENT ON COLUMN gov_repo.hub_rm_node.receipt_basis IS 'LIVE receipt from source transaction or BACKFILL receipt; BACKFILL never proves temporal admission.';
COMMENT ON COLUMN gov_repo.hub_rm_node.valid_from IS 'Own valid_from of the source establishing this node version; NULL when that source has no valid_from column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_node.valid_to IS 'Own valid_to of the source establishing this node version; NULL when that source has no valid_to column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_node.decided_at IS 'Own decided_at of the source establishing this node version; NULL when that source has no decided_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_node.source_created_at IS 'Own created_at of the source establishing this node version; NULL when that source has no created_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_node.source_updated_at IS 'Own updated_at of the source establishing this node version; NULL when that source has no updated_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_node.source_observed_at IS 'Own observed_at of the source establishing this node version; NULL when that source has no observed_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_node.source_captured_at IS 'Own captured_at of the source establishing this node version; NULL when that source has no captured_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_node.source_started_at IS 'Own started_at of the source establishing this node version; NULL when that source has no started_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_node.source_completed_at IS 'Own completed_at of the source establishing this node version; NULL when that source has no completed_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_node.source_requested_at IS 'Own requested_at of the source establishing this node version; NULL when that source has no requested_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_node.source_evaluated_at IS 'Own evaluated_at of the source establishing this node version; NULL when that source has no evaluated_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_node.source_applied_at IS 'Own applied_at of the source establishing this node version; NULL when that source has no applied_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
CREATE TRIGGER hub_rm_history_guard BEFORE UPDATE OR DELETE ON gov_repo.hub_rm_node FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_history_guard ON gov_repo.hub_rm_node IS 'Strict append-only evidence guard: every UPDATE and DELETE rejected, including owner DML.' ;
ALTER TABLE gov_repo.hub_rm_node ENABLE ALWAYS TRIGGER hub_rm_history_guard;
CREATE TRIGGER hub_rm_no_truncate BEFORE TRUNCATE ON gov_repo.hub_rm_node FOR EACH STATEMENT EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_no_truncate ON gov_repo.hub_rm_node IS 'Reject TRUNCATE; history and ledger control cannot be erased.';
ALTER TABLE gov_repo.hub_rm_node ENABLE ALWAYS TRIGGER hub_rm_no_truncate;

ALTER TABLE gov_repo.hub_rm_edge OWNER TO postgres;
ALTER TABLE gov_repo.hub_rm_edge ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE gov_repo.hub_rm_edge FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE gov_repo.hub_rm_edge IS 'Append-only exact S3C admission membership edges with real same-organisation endpoint foreign keys and source-owned validity coordinates; admission is evaluated only after temporal graph filtering.' ;
COMMENT ON COLUMN gov_repo.hub_rm_edge.organisation_id IS 'Organisation shared by both admission endpoints.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.parent_key IS 'Exact immutable parent node version admitting the child.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.child_key IS 'Exact immutable child node version admitted by the parent.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.edge_kind IS 'Closed admission membership branch, distinct from semantic dependencies.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.ledger_seq IS 'Organisation ledger allocation for this immutable admission edge.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.recorded_at IS 'Own recording receipt for this admission edge.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.receipt_basis IS 'LIVE or BACKFILL origin of this edge receipt; never borrowed temporal proof.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.valid_from IS 'Own valid_from of the source establishing this edge; NULL when that source has no valid_from column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.valid_to IS 'Own valid_to of the source establishing this edge; NULL when that source has no valid_to column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.decided_at IS 'Own decided_at of the source establishing this edge; NULL when that source has no decided_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.source_recorded_at IS 'Own recorded_at of the source establishing this edge; NULL when that source has no recorded_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.source_created_at IS 'Own created_at of the source establishing this edge; NULL when that source has no created_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.source_updated_at IS 'Own updated_at of the source establishing this edge; NULL when that source has no updated_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.source_observed_at IS 'Own observed_at of the source establishing this edge; NULL when that source has no observed_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.source_captured_at IS 'Own captured_at of the source establishing this edge; NULL when that source has no captured_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.source_started_at IS 'Own started_at of the source establishing this edge; NULL when that source has no started_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.source_completed_at IS 'Own completed_at of the source establishing this edge; NULL when that source has no completed_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.source_requested_at IS 'Own requested_at of the source establishing this edge; NULL when that source has no requested_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.source_evaluated_at IS 'Own evaluated_at of the source establishing this edge; NULL when that source has no evaluated_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
COMMENT ON COLUMN gov_repo.hub_rm_edge.source_applied_at IS 'Own applied_at of the source establishing this edge; NULL when that source has no applied_at column. Never borrowed from an endpoint, owner or related entity; projection recorded_at is a separate receipt.';
CREATE TRIGGER hub_rm_history_guard BEFORE UPDATE OR DELETE ON gov_repo.hub_rm_edge FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_history_guard ON gov_repo.hub_rm_edge IS 'Strict append-only evidence guard: every UPDATE and DELETE rejected, including owner DML.' ;
ALTER TABLE gov_repo.hub_rm_edge ENABLE ALWAYS TRIGGER hub_rm_history_guard;
CREATE TRIGGER hub_rm_no_truncate BEFORE TRUNCATE ON gov_repo.hub_rm_edge FOR EACH STATEMENT EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_no_truncate ON gov_repo.hub_rm_edge IS 'Reject TRUNCATE; history and ledger control cannot be erased.';
ALTER TABLE gov_repo.hub_rm_edge ENABLE ALWAYS TRIGGER hub_rm_no_truncate;

ALTER TABLE gov_repo.hub_rm_subject_member OWNER TO postgres;
ALTER TABLE gov_repo.hub_rm_subject_member ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE gov_repo.hub_rm_subject_member FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE gov_repo.hub_rm_subject_member IS 'Append-only subject-membership superset over projected node versions; bitemporal population and admission are resolved at read time.' ;
COMMENT ON COLUMN gov_repo.hub_rm_subject_member.organisation_id IS 'Organisation owning this immutable subject membership.';
COMMENT ON COLUMN gov_repo.hub_rm_subject_member.subject_key IS 'Canonical OBJECT or RELATIONSHIP subject key of the Hub closure.';
COMMENT ON COLUMN gov_repo.hub_rm_subject_member.node_key IS 'Exact immutable source node version belonging to this subject closure.';
COMMENT ON COLUMN gov_repo.hub_rm_subject_member.ledger_seq IS 'Organisation ledger coordinate at which this subject membership was appended.';
CREATE TRIGGER hub_rm_history_guard BEFORE UPDATE OR DELETE ON gov_repo.hub_rm_subject_member FOR EACH ROW EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_history_guard ON gov_repo.hub_rm_subject_member IS 'Strict append-only evidence guard: every UPDATE and DELETE rejected, including owner DML.' ;
ALTER TABLE gov_repo.hub_rm_subject_member ENABLE ALWAYS TRIGGER hub_rm_history_guard;
CREATE TRIGGER hub_rm_no_truncate BEFORE TRUNCATE ON gov_repo.hub_rm_subject_member FOR EACH STATEMENT EXECUTE FUNCTION gov_repo.hub_rm_append_only_guard_v1();
COMMENT ON TRIGGER hub_rm_no_truncate ON gov_repo.hub_rm_subject_member IS 'Reject TRUNCATE; history and ledger control cannot be erased.';
ALTER TABLE gov_repo.hub_rm_subject_member ENABLE ALWAYS TRIGGER hub_rm_no_truncate;
COMMENT ON INDEX gov_repo.hub_rm_ledger_head_pkey IS 'One lockable control head per organisation; serializes only deferred ledger allocation.';
COMMENT ON INDEX gov_repo.hub_rm_node_pkey IS 'Exact immutable node version identity and same-organisation edge endpoint lookup.';
COMMENT ON INDEX gov_repo.hub_rm_node_seq_key IS 'Unique node coordinate and indexed organisation/ledger sequence access for future receipts; RM-1 population is never filtered by ledger.';
COMMENT ON INDEX gov_repo.hub_rm_node_source_version_idx IS 'Find latest version of an exact source PK without scanning organisation history.';
COMMENT ON INDEX gov_repo.hub_rm_node_validity_idx IS 'Restrict source-owned validity intervals by organisation before recursive graph traversal.';
COMMENT ON INDEX gov_repo.hub_rm_node_decided_idx IS 'Restrict source-owned decision validity by organisation/effective_at without borrowing object times.';
COMMENT ON INDEX gov_repo.hub_rm_node_source_recording_idx IS 'Restrict source-owned creation/recording visibility by organisation/recorded_cutoff.';
COMMENT ON INDEX gov_repo.hub_rm_edge_pkey IS 'Unique typed membership path and indexed forward equality traversal from a parent.';
COMMENT ON INDEX gov_repo.hub_rm_edge_child_idx IS 'Indexed reverse endpoint lookup and affected-version rewiring by organisation/child.';
COMMENT ON INDEX gov_repo.hub_rm_edge_ledger_idx IS 'Indexed organisation/ledger sequence access for future receipts; RM-1 population uses source times, never ledger visibility.';
COMMENT ON INDEX gov_repo.hub_rm_edge_validity_idx IS 'Restrict own edge validity intervals by organisation before set-based admission.';
COMMENT ON INDEX gov_repo.hub_rm_subject_member_pkey IS 'Unique immutable subject membership and indexed subject closure selection.';
COMMENT ON INDEX gov_repo.hub_rm_subject_member_node_idx IS 'Indexed propagation of subject memberships from an exact node version.';
COMMENT ON CONSTRAINT hub_rm_ledger_head_pkey ON gov_repo.hub_rm_ledger_head IS 'PRIMARY KEY integrity rule hub_rm_ledger_head_pkey: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_ledger_head_org_fkey ON gov_repo.hub_rm_ledger_head IS 'FOREIGN KEY integrity rule hub_rm_ledger_head_org_fkey: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_ledger_head_counter_check ON gov_repo.hub_rm_ledger_head IS 'CHECK integrity rule hub_rm_ledger_head_counter_check: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_node_pkey ON gov_repo.hub_rm_node IS 'PRIMARY KEY integrity rule hub_rm_node_pkey: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_node_org_fkey ON gov_repo.hub_rm_node IS 'FOREIGN KEY integrity rule hub_rm_node_org_fkey: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_node_seq_key ON gov_repo.hub_rm_node IS 'UNIQUE integrity rule hub_rm_node_seq_key: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_node_receipt_check ON gov_repo.hub_rm_node IS 'CHECK integrity rule hub_rm_node_receipt_check: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_node_identity_check ON gov_repo.hub_rm_node IS 'CHECK integrity rule hub_rm_node_identity_check: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_node_digest_check ON gov_repo.hub_rm_node IS 'CHECK integrity rule hub_rm_node_digest_check: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_node_type_check ON gov_repo.hub_rm_node IS 'CHECK integrity rule hub_rm_node_type_check: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_node_component_check ON gov_repo.hub_rm_node IS 'CHECK integrity rule hub_rm_node_component_check: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_edge_pkey ON gov_repo.hub_rm_edge IS 'PRIMARY KEY integrity rule hub_rm_edge_pkey: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_edge_parent_fkey ON gov_repo.hub_rm_edge IS 'FOREIGN KEY integrity rule hub_rm_edge_parent_fkey: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_edge_child_fkey ON gov_repo.hub_rm_edge IS 'FOREIGN KEY integrity rule hub_rm_edge_child_fkey: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_edge_receipt_check ON gov_repo.hub_rm_edge IS 'CHECK integrity rule hub_rm_edge_receipt_check: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_edge_kind_check ON gov_repo.hub_rm_edge IS 'CHECK integrity rule hub_rm_edge_kind_check: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_subject_member_pkey ON gov_repo.hub_rm_subject_member IS 'PRIMARY KEY integrity rule hub_rm_subject_member_pkey: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';
COMMENT ON CONSTRAINT hub_rm_subject_member_node_fkey ON gov_repo.hub_rm_subject_member IS 'FOREIGN KEY integrity rule hub_rm_subject_member_node_fkey: organisation-scoped immutable graph identity, valid projection receipt or source-version coordinates; enforced at write time, never rechecked by readers.';

SELECT gov_repo.hub_rm_validate_legacy_v1();
SELECT gov_repo.hub_rm_backfill_v1();
DROP FUNCTION gov_repo.hub_rm_validate_legacy_v1();
-- The one-time loader is not retained as an alternate callable mutation path.
DROP FUNCTION gov_repo.hub_rm_backfill_v1();
COMMIT;
