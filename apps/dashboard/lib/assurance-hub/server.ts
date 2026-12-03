import 'server-only';
import { resolve } from 'node:path';
import { projectProductHub } from '../../../../packages/assurance-hub-contracts/src/product';
import { readProductRepository } from '../../../../packages/assurance-hub-contracts/src/product-repository';
import { sha256 } from '../../../../packages/assurance-hub-contracts/src/product-pack';
import { requireVerifiedGovernancePrincipal } from '../auth';
import { presentProductView } from './presentation';
import { isHubView, type HubView } from './views';

export class InvalidHubRequest extends Error {}
/** Closed query: no caller-selected times, organisation, rendering operator or export. */
export function parseHubQuery(query: URLSearchParams, page = false): { record?: string } {
  for (const key of query.keys()) {
    if (!['mode', 'organisation_id', 'record'].includes(key) || query.getAll(key).length !== 1) throw new InvalidHubRequest();
  }
  if ((!page || query.has('mode')) && query.get('mode') !== 'PRODUCT_ASSURANCE') throw new InvalidHubRequest();
  if ((!page || query.has('organisation_id')) && query.get('organisation_id') !== 'null') throw new InvalidHubRequest();
  const record = query.get('record');
  if (record !== null && (!record.trim() || record.length > 512)) throw new InvalidHubRequest();
  return record ? { record } : {};
}
export function requireHubView(value: string): HubView {
  if (!isHubView(value)) throw new InvalidHubRequest();
  return value;
}

/** Authenticated repository read only. Session org is never a PRODUCT selector or a tenant read. No shared cache. */
export async function loadProductView(view: HubView, record?: string) {
  const principal = await requireVerifiedGovernancePrincipal();
  // Dashboard scripts run with apps/dashboard as cwd. Missing packaged Git/history yields S4 UNKNOWN, never a fallback pack.
  const root = resolve(process.cwd(), '../..');
  const coordinate = '2026-10-20T23:59:59Z';
  const access = { verified_organisation_id: null,
    access_context: { id: 'AUTHENTICATED_DASHBOARD_REPOSITORY_READ', version: 'TA-003-S7P.1',
      digest: sha256(JSON.stringify([principal.userId, principal.organisationId, principal.credentialEpoch, principal.issuedAtSeconds])) },
    authorize: () => true,
  } as const;
  const result = projectProductHub(readProductRepository(root), {
    mode: 'PRODUCT_ASSURANCE', organisation_id: null, effective_at: coordinate,
    recorded_cutoff: coordinate, generated_at: new Date().toISOString(),
  }, access);
  // Recheck actual cookie verification at release, including expiry during acquisition. No identity/session data is serialized.
  const release = await requireVerifiedGovernancePrincipal();
  if (release.userId !== principal.userId || release.organisationId !== principal.organisationId
    || release.credentialEpoch !== principal.credentialEpoch || release.issuedAtSeconds !== principal.issuedAtSeconds) {
    return { type: 'HUB_ACCESS_DENIED_V1' as const, mode: 'PRODUCT_ASSURANCE' as const, state: 'ACCESS_DENIED' as const };
  }
  return presentProductView(result, view, record);
}
