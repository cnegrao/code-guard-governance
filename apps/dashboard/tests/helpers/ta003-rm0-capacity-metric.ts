/** RM-0 resource proxy: tenant source rows, with base-table temporal anchors.
 * Parent timestamps only limit resource scope; they never establish temporal evidence.
 * Saturation uses LIMIT budget+1. No source payload, resolver or CTE traversal.
 */
export const capacitySources = [
  {
    "table": "acquisition_runs",
    "from": "gov_repo.acquisition_runs t",
    "predicate": "t.created_at<=p_recorded_cutoff",
    "basis": "t.created_at"
  },
  {
    "table": "agent_version_technical_profile_field_assertions",
    "from": "gov_repo.agent_version_technical_profile_field_assertions t JOIN gov_repo.agent_version_technical_profiles p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "agent_version_technical_profile_field_evidence",
    "from": "gov_repo.agent_version_technical_profile_field_evidence t JOIN gov_repo.agent_version_technical_profiles p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "agent_version_technical_profile_materializations",
    "from": "gov_repo.agent_version_technical_profile_materializations t JOIN gov_repo.agent_version_technical_profiles p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "agent_version_technical_profile_proposal_field_assertions",
    "from": "gov_repo.agent_version_technical_profile_proposal_field_assertions t JOIN gov_repo.agent_version_technical_profile_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "agent_version_technical_profile_proposal_field_evidence",
    "from": "gov_repo.agent_version_technical_profile_proposal_field_evidence t JOIN gov_repo.agent_version_technical_profile_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "agent_version_technical_profile_proposals",
    "from": "gov_repo.agent_version_technical_profile_proposals t",
    "predicate": "t.created_at<=p_recorded_cutoff",
    "basis": "t.created_at"
  },
  {
    "table": "agent_version_technical_profiles",
    "from": "gov_repo.agent_version_technical_profiles t",
    "predicate": "t.created_at<=p_recorded_cutoff",
    "basis": "t.created_at"
  },
  {
    "table": "authorization_decisions",
    "from": "gov_repo.authorization_decisions t",
    "predicate": "t.recorded_at<=p_recorded_cutoff",
    "basis": "t.recorded_at"
  },
  {
    "table": "canonical_normalized_object_mappings",
    "from": "gov_repo.canonical_normalized_object_mappings t JOIN gov_repo.canonical_objects p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "canonical_objects",
    "from": "gov_repo.canonical_objects t",
    "predicate": "t.created_at<=p_recorded_cutoff",
    "basis": "t.created_at"
  },
  {
    "table": "canonical_relationships",
    "from": "gov_repo.canonical_relationships t",
    "predicate": "t.recorded_at<=p_recorded_cutoff",
    "basis": "t.recorded_at"
  },
  {
    "table": "discovery_candidates",
    "from": "gov_repo.discovery_candidates t",
    "predicate": "t.created_at<=p_recorded_cutoff",
    "basis": "t.created_at"
  },
  {
    "table": "discovery_evidence",
    "from": "gov_repo.discovery_evidence t",
    "predicate": "t.created_at<=p_recorded_cutoff",
    "basis": "t.created_at"
  },
  {
    "table": "execution_field_decisions",
    "from": "gov_repo.execution_field_decisions t JOIN gov_repo.canonical_objects p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "execution_field_policies",
    "from": "gov_repo.execution_field_policies t",
    "predicate": "EXISTS(SELECT 1 FROM gov_repo.execution_field_decisions d JOIN gov_repo.canonical_objects o ON o.organisation_id=d.organisation_id AND o.canonical_object_id=d.canonical_object_id WHERE d.organisation_id=t.organisation_id AND d.policy_id=t.policy_id AND d.policy_version=t.version AND o.created_at<=p_recorded_cutoff)",
    "basis": "canonical_objects.created_at (referencing decision)"
  },
  {
    "table": "execution_field_policy_heads",
    "from": "gov_repo.execution_field_policy_heads t",
    "predicate": "EXISTS(SELECT 1 FROM gov_repo.execution_field_decisions d JOIN gov_repo.canonical_objects o ON o.organisation_id=d.organisation_id AND o.canonical_object_id=d.canonical_object_id WHERE d.organisation_id=t.organisation_id AND d.policy_id=t.policy_id AND o.created_at<=p_recorded_cutoff)",
    "basis": "canonical_objects.created_at (referencing decision)"
  },
  {
    "table": "execution_field_states",
    "from": "gov_repo.execution_field_states t JOIN gov_repo.canonical_objects p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "execution_source_facts",
    "from": "gov_repo.execution_source_facts t JOIN gov_repo.execution_source_snapshots p ON p.organisation_id=t.organisation_id AND p.snapshot_id=t.snapshot_id JOIN gov_repo.discovery_candidates o ON o.organisation_id=p.organisation_id AND o.candidate_id=p.candidate_id",
    "predicate": "o.created_at<=p_recorded_cutoff",
    "basis": "o.created_at"
  },
  {
    "table": "execution_source_snapshots",
    "from": "gov_repo.execution_source_snapshots t JOIN gov_repo.discovery_candidates p ON p.organisation_id=t.organisation_id AND p.candidate_id=t.candidate_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "l14_authorization_decisions",
    "from": "gov_repo.l14_authorization_decisions t",
    "predicate": "t.evaluated_at<=p_recorded_cutoff",
    "basis": "t.evaluated_at"
  },
  {
    "table": "l14_business_context_assignment_proposals",
    "from": "gov_repo.l14_business_context_assignment_proposals t JOIN gov_repo.l14_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id",
    "predicate": "p.submitted_at<=p_recorded_cutoff",
    "basis": "p.submitted_at"
  },
  {
    "table": "l14_business_context_assignment_states",
    "from": "gov_repo.l14_business_context_assignment_states t JOIN gov_repo.l14_fact_states p ON p.organisation_id=t.organisation_id AND p.fact_state_id=t.fact_state_id",
    "predicate": "p.recorded_at<=p_recorded_cutoff",
    "basis": "p.recorded_at"
  },
  {
    "table": "l14_control_applicability_proposals",
    "from": "gov_repo.l14_control_applicability_proposals t JOIN gov_repo.l14_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id",
    "predicate": "p.submitted_at<=p_recorded_cutoff",
    "basis": "p.submitted_at"
  },
  {
    "table": "l14_control_applicability_states",
    "from": "gov_repo.l14_control_applicability_states t JOIN gov_repo.l14_fact_states p ON p.organisation_id=t.organisation_id AND p.fact_state_id=t.fact_state_id",
    "predicate": "p.recorded_at<=p_recorded_cutoff",
    "basis": "p.recorded_at"
  },
  {
    "table": "l14_control_assessment_proposals",
    "from": "gov_repo.l14_control_assessment_proposals t JOIN gov_repo.l14_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id",
    "predicate": "p.submitted_at<=p_recorded_cutoff",
    "basis": "p.submitted_at"
  },
  {
    "table": "l14_control_assessment_states",
    "from": "gov_repo.l14_control_assessment_states t JOIN gov_repo.l14_fact_states p ON p.organisation_id=t.organisation_id AND p.fact_state_id=t.fact_state_id",
    "predicate": "p.recorded_at<=p_recorded_cutoff",
    "basis": "p.recorded_at"
  },
  {
    "table": "l14_fact_states",
    "from": "gov_repo.l14_fact_states t",
    "predicate": "t.recorded_at<=p_recorded_cutoff",
    "basis": "t.recorded_at"
  },
  {
    "table": "l14_governance_decisions",
    "from": "gov_repo.l14_governance_decisions t",
    "predicate": "t.decided_at<=p_recorded_cutoff",
    "basis": "t.decided_at"
  },
  {
    "table": "l14_policy_applicability_proposals",
    "from": "gov_repo.l14_policy_applicability_proposals t JOIN gov_repo.l14_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id",
    "predicate": "p.submitted_at<=p_recorded_cutoff",
    "basis": "p.submitted_at"
  },
  {
    "table": "l14_policy_applicability_states",
    "from": "gov_repo.l14_policy_applicability_states t JOIN gov_repo.l14_fact_states p ON p.organisation_id=t.organisation_id AND p.fact_state_id=t.fact_state_id",
    "predicate": "p.recorded_at<=p_recorded_cutoff",
    "basis": "p.recorded_at"
  },
  {
    "table": "l14_proposals",
    "from": "gov_repo.l14_proposals t",
    "predicate": "t.submitted_at<=p_recorded_cutoff",
    "basis": "t.submitted_at"
  },
  {
    "table": "l14_responsibility_assignment_proposals",
    "from": "gov_repo.l14_responsibility_assignment_proposals t JOIN gov_repo.l14_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id",
    "predicate": "p.submitted_at<=p_recorded_cutoff",
    "basis": "p.submitted_at"
  },
  {
    "table": "l14_responsibility_assignment_states",
    "from": "gov_repo.l14_responsibility_assignment_states t JOIN gov_repo.l14_fact_states p ON p.organisation_id=t.organisation_id AND p.fact_state_id=t.fact_state_id",
    "predicate": "p.recorded_at<=p_recorded_cutoff",
    "basis": "p.recorded_at"
  },
  {
    "table": "l14_support_links",
    "from": "gov_repo.l14_support_links t JOIN gov_repo.discovery_evidence p ON p.organisation_id=t.organisation_id AND p.evidence_id=t.evidence_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "materialization_operations",
    "from": "gov_repo.materialization_operations t",
    "predicate": "t.created_at<=p_recorded_cutoff",
    "basis": "t.created_at"
  },
  {
    "table": "outbox_events",
    "from": "gov_repo.outbox_events t",
    "predicate": "t.created_at<=p_recorded_cutoff",
    "basis": "t.created_at"
  },
  {
    "table": "reconciliation_decision_assertions",
    "from": "gov_repo.reconciliation_decision_assertions t JOIN gov_repo.reconciliation_decisions p ON p.organisation_id=t.organisation_id AND p.decision_id=t.decision_id",
    "predicate": "p.recorded_at<=p_recorded_cutoff",
    "basis": "p.recorded_at"
  },
  {
    "table": "reconciliation_decision_evidence",
    "from": "gov_repo.reconciliation_decision_evidence t JOIN gov_repo.reconciliation_decisions p ON p.organisation_id=t.organisation_id AND p.decision_id=t.decision_id",
    "predicate": "p.recorded_at<=p_recorded_cutoff",
    "basis": "p.recorded_at"
  },
  {
    "table": "reconciliation_decision_merge_members",
    "from": "gov_repo.reconciliation_decision_merge_members t JOIN gov_repo.reconciliation_decisions p ON p.organisation_id=t.organisation_id AND p.decision_id=t.decision_id",
    "predicate": "p.recorded_at<=p_recorded_cutoff",
    "basis": "p.recorded_at"
  },
  {
    "table": "reconciliation_decisions",
    "from": "gov_repo.reconciliation_decisions t",
    "predicate": "t.recorded_at<=p_recorded_cutoff",
    "basis": "t.recorded_at"
  },
  {
    "table": "reconciliation_invocations",
    "from": "gov_repo.reconciliation_invocations t",
    "predicate": "t.recorded_at<=p_recorded_cutoff",
    "basis": "t.recorded_at"
  },
  {
    "table": "review_subjects",
    "from": "gov_repo.review_subjects t",
    "predicate": "t.created_at<=p_recorded_cutoff",
    "basis": "t.created_at"
  },
  {
    "table": "source_assertion_evidence",
    "from": "gov_repo.source_assertion_evidence t JOIN gov_repo.source_assertions p ON p.organisation_id=t.organisation_id AND p.assertion_id=t.assertion_id",
    "predicate": "p.recorded_at<=p_recorded_cutoff",
    "basis": "p.recorded_at"
  },
  {
    "table": "source_assertions",
    "from": "gov_repo.source_assertions t",
    "predicate": "t.recorded_at<=p_recorded_cutoff",
    "basis": "t.recorded_at"
  },
  {
    "table": "technical_fact_observation_assertions",
    "from": "gov_repo.technical_fact_observation_assertions t JOIN gov_repo.technical_fact_observations p ON p.organisation_id=t.organisation_id AND p.observation_id=t.observation_id JOIN gov_repo.discovery_candidates o ON o.organisation_id=p.organisation_id AND o.candidate_id=p.candidate_id",
    "predicate": "o.created_at<=p_recorded_cutoff",
    "basis": "o.created_at"
  },
  {
    "table": "technical_fact_observation_evidence",
    "from": "gov_repo.technical_fact_observation_evidence t JOIN gov_repo.technical_fact_observations p ON p.organisation_id=t.organisation_id AND p.observation_id=t.observation_id JOIN gov_repo.discovery_candidates o ON o.organisation_id=p.organisation_id AND o.candidate_id=p.candidate_id",
    "predicate": "o.created_at<=p_recorded_cutoff",
    "basis": "o.created_at"
  },
  {
    "table": "technical_fact_observations",
    "from": "gov_repo.technical_fact_observations t JOIN gov_repo.discovery_candidates p ON p.organisation_id=t.organisation_id AND p.candidate_id=t.candidate_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "technical_fact_proposals",
    "from": "gov_repo.technical_fact_proposals t JOIN gov_repo.discovery_candidates p ON p.organisation_id=t.organisation_id AND p.candidate_id=t.candidate_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "technical_field_decision_observations",
    "from": "gov_repo.technical_field_decision_observations t JOIN gov_repo.technical_field_decisions p ON p.organisation_id=t.organisation_id AND p.decision_id=t.decision_id JOIN gov_repo.canonical_objects o ON o.organisation_id=p.organisation_id AND o.canonical_object_id=p.canonical_object_id",
    "predicate": "o.created_at<=p_recorded_cutoff",
    "basis": "o.created_at"
  },
  {
    "table": "technical_field_decisions",
    "from": "gov_repo.technical_field_decisions t JOIN gov_repo.canonical_objects p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  },
  {
    "table": "technical_field_policies",
    "from": "gov_repo.technical_field_policies t",
    "predicate": "EXISTS(SELECT 1 FROM gov_repo.technical_field_decisions d JOIN gov_repo.canonical_objects o ON o.organisation_id=d.organisation_id AND o.canonical_object_id=d.canonical_object_id WHERE d.organisation_id=t.organisation_id AND d.policy_id=t.policy_id AND d.policy_version=t.version AND o.created_at<=p_recorded_cutoff)",
    "basis": "canonical_objects.created_at (referencing decision)"
  },
  {
    "table": "technical_field_policy_heads",
    "from": "gov_repo.technical_field_policy_heads t",
    "predicate": "EXISTS(SELECT 1 FROM gov_repo.technical_field_decisions d JOIN gov_repo.canonical_objects o ON o.organisation_id=d.organisation_id AND o.canonical_object_id=d.canonical_object_id WHERE d.organisation_id=t.organisation_id AND d.policy_id=t.policy_id AND o.created_at<=p_recorded_cutoff)",
    "basis": "canonical_objects.created_at (referencing decision)"
  },
  {
    "table": "technical_field_states",
    "from": "gov_repo.technical_field_states t JOIN gov_repo.canonical_objects p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id",
    "predicate": "p.created_at<=p_recorded_cutoff",
    "basis": "p.created_at"
  }
] as const;
export const capacityUnion = "SELECT 1 FROM gov_repo.acquisition_runs t WHERE t.organisation_id=p_verified_organisation_id AND t.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.agent_version_technical_profile_field_assertions t JOIN gov_repo.agent_version_technical_profiles p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.agent_version_technical_profile_field_evidence t JOIN gov_repo.agent_version_technical_profiles p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.agent_version_technical_profile_materializations t JOIN gov_repo.agent_version_technical_profiles p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.agent_version_technical_profile_proposal_field_assertions t JOIN gov_repo.agent_version_technical_profile_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.agent_version_technical_profile_proposal_field_evidence t JOIN gov_repo.agent_version_technical_profile_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.agent_version_technical_profile_proposals t WHERE t.organisation_id=p_verified_organisation_id AND t.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.agent_version_technical_profiles t WHERE t.organisation_id=p_verified_organisation_id AND t.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.authorization_decisions t WHERE t.organisation_id=p_verified_organisation_id AND t.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.canonical_normalized_object_mappings t JOIN gov_repo.canonical_objects p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.canonical_objects t WHERE t.organisation_id=p_verified_organisation_id AND t.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.canonical_relationships t WHERE t.organisation_id=p_verified_organisation_id AND t.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.discovery_candidates t WHERE t.organisation_id=p_verified_organisation_id AND t.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.discovery_evidence t WHERE t.organisation_id=p_verified_organisation_id AND t.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.execution_field_decisions t JOIN gov_repo.canonical_objects p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.execution_field_policies t WHERE t.organisation_id=p_verified_organisation_id AND EXISTS(SELECT 1 FROM gov_repo.execution_field_decisions d JOIN gov_repo.canonical_objects o ON o.organisation_id=d.organisation_id AND o.canonical_object_id=d.canonical_object_id WHERE d.organisation_id=t.organisation_id AND d.policy_id=t.policy_id AND d.policy_version=t.version AND o.created_at<=p_recorded_cutoff)\n UNION ALL\n SELECT 1 FROM gov_repo.execution_field_policy_heads t WHERE t.organisation_id=p_verified_organisation_id AND EXISTS(SELECT 1 FROM gov_repo.execution_field_decisions d JOIN gov_repo.canonical_objects o ON o.organisation_id=d.organisation_id AND o.canonical_object_id=d.canonical_object_id WHERE d.organisation_id=t.organisation_id AND d.policy_id=t.policy_id AND o.created_at<=p_recorded_cutoff)\n UNION ALL\n SELECT 1 FROM gov_repo.execution_field_states t JOIN gov_repo.canonical_objects p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.execution_source_facts t JOIN gov_repo.execution_source_snapshots p ON p.organisation_id=t.organisation_id AND p.snapshot_id=t.snapshot_id JOIN gov_repo.discovery_candidates o ON o.organisation_id=p.organisation_id AND o.candidate_id=p.candidate_id WHERE t.organisation_id=p_verified_organisation_id AND o.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.execution_source_snapshots t JOIN gov_repo.discovery_candidates p ON p.organisation_id=t.organisation_id AND p.candidate_id=t.candidate_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_authorization_decisions t WHERE t.organisation_id=p_verified_organisation_id AND t.evaluated_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_business_context_assignment_proposals t JOIN gov_repo.l14_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id WHERE t.organisation_id=p_verified_organisation_id AND p.submitted_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_business_context_assignment_states t JOIN gov_repo.l14_fact_states p ON p.organisation_id=t.organisation_id AND p.fact_state_id=t.fact_state_id WHERE t.organisation_id=p_verified_organisation_id AND p.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_control_applicability_proposals t JOIN gov_repo.l14_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id WHERE t.organisation_id=p_verified_organisation_id AND p.submitted_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_control_applicability_states t JOIN gov_repo.l14_fact_states p ON p.organisation_id=t.organisation_id AND p.fact_state_id=t.fact_state_id WHERE t.organisation_id=p_verified_organisation_id AND p.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_control_assessment_proposals t JOIN gov_repo.l14_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id WHERE t.organisation_id=p_verified_organisation_id AND p.submitted_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_control_assessment_states t JOIN gov_repo.l14_fact_states p ON p.organisation_id=t.organisation_id AND p.fact_state_id=t.fact_state_id WHERE t.organisation_id=p_verified_organisation_id AND p.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_fact_states t WHERE t.organisation_id=p_verified_organisation_id AND t.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_governance_decisions t WHERE t.organisation_id=p_verified_organisation_id AND t.decided_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_policy_applicability_proposals t JOIN gov_repo.l14_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id WHERE t.organisation_id=p_verified_organisation_id AND p.submitted_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_policy_applicability_states t JOIN gov_repo.l14_fact_states p ON p.organisation_id=t.organisation_id AND p.fact_state_id=t.fact_state_id WHERE t.organisation_id=p_verified_organisation_id AND p.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_proposals t WHERE t.organisation_id=p_verified_organisation_id AND t.submitted_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_responsibility_assignment_proposals t JOIN gov_repo.l14_proposals p ON p.organisation_id=t.organisation_id AND p.proposal_id=t.proposal_id WHERE t.organisation_id=p_verified_organisation_id AND p.submitted_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_responsibility_assignment_states t JOIN gov_repo.l14_fact_states p ON p.organisation_id=t.organisation_id AND p.fact_state_id=t.fact_state_id WHERE t.organisation_id=p_verified_organisation_id AND p.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.l14_support_links t JOIN gov_repo.discovery_evidence p ON p.organisation_id=t.organisation_id AND p.evidence_id=t.evidence_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.materialization_operations t WHERE t.organisation_id=p_verified_organisation_id AND t.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.outbox_events t WHERE t.organisation_id=p_verified_organisation_id AND t.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.reconciliation_decision_assertions t JOIN gov_repo.reconciliation_decisions p ON p.organisation_id=t.organisation_id AND p.decision_id=t.decision_id WHERE t.organisation_id=p_verified_organisation_id AND p.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.reconciliation_decision_evidence t JOIN gov_repo.reconciliation_decisions p ON p.organisation_id=t.organisation_id AND p.decision_id=t.decision_id WHERE t.organisation_id=p_verified_organisation_id AND p.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.reconciliation_decision_merge_members t JOIN gov_repo.reconciliation_decisions p ON p.organisation_id=t.organisation_id AND p.decision_id=t.decision_id WHERE t.organisation_id=p_verified_organisation_id AND p.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.reconciliation_decisions t WHERE t.organisation_id=p_verified_organisation_id AND t.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.reconciliation_invocations t WHERE t.organisation_id=p_verified_organisation_id AND t.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.review_subjects t WHERE t.organisation_id=p_verified_organisation_id AND t.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.source_assertion_evidence t JOIN gov_repo.source_assertions p ON p.organisation_id=t.organisation_id AND p.assertion_id=t.assertion_id WHERE t.organisation_id=p_verified_organisation_id AND p.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.source_assertions t WHERE t.organisation_id=p_verified_organisation_id AND t.recorded_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.technical_fact_observation_assertions t JOIN gov_repo.technical_fact_observations p ON p.organisation_id=t.organisation_id AND p.observation_id=t.observation_id JOIN gov_repo.discovery_candidates o ON o.organisation_id=p.organisation_id AND o.candidate_id=p.candidate_id WHERE t.organisation_id=p_verified_organisation_id AND o.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.technical_fact_observation_evidence t JOIN gov_repo.technical_fact_observations p ON p.organisation_id=t.organisation_id AND p.observation_id=t.observation_id JOIN gov_repo.discovery_candidates o ON o.organisation_id=p.organisation_id AND o.candidate_id=p.candidate_id WHERE t.organisation_id=p_verified_organisation_id AND o.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.technical_fact_observations t JOIN gov_repo.discovery_candidates p ON p.organisation_id=t.organisation_id AND p.candidate_id=t.candidate_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.technical_fact_proposals t JOIN gov_repo.discovery_candidates p ON p.organisation_id=t.organisation_id AND p.candidate_id=t.candidate_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.technical_field_decision_observations t JOIN gov_repo.technical_field_decisions p ON p.organisation_id=t.organisation_id AND p.decision_id=t.decision_id JOIN gov_repo.canonical_objects o ON o.organisation_id=p.organisation_id AND o.canonical_object_id=p.canonical_object_id WHERE t.organisation_id=p_verified_organisation_id AND o.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.technical_field_decisions t JOIN gov_repo.canonical_objects p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff\n UNION ALL\n SELECT 1 FROM gov_repo.technical_field_policies t WHERE t.organisation_id=p_verified_organisation_id AND EXISTS(SELECT 1 FROM gov_repo.technical_field_decisions d JOIN gov_repo.canonical_objects o ON o.organisation_id=d.organisation_id AND o.canonical_object_id=d.canonical_object_id WHERE d.organisation_id=t.organisation_id AND d.policy_id=t.policy_id AND d.policy_version=t.version AND o.created_at<=p_recorded_cutoff)\n UNION ALL\n SELECT 1 FROM gov_repo.technical_field_policy_heads t WHERE t.organisation_id=p_verified_organisation_id AND EXISTS(SELECT 1 FROM gov_repo.technical_field_decisions d JOIN gov_repo.canonical_objects o ON o.organisation_id=d.organisation_id AND o.canonical_object_id=d.canonical_object_id WHERE d.organisation_id=t.organisation_id AND d.policy_id=t.policy_id AND o.created_at<=p_recorded_cutoff)\n UNION ALL\n SELECT 1 FROM gov_repo.technical_field_states t JOIN gov_repo.canonical_objects p ON p.organisation_id=t.organisation_id AND p.canonical_object_id=t.canonical_object_id WHERE t.organisation_id=p_verified_organisation_id AND p.created_at<=p_recorded_cutoff";

/** Each source is capped, and the outer LIMIT stops Append at the first excess. */
export const capacityLimitedUnion = capacitySources.map(s=>`(SELECT 1 FROM ${s.from} WHERE t.organisation_id=p_verified_organisation_id AND ${s.predicate} LIMIT v_capacity_budget+1)`).join('\n UNION ALL\n ');
