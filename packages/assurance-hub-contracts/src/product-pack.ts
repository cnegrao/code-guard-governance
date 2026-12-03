/** DEC-TA-003-S4-PINS. Pure verification; Git/filesystem acquisition lives separately. */
import { createHash } from 'node:crypto';
import contract from '../../../docs/trust-assurance/v1-hub-read-contract.json' with { type: 'json' };
import { array, nullable, object, requireContract, text, type Schema } from './schema.ts';

export const PRODUCT_PROJECTION_VERSION = 'TA-003-S4.1';
export const PRODUCT_DATA_PATHS = Object.freeze([
  'commercial-claims-register-v0', 'gap-register-v0', 'evidence-index-v0',
  'framework-crosswalk-v0', 'framework-source-catalog-v0', 'kpi-framework-v0',
  'award-readiness-matrix-v0', 'award-calendar-v0', 'v0-closure-errata-v1',
].flatMap(name => (name === 'framework-source-catalog-v0' ? ['json'] : ['json', 'md'])
  .map(extension => `docs/trust-assurance/${name}.${extension}`)));

export const PRODUCT_PINS = Object.freeze(contract.historical_inputs.map(pin => Object.freeze({ ...pin })));
export const lf = (value: string): string => value.replace(/\r\n/g, '\n');
export const sha256 = (value: string): string => createHash('sha256').update(value, 'utf8').digest('hex');
const gitBlob = (value: string): string => createHash('sha1')
  .update(`blob ${Buffer.byteLength(value, 'utf8')}\0`).update(value, 'utf8').digest('hex');

// Artifact bytes include whitespace/newlines and exceed the metadata text bound.
// Never trim bodies before either digest; normalize only CRLF for the LF hash.
const body: Schema<string> = value => {
  requireContract(typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= 30 * 1024 * 1024);
  return value;
};
const artifact = object({ path: text, selection_commit: nullable(text), selected_blob: nullable(text),
  historical_body: nullable(body), head_body: nullable(body), working_body: nullable(body) });
export type ProductArtifact = ReturnType<typeof artifact>;
export type ProductPinAudit = ReturnType<typeof auditProductPins>;

/** Bodies and selected_blob are acquired from selection_commit:path, never mutable latest. */
export function auditProductPins(input: unknown) {
  const values = array(artifact)(input);
  return Object.freeze(PRODUCT_PINS.map(pin => {
    const matches = values.filter(value => value.path === pin.path);
    const value = matches.length === 1 ? matches[0] : null;
    let reason: string | null = null;
    if (!value) reason = matches.length ? 'DUPLICATE_ARTIFACT' : 'MISSING_ARTIFACT';
    else if (value.selection_commit !== pin.selection_commit || value.selected_blob === null || value.historical_body === null)
      reason = 'HISTORICAL_PIN_UNAVAILABLE';
    else if (value.selected_blob !== pin.git_blob || gitBlob(value.historical_body) !== pin.git_blob)
      reason = 'HISTORICAL_BLOB_MISMATCH';
    else if (sha256(lf(value.historical_body)) !== pin.sha256_lf_utf8) reason = 'HISTORICAL_HASH_MISMATCH';
    const headEqual = value?.head_body != null && sha256(lf(value.head_body)) === pin.sha256_lf_utf8;
    const projectionInput = PRODUCT_DATA_PATHS.includes(pin.path);
    if (!reason && projectionInput && !headEqual)
      reason = value?.head_body == null ? 'CURRENT_DATA_MISSING' : 'CURRENT_DATA_HASH_MISMATCH';
    if (!reason && projectionInput && (value?.working_body == null || sha256(lf(value.working_body)) !== pin.sha256_lf_utf8))
      reason = value?.working_body == null ? 'WORKING_DATA_MISSING' : 'WORKING_DATA_HASH_MISMATCH';
    return Object.freeze({ ...pin, projection_input: projectionInput, historical_integrity: reason === null
      || reason.startsWith('CURRENT_DATA_') || reason.startsWith('WORKING_DATA_'),
    head_equal: headEqual, reason });
  }));
}

export function readProductDocuments(input: unknown) {
  const values = array(artifact)(input);
  const audit = auditProductPins(values);
  if (values.some(value => !PRODUCT_PINS.some(pin => pin.path === value.path)))
    return { state: 'UNKNOWN' as const, reason_codes: ['UNLISTED_ARTIFACT'], audit };
  const failed = audit.filter(pin => pin.reason !== null);
  if (failed.length) return { state: 'UNKNOWN' as const, reason_codes: failed.map(pin => `${pin.reason}:${pin.path}`), audit };
  // Only admitted DATA JSON is decoded; verification scripts and historical code are never executed.
  const documents: Record<string, unknown> = {};
  for (const path of PRODUCT_DATA_PATHS.filter(path => path.endsWith('.json'))) {
    const body = values.find(value => value.path === path)!.head_body!;
    documents[path] = JSON.parse(body);
  }
  return { state: 'KNOWN' as const, documents, audit };
}
