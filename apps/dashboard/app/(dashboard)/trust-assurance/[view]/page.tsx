import { renderHubPage, type HubSearchParams } from '@/lib/assurance-hub/page';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export default async function TrustAssuranceView({ params, searchParams }: {
  params: Promise<{ view: string }>; searchParams: Promise<HubSearchParams>;
}) {
  return renderHubPage((await params).view, searchParams);
}
