import { db } from "@/lib/db";
import { LEGACY_RISK_LABEL } from "@/lib/legacy-risk";
import { LEGACY_SUBJECT_BOUNDARY, type LegacySubjectBoundary } from "@/lib/legacy-subject";
import { legacyIncidentBoundary } from "@/lib/legacy-incident";

export interface SearchResult extends Partial<LegacySubjectBoundary>, Partial<ReturnType<typeof legacyIncidentBoundary>> {
  id: string;
  type: "agent" | "system" | "incident" | "finding";
  title: string;
  subtitle: string;
  /** agents.risk_level / ai_systems.risk_class are LEGACY labels; incidents carry their own severity. */
  risk_level?: string;
  /** Present whenever risk_level is a legacy risk label (agent / system results). */
  risk_level_authority?: typeof LEGACY_RISK_LABEL;
  status?: string;
  url: string | null;
}

export async function searchAll(
  orgId: string,
  query: string
): Promise<SearchResult[]> {
  const term = `%${query}%`;

  const [agents, systems, incidents] = await Promise.all([
    db.write
      .from("agents")
      .select("agent_id, agent_code, name, description, risk_level, status")
      .eq("organisation_id", orgId)
      .neq("status", "decommissioned")
      .or(`name.ilike.${term},description.ilike.${term},agent_code.ilike.${term}`)
      .limit(10).throwOnError(),

    db.write
      .from("ai_systems")
      .select("system_id, system_code, name, description, risk_class, status")
      .eq("organisation_id", orgId)
      .neq("status", "decommissioned")
      .or(`name.ilike.${term},description.ilike.${term},system_code.ilike.${term}`)
      .limit(5).throwOnError(),

    db.write
      .from("ict_incidents")
      .select("incident_id, incident_code, title, description, severity, status")
      .eq("organisation_id", orgId)
      .or(`title.ilike.${term},description.ilike.${term},incident_code.ilike.${term}`)
      .limit(5).throwOnError(),
  ]);

  const results: SearchResult[] = [];

  for (const a of (agents.data as Array<Record<string, string>>) ?? []) {
    results.push({
      id: a.agent_id,
      type: "agent",
      ...LEGACY_SUBJECT_BOUNDARY,
      title: a.name,
      subtitle: `${a.agent_code} · ${a.status} · LEGACY_NON_AUTHORITATIVE`,
      risk_level: a.risk_level,
      risk_level_authority: LEGACY_RISK_LABEL,
      status: a.status,
      url: `/agents/${a.agent_id}`,
    });
  }

  for (const s of (systems.data as Array<Record<string, string>>) ?? []) {
    results.push({
      id: s.system_id,
      type: "system",
      ...LEGACY_SUBJECT_BOUNDARY,
      title: s.name,
      subtitle: `${s.system_code} · ${s.status} · LEGACY_NON_AUTHORITATIVE`,
      risk_level: s.risk_class,
      risk_level_authority: LEGACY_RISK_LABEL,
      status: s.status,
      url: `/systems/${s.system_id}`,
    });
  }

  for (const i of (incidents.data as Array<Record<string, string>>) ?? []) {
    results.push({
      id: i.incident_id,
      type: "incident",
      ...legacyIncidentBoundary(orgId),
      title: i.title,
      subtitle: `${i.incident_code} · ${i.status} · LEGACY_NON_AUTHORITATIVE · governed status UNKNOWN`,
      risk_level: i.severity,
      status: i.status,
      url: null,
    });
  }

  return results;
}
