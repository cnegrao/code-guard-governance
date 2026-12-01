/** Hub §12 / LX06: operational inventory never admits canonical incidents or evidence. */
export const LEGACY_INCIDENT_LIMITATION = "LEGACY_NON_AUTHORITATIVE: ict_incidents records are not canonical incidents or evidence. Governed incident status, completeness and reporting obligations: UNKNOWN. Recorded labels do not establish impact, resolution or assurance.";

export function legacyIncidentBoundary(organisationId: string) {
  return {
    incident_authority: "LEGACY_NON_AUTHORITATIVE" as const,
    incident_source: { table: "gov_repo.ict_incidents" as const, organisationId },
    canonical_incident: false as const,
    canonical_evidence: false as const,
    governed_incident_status: "UNKNOWN" as const,
  };
}

/** Allowlist: stored fields cannot override the boundary or introduce canonical links. */
export function projectLegacyIncident(row: Record<string, unknown>, organisationId: string) {
  return {
    incident_code: row.incident_code,
    title: row.title,
    severity: row.severity,
    status: row.status,
    occurred_at: row.occurred_at,
    is_major_incident: row.is_major_incident,
    reporting_phase: row.reporting_phase,
    ...legacyIncidentBoundary(organisationId),
  };
}

/** Model prose is not an admitted incident/evidence input. */
export function containLegacyIncidentText(text: string): string {
  return /incident|incidente/i.test(text) ? LEGACY_INCIDENT_LIMITATION : text;
}
