/** Read-only local acquisition adapter. No network, credentials, cache or writes. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCT_PINS, type ProductArtifact } from './product-pack.ts';

export function readProductRepository(root: string): readonly ProductArtifact[] {
  return PRODUCT_PINS.map(pin => {
    let historical_body: string | null = null, selected_blob: string | null = null;
    let selection_commit: string | null = null, head_body: string | null = null, working_body: string | null = null;
    const git = (args: string[]) => execFileSync('git', args,
      { cwd: root, encoding: 'utf8', maxBuffer: 30 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      // rev-parse also proves the commit/path exists; the pure verifier recomputes both digests.
      selected_blob = git(['rev-parse', `${pin.selection_commit}:${pin.path}`]).trim();
      historical_body = git(['show', `${pin.selection_commit}:${pin.path}`]);
      selection_commit = pin.selection_commit;
    } catch { /* Unavailable history is a null dependency, never a fallback to HEAD. */ }
    try { head_body = git(['show', `HEAD:${pin.path}`]); } catch { /* Explicit missing HEAD input. */ }
    try { working_body = readFileSync(join(root, pin.path), 'utf8'); } catch { /* Explicit missing working input. */ }
    return Object.freeze({ path: pin.path, selection_commit, selected_blob, historical_body, head_body, working_body });
  });
}
