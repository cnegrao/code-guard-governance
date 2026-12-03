/** Client-safe view vocabulary only. Never import acquisition or historical documents here. */
export const HUB_VIEWS = {
  overview: ['A', 'Overview'], capabilities: ['B', 'Capabilities'], evidence: ['C', 'Evidence'],
  frameworks: ['D', 'Frameworks'], references: ['E', 'Requirements / References'],
  gaps: ['F', 'Gaps'], claims: ['G', 'Claims'], certification: ['H', 'Certification'],
  awards: ['I', 'Awards'], 'kpi-definitions': ['J', 'KPI Definitions'],
  'european-profile': ['K', 'European Profile'],
} as const;
export type HubView = keyof typeof HUB_VIEWS;
export function isHubView(value: string): value is HubView {
  return Object.hasOwn(HUB_VIEWS, value);
}
export const HUB_BINDING_QUERY = 'mode=PRODUCT_ASSURANCE&organisation_id=null';
export function hubHref(view: HubView, record?: string): string {
  return `/trust-assurance/${view}?${HUB_BINDING_QUERY}${record ? `&record=${encodeURIComponent(record)}` : ''}`;
}
export const INTERNAL_CANDIDATE_BANNER = 'Internal candidate — not approved for demo or publication';
