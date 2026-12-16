/** B1 resource metric: all tenant source rows, independent of requested time.
 * Only indexed base tables and organisation_id; no cutoff, joins or resolvers.
 * Each source and the Append are saturated at budget+1 in production.
 */
export const capacitySources = [
  {
    "table": "acquisition_runs"
  },
  {
    "table": "agent_version_technical_profile_field_assertions"
  },
  {
    "table": "agent_version_technical_profile_field_evidence"
  },
  {
    "table": "agent_version_technical_profile_materializations"
  },
  {
    "table": "agent_version_technical_profile_proposal_field_assertions"
  },
  {
    "table": "agent_version_technical_profile_proposal_field_evidence"
  },
  {
    "table": "agent_version_technical_profile_proposals"
  },
  {
    "table": "agent_version_technical_profiles"
  },
  {
    "table": "authorization_decisions"
  },
  {
    "table": "canonical_normalized_object_mappings"
  },
  {
    "table": "canonical_objects"
  },
  {
    "table": "canonical_relationships"
  },
  {
    "table": "discovery_candidates"
  },
  {
    "table": "discovery_evidence"
  },
  {
    "table": "execution_field_decisions"
  },
  {
    "table": "execution_field_policies"
  },
  {
    "table": "execution_field_policy_heads"
  },
  {
    "table": "execution_field_states"
  },
  {
    "table": "execution_source_facts"
  },
  {
    "table": "execution_source_snapshots"
  },
  {
    "table": "l14_authorization_decisions"
  },
  {
    "table": "l14_business_context_assignment_proposals"
  },
  {
    "table": "l14_business_context_assignment_states"
  },
  {
    "table": "l14_control_applicability_proposals"
  },
  {
    "table": "l14_control_applicability_states"
  },
  {
    "table": "l14_control_assessment_proposals"
  },
  {
    "table": "l14_control_assessment_states"
  },
  {
    "table": "l14_fact_states"
  },
  {
    "table": "l14_governance_decisions"
  },
  {
    "table": "l14_policy_applicability_proposals"
  },
  {
    "table": "l14_policy_applicability_states"
  },
  {
    "table": "l14_proposals"
  },
  {
    "table": "l14_responsibility_assignment_proposals"
  },
  {
    "table": "l14_responsibility_assignment_states"
  },
  {
    "table": "l14_support_links"
  },
  {
    "table": "materialization_operations"
  },
  {
    "table": "outbox_events"
  },
  {
    "table": "reconciliation_decision_assertions"
  },
  {
    "table": "reconciliation_decision_evidence"
  },
  {
    "table": "reconciliation_decision_merge_members"
  },
  {
    "table": "reconciliation_decisions"
  },
  {
    "table": "reconciliation_invocations"
  },
  {
    "table": "review_subjects"
  },
  {
    "table": "source_assertion_evidence"
  },
  {
    "table": "source_assertions"
  },
  {
    "table": "technical_fact_observation_assertions"
  },
  {
    "table": "technical_fact_observation_evidence"
  },
  {
    "table": "technical_fact_observations"
  },
  {
    "table": "technical_fact_proposals"
  },
  {
    "table": "technical_field_decision_observations"
  },
  {
    "table": "technical_field_decisions"
  },
  {
    "table": "technical_field_policies"
  },
  {
    "table": "technical_field_policy_heads"
  },
  {
    "table": "technical_field_states"
  }
] as const;
export const capacityUnion = capacitySources.map(s=>`SELECT 1 FROM gov_repo.${s.table} WHERE organisation_id=p_verified_organisation_id`).join('\n UNION ALL\n ');
export const capacityLimitedUnion = capacitySources.map(s=>`(SELECT 1 FROM gov_repo.${s.table} WHERE organisation_id=p_verified_organisation_id LIMIT v_capacity_budget+1)`).join('\n UNION ALL\n ');
