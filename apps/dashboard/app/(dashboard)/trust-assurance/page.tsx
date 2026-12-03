import { renderHubPage, type HubSearchParams } from '@/lib/assurance-hub/page';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export default async function TrustAssurance({ searchParams }: { searchParams: Promise<HubSearchParams> }) {
  return renderHubPage('overview', searchParams);
}
