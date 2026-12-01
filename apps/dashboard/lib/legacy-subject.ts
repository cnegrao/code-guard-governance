/** Hub §12 / LX01: inventory identity never resolves a canonical subject. */
export const LEGACY_SUBJECT_BOUNDARY = {
  subject_authority: "LEGACY_NON_AUTHORITATIVE",
  subject_population: "LEGACY_INVENTORY",
  canonical_subject: false,
} as const;

export type LegacySubjectBoundary = typeof LEGACY_SUBJECT_BOUNDARY;

export const LEGACY_SUBJECT_LIMITATION = "LEGACY_NON_AUTHORITATIVE: legacy agents/ai_systems are not canonical subjects or an assurance population. Canonical population: UNKNOWN in this legacy read; use the canonical registry read separately. Names never resolve canonical identity.";

/** Apply after input fields so persisted/manual labels cannot upgrade identity. */
export function legacySubject<T extends object>(record: T): T & LegacySubjectBoundary {
  return { ...record, ...LEGACY_SUBJECT_BOUNDARY };
}

/** Model prose cannot upgrade an inventory identity into a canonical subject. */
export function containLegacySubjectText(text: string): string {
  return /can[oô]nic|assurance\s+population|governed\s+(?:agents?|systems?|population|estate)/i.test(text)
    ? LEGACY_SUBJECT_LIMITATION : text.trim();
}
