import { NextResponse } from 'next/server';
import { requireVerifiedGovernancePrincipal, SessionAuthenticationError } from '@/lib/auth';
import { InvalidHubRequest, loadProductView, parseHubQuery, requireHubView } from '@/lib/assurance-hub/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };
export async function GET(request: Request, context: { params: Promise<{ view: string }> }) {
  try {
    await requireVerifiedGovernancePrincipal();
    const { record } = parseHubQuery(new URL(request.url).searchParams);
    const view = requireHubView((await context.params).view);
    const result = await loadProductView(view, record);
    return NextResponse.json(result, { status: result.type === 'HUB_ACCESS_DENIED_V1' ? 403 : 200, headers });
  } catch (error) {
    if (error instanceof SessionAuthenticationError) return NextResponse.json({ type: 'HUB_ACCESS_DENIED_V1', mode: 'PRODUCT_ASSURANCE', state: 'ACCESS_DENIED' }, { status: 401, headers });
    if (error instanceof InvalidHubRequest) return NextResponse.json({ state: 'REJECTED', reason: 'INVALID_PRODUCT_REQUEST' }, { status: 400, headers });
    return NextResponse.json({ state: 'UNKNOWN', reason: 'PRODUCT_PROJECTION_UNAVAILABLE' }, { status: 503, headers });
  }
}
