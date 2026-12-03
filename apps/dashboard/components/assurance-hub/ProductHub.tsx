import Link from 'next/link';
import type { ProductViewResult, HubRecord } from '@/lib/assurance-hub/presentation';
import { HUB_VIEWS, hubHref, INTERNAL_CANDIDATE_BANNER, type HubView } from '@/lib/assurance-hub/views';

export function HubBanner() {
  return <div role="note" className="sticky top-0 z-10 rounded-lg border border-warning/40 bg-surface-dark p-4 text-warning">
    <p className="font-semibold">{INTERNAL_CANDIDATE_BANNER}</p>
    <p className="text-sm mt-1">Exposure: HOLD · PRODUCT_ASSURANCE · organisation_id: null</p>
  </div>;
}
export function HubFailure({ state, reason }: { state: string; reason: string }) {
  return <div className="space-y-6"><HubBanner /><h1 className="text-2xl font-semibold">Trust &amp; Assurance</h1>
    <p role="alert" className="rounded-lg border border-border-dark p-5 text-gray-300">{state} — {reason}</p></div>;
}
function RecordCard({ record }: { record: HubRecord }) {
  return <article id={record.id} className="rounded-xl border border-border-dark bg-surface-dark p-5 space-y-4 min-w-0">
    <div><p className="text-xs text-gray-400 break-all">{record.id}</p><h3 className="font-semibold mt-1">{record.title}</h3></div>
    <dl className="grid gap-3 sm:grid-cols-2">
      {record.fields.map((field, index) => <div key={`${field.name}-${index}`} className="min-w-0">
        <dt className="text-xs text-gray-400">{field.name.replaceAll('_', ' ')}</dt>
        <dd className="text-sm mt-1 break-words whitespace-pre-wrap">{field.value === null
          ? <span className="text-warning">UNKNOWN — no value supplied by the pinned source</span>
          : Array.isArray(field.value) ? (field.value.length ? <ul className="space-y-1">{field.value.map((v, i) => <li key={i}>{v}</li>)}</ul>
            : 'No entries in this pinned field; no assessment implied.') : field.value}</dd>
      </div>)}
    </dl>
    <details className="text-sm border-t border-border-dark pt-3">
      <summary className="cursor-pointer text-primary">Provenance &amp; limitations</summary>
      <ul className="mt-3 space-y-2 text-gray-300">{record.limitations.map((text, i) => <li key={i}>{text}</li>)}</ul>
      <ul className="mt-3 space-y-2 text-xs text-gray-400 break-all">{record.provenance.map((p, i) => <li key={i}>{p.id} · version {p.version} · SHA-256 {p.digest}</li>)}</ul>
    </details>
    {record.links.length > 0 && <details className="text-sm"><summary className="cursor-pointer text-primary">Exact related records</summary>
      <ul className="mt-2 flex flex-wrap gap-3">{record.links.map((link, i) => <li key={i}><Link className="text-primary underline break-all" href={hubHref(link.view, link.record)}>{link.record}</Link></li>)}</ul>
    </details>}
  </article>;
}
export function ProductHub({ result }: { result: ProductViewResult }) {
  if (result.type === 'HUB_ACCESS_DENIED_V1') return <HubFailure state="ACCESS_DENIED" reason="Access was denied; no record existence or count is disclosed." />;
  return <div className="space-y-6 max-w-7xl mx-auto">
    <HubBanner />
    <header><p className="text-xs uppercase tracking-widest text-gray-400">Trust &amp; Assurance / PRODUCT</p>
      <h1 className="text-3xl font-semibold mt-2">{HUB_VIEWS[result.view][0]} · {HUB_VIEWS[result.view][1]}</h1>
      <p className="text-gray-400 mt-2">Pinned product references and independent assurance states</p></header>
    <nav aria-label="Trust and Assurance views" className="flex flex-wrap gap-2">{Object.entries(HUB_VIEWS).map(([view, [letter, label]]) =>
      <Link key={view} href={hubHref(view as HubView)} aria-current={view === result.view ? 'page' : undefined}
        className={`px-3 py-2 rounded-lg border text-sm ${view === result.view ? 'border-primary text-primary bg-primary/10' : 'border-border-dark text-gray-300'}`}>{letter} · {label}</Link>)}</nav>
    <div className="rounded-xl border border-border-dark p-4 text-sm space-y-2">
      <p>Projection: {result.state} · Assessment: {result.assessment.state} · Acquisition: {result.acquisition.state} · Dependency: {result.dependency_validity.state}</p>
      <p>Database snapshot: {result.snapshot.state} — {result.snapshot.reason_codes.join('; ')}</p>
      {[...result.reason_codes, ...result.acquisition.reason_codes, ...result.dependency_validity.reason_codes, ...result.assessment.reason_codes].map((r, i) => <p key={i} className="text-warning break-words">{r}</p>)}
      {result.pending.map(p => <p key={p.section} className="text-warning">{p.section}: {p.state} — {p.reason}</p>)}
      {result.exposure.reason_codes.map(r => <p key={r} className="text-warning">HOLD — {r}</p>)}
    </div>
    <details className="rounded-xl border border-border-dark p-4 text-sm"><summary className="cursor-pointer text-primary">Exposure dependencies for this view — HOLD</summary>
      <p className="text-gray-400 mt-3">Historical inputs; ambient navigation, demo and exports require separate exposure acceptance. This panel grants no containment or publication approval.</p>
      <ul className="space-y-2 mt-3">{result.legacy_exposure_inputs.map(input => <li key={input.id}>
        <Link className="text-primary underline" href={hubHref('gaps', input.id)}>{input.id}</Link>: {input.state} — {input.reason}
      </li>)}</ul>
    </details>
    <form method="get" className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="mode" value="PRODUCT_ASSURANCE" /><input type="hidden" name="organisation_id" value="null" />
      <label className="text-sm text-gray-300">Exact record ID<input name="record" maxLength={512} required className="block mt-1 rounded-lg border border-border-dark bg-surface-dark px-3 py-2 text-white" /></label>
      <button className="rounded-lg border border-primary px-3 py-2 text-sm text-primary">Find record</button>
      <Link href={hubHref(result.view)} className="px-3 py-2 text-sm text-gray-300 underline">Full pinned view</Link>
    </form>
    {result.sections === null ? <p role="alert" className="text-warning">UNKNOWN — source, pin or exact record unavailable. No absence or zero is inferred.</p>
      : result.sections.map(section => <section key={section.id} aria-labelledby={`section-${section.id}`} className="space-y-4">
        <div className="border-l-2 border-primary pl-4"><h2 id={`section-${section.id}`} className="text-xl font-semibold">{section.title}</h2>
          <p className="text-xs text-gray-400 mt-1">{section.id}</p><p className="text-sm text-gray-400 mt-2">{section.boundary}</p>
          {section.id === 'ASSURANCE_GAPS' && <p className="text-sm mt-2">Historical S2 assurance gaps: {section.records.length} OPEN records shown</p>}
          {section.id === 'PRESENTATION_EXPOSURE_GATES' && <p className="text-sm mt-2">Known E1 exposure members shown: {section.records.length} · open universe, not exhaustive</p>}
        </div>
        <div className="space-y-4">{section.records.map(record => <RecordCard key={record.id} record={record} />)}</div>
      </section>)}
    <details className="rounded-xl border border-border-dark p-4 text-sm"><summary className="cursor-pointer text-primary">Projection version, source pins &amp; limitations</summary>
      <div className="mt-3 space-y-2 text-gray-300 break-all"><p>{result.projection_ref.id} · {result.projection_version} · {result.projection_ref.digest}</p>
        <p>Authority: {result.authority.source_class} · {result.authority.original_authority_ref.id}</p>
        <p>Effective at: {result.effective_at}</p><p>Recorded cutoff: {result.recorded_cutoff}</p><p>Generated at: {result.generated_at} (not evidence currency)</p>
        <ul className="space-y-2">{result.limitations.map((l, i) => <li key={i}>{l}</li>)}</ul>
        <ul className="space-y-2 text-xs">{result.source_pins.map(p => <li key={p.ref.id}>{p.read_id} · {p.source_class} · {p.original_authority_class} · {p.original_trust_state} · {p.ref.id} · blob {p.ref.version} · SHA-256 {p.ref.digest}</li>)}</ul>
      </div>
    </details>
  </div>;
}
