import { requireVerifiedGovernancePrincipal, SessionAuthenticationError } from '../auth';
import { HubFailure, ProductHub } from '../../components/assurance-hub/ProductHub';
import { InvalidHubRequest, loadProductView, parseHubQuery, requireHubView } from './server';

export type HubSearchParams = Record<string, string | string[] | undefined>;
export async function renderHubPage(view: string, searchParams: Promise<HubSearchParams>) {
  try {
    await requireVerifiedGovernancePrincipal();
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams)) {
      if (Array.isArray(value)) value.forEach(v => query.append(key, v));
      else if (value !== undefined) query.append(key, value);
    }
    const { record } = parseHubQuery(query, true);
    return <ProductHub result={await loadProductView(requireHubView(view), record)} />;
  } catch (error) {
    if (error instanceof SessionAuthenticationError) return <HubFailure state="ACCESS_DENIED" reason="A valid dashboard session is required. No record existence or count is disclosed." />;
    if (error instanceof InvalidHubRequest) return <HubFailure state="REJECTED" reason="Invalid PRODUCT request. This candidate accepts PRODUCT_ASSURANCE with organisation_id=null only." />;
    return <HubFailure state="UNKNOWN" reason="Product projection unavailable; no absence or zero is inferred." />;
  }
}
