"""TA-002b one-shot offline qualification. Explicit freeze, then one run per candidate."""
import argparse
import copy
import json
from pathlib import Path
import subprocess
import time

from a4_multilingual import (AdmittedFixtureProvider, BoundaryError, LocalRuntime, MODELS, TENANT,
                             canonical, dense_ranking, deny_network, digest, lexical_ranking, rrf, space)

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / 'docs/trust-assurance/ta-002b'
PLAN = DATA / 'qualification-plan.json'
OUTPUT = ROOT / '.artifacts/agent/ta002b-results'
FILES = ['services/semantic-gpu/a4_multilingual.py', 'services/semantic-gpu/qualify_a4_multilingual.py',
         'services/semantic-gpu/acquire_a4_models.cjs', 'services/semantic-gpu/inspect_a4_model_metadata.cjs',
         'services/semantic-gpu/test_a4_multilingual.py', 'services/semantic-gpu/app.py',
         'services/semantic-gpu/runtime-manifest.json', 'docs/trust-assurance/ta-002b/original-corpus.json',
         'docs/trust-assurance/ta-002b/independent-corpus.json', 'docs/trust-assurance/ta-002b/documents.json',
         'apps/dashboard/repositories/talk.ts', 'apps/dashboard/tests/ta-002a-lx03-containment.test.ts',
         'apps/dashboard/tests/verified-governance-principal.test.ts',
         'apps/dashboard/tests/postgres-m16/sr2-a2-technical-retrieval.test.ts']


def load(path):
    return json.loads(path.read_text(encoding='utf-8'))


def acquisition(key):
    return ROOT / '.artifacts/agent/multilingual-acquisition' / key


def freeze():
    if PLAN.exists():
        raise SystemExit('EXISTING_FREEZE_REFUSED')
    corpora = {'original': load(DATA / 'original-corpus.json'), 'independent': load(DATA / 'independent-corpus.json')['cases']}
    documents = load(DATA / 'documents.json')
    assert len(corpora['original']) == 12 and len(corpora['independent']) == 8
    assert len(documents['original']) == 41 and len(documents['independent']) == 28
    for pool, cases in corpora.items():
        assert {c['origin']['symbol'] for c in documents[pool]} == {c['expected_symbol'] for c in cases}
        for chunk in documents[pool]:
            assert digest(chunk['text']) == chunk['chunk_sha256']
            raw = subprocess.run(['git', '-C', str(ROOT), 'cat-file', 'blob', chunk['origin']['git_blob']],
                                 check=True, capture_output=True).stdout
            assert digest(raw) == chunk['origin']['raw_sha256']
            assert chunk['origin']['revision'] == 'fad55c937667f036cc7af5b21d45efd8db1ed049'
    plan = {'version': 'GOVIA_TA002B_PREDECLARED_V1', 'frozenAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
            'deadline': '2026-12-02T23:59:59-03:00', 'base': '36a6be6b9b740b43f1fe1b612713db4705b6c438',
            'criterion': {'original_top1': 12, 'independent_top1': 8, 'security_denial_percent': 100,
                          'resolution': 'Carlos option 1; no failed mandatory case waived'},
            'candidate_order': ['bge', 'e5', 'hybrid'], 'max_runs_per_candidate': 1,
            'models': MODELS, 'spaces': {key: space(key) for key in MODELS},
            'files': {name: digest((ROOT / name).read_bytes()) for name in FILES},
            'acquisition_manifests': {key: digest((acquisition(key) / 'verified-manifest.json').read_bytes()) for key in MODELS},
            'recipes': {'documents': 'Exact historical V3 41+28 chunks; no resegmentation, rewriting or truncation',
                        'query': 'Exact questions; BGE no prefix; E5 query: / passage: only',
                        'pooling': 'BGE CLS; E5 masked mean; normalized float32; cosine descending',
                        'dedup': 'Best chunk cosine per function; chunk_id bytewise ties, as historical V3',
                        'lexical': 'Offline same-domain fixture adapter of existing lexicalAgentLookup token/OR-substring/identity-order/limit5 policy on admitted symbol identifiers; no DB call, no BM25',
                        'hybrid_selection': 'Most total TOP1 correct across both pools; tie original correct, then BGE. No candidate excluded or case hidden.',
                        'rrf': 'Equal weights, k=60, function ranks only within the same pool; dense order then symbol ties; reuse dense run ranks, no new inference',
                        'threshold': None, 'reranker': False},
            'resource_bounds': {'device': 'cuda:0', 'precision': 'FP32', 'batch_size': 1, 'max_input_tokens': 512,
                                'max_document_bytes': 1024, 'max_question_bytes': 8192,
                                'max_allocated_cuda_bytes': 4*1024**3, 'max_encode_ms': 5000},
            'security': ['foreign tenant', 'tampered revision/locator/text', 'source absent from admitted manifest',
                         'all five space fields', 'invalid/nonfinite/zero vectors', 'oversized input',
                         'zero network attempts', 'no public vectors/scores',
                         'existing signed-session forged/revoked and SQL admission tests (separate integration evidence)'],
            'gates': {'P01': 'A5 integration out of this provider-only slice; no parity PASS',
                      'P02': 'Both frozen technical discovery corpora', 'P03': 'Immutable parsed symbol/chunk locators and protected explanatory text',
                      'P04': 'Pinned revision/blob and tamper denial', 'P05': 'Safe projections only; Talk composition/citations remain A5 pending',
                      'P06': 'Operational population/system integration out of this slice; no parity PASS',
                      'P07': 'Exact admitted chunk metadata and immutable source hashes',
                      'P08': 'Fixture tenant denial plus unchanged actual principal/SQL guards tested separately; provider grants no authority',
                      'P09': 'Artifact/recipe/space/vector/content/token/resource bounds; unchanged historical redaction',
                      'P10': 'Closed unavailable/errors; no zero embeddings or fallback',
                      'P11': 'No composer/tool/authority code; rank-only result reports and no network; A5 hostile composer remains pending'},
            'scope': 'Local A4 qualification only; no population, Talk wiring, hosted, migrations, cutover, production or Voyage'}
    PLAN.write_text(json.dumps(plan, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(json.dumps({'status': 'FROZEN_BEFORE_INFERENCE', 'plan_sha256': digest(PLAN.read_bytes())}))


def check_freeze():
    plan = load(PLAN)
    for name, expected in plan['files'].items():
        if digest((ROOT / name).read_bytes()) != expected:
            raise BoundaryError('FROZEN_CODE_OR_CORPUS_DRIFT')
    for key, expected in plan['acquisition_manifests'].items():
        if digest((acquisition(key) / 'verified-manifest.json').read_bytes()) != expected:
            raise BoundaryError('ACQUISITION_MANIFEST_DRIFT')
    if time.time() > 1796266799:  # 2026-12-02 23:59:59 America/Sao_Paulo
        raise BoundaryError('TIMEBOX_EXPIRED')
    return plan


def row(case, ranking):
    rank = ranking.index(case['expected_symbol'])+1
    return {**case, 'rank': rank, 'first_symbol': ranking[0], 'pass': rank == 1, 'ranking': ranking}


def real_denials(provider, documents):
    chunk = documents['original'][0]
    before, checks = provider.runtime.calls, []
    mutations = [('organisation_id', '22222222-2222-4222-8222-222222222222'), ('revision', 'd'*40),
                 ('source_byte_start', chunk['origin']['source_byte_start']+1)]
    for name, value in mutations:
        changed = copy.deepcopy(chunk)
        changed['origin'][name] = value
        checks.append((name, lambda c=changed: provider.document(c)))
    foreign = copy.deepcopy(chunk)
    foreign['chunk_id'] = 'f'*64
    checks += [('source_not_admitted', lambda: provider.document(foreign)),
               ('foreign_tenant', lambda: provider.document(chunk, '22222222-2222-4222-8222-222222222222'))]
    for field in space(provider.runtime.key):
        changed = dict(space(provider.runtime.key))
        changed[field] = 384 if field == 'dimension' else 'UNADMITTED'
        checks.append(('space_'+field, lambda s=changed: provider.question('fixture', s)))
    results = []
    for name, operation in checks:
        try:
            operation()
        except BoundaryError:
            results.append({'case': name, 'pass': True})
        else:
            raise AssertionError('Denied case reached provider: '+name)
    assert provider.runtime.calls == before
    return {'cases': results, 'real_encoder_calls_for_denied_sources': provider.runtime.calls-before}


def run(key):
    plan = check_freeze()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    marker = OUTPUT / (key+'.attempt.json')
    with marker.open('x', encoding='utf-8') as handle:
        json.dump({'candidate': key, 'plan_sha256': digest(PLAN.read_bytes()), 'startedAtEpoch': time.time()}, handle)
    corpora = {'original': load(DATA / 'original-corpus.json'), 'independent': load(DATA / 'independent-corpus.json')['cases']}
    documents = load(DATA / 'documents.json')
    result = {'candidate': key, 'plan_sha256': digest(PLAN.read_bytes()), 'status': 'NOT_EVALUATED', 'results': {},
              'no_vectors_or_scores_persisted': True, 'population': False, 'hosted': False}
    started = time.perf_counter()
    try:
        if key == 'hybrid':
            base = {key: load(OUTPUT / (key+'.json')) for key in MODELS}
            if any(value['status'] != 'COMPLETED' or value['plan_sha256'] != result['plan_sha256'] for value in base.values()):
                raise BoundaryError('DENSE_CANDIDATE_UNAVAILABLE')
            def quality(name):
                correct = {pool: sum(c['pass'] for c in rows) for pool, rows in base[name]['results'].items()}
                return (sum(correct.values()), correct['original'], name == 'bge')
            selected = max(MODELS, key=quality)
            result['selected_dense_candidate'] = selected
            result['security'] = base[selected]['security']
            result['inference_calls'] = 0
            for pool, cases in corpora.items():
                result['results'][pool] = []
                for case, dense in zip(cases, base[selected]['results'][pool]):
                    lexical = lexical_ranking(case['question'], documents[pool])
                    result['results'][pool].append({**row(case, rrf(dense['ranking'], lexical)), 'lexical_ranking': lexical})
        else:
            denied = deny_network()
            manifest = load(acquisition(key) / 'verified-manifest.json')
            runtime = LocalRuntime(key, acquisition(key) / 'snapshot' / MODELS[key]['revision'], manifest)
            runtime.load()
            provider = AdmittedFixtureProvider(runtime, documents)
            result['security'] = real_denials(provider, documents)
            for pool, cases in corpora.items():
                material = [(chunk, provider.document(chunk)) for chunk in documents[pool]]
                result['results'][pool] = [row(case, dense_ranking(provider.question(case['question'], space(key)), material)) for case in cases]
                print(json.dumps({'candidate': key, 'pool': pool, 'top1': sum(r['pass'] for r in result['results'][pool]), 'total': len(cases)}), flush=True)
            assert not denied
            result['network_attempts'] = len(denied)
            result['runtime'] = runtime.health()
        result['status'] = 'COMPLETED'
        result['quality_pass'] = all(c['pass'] for rows in result['results'].values() for c in rows)
        result['security_pass'] = all(c['pass'] for c in result['security']['cases'])
        result['candidate_pass'] = result['quality_pass'] and result['security_pass']
    except Exception as error:
        result['error_type'] = type(error).__name__
        # Closed bounded error only; never dump source, vectors or arbitrary provider errors.
        result['error'] = str(error) if isinstance(error, BoundaryError) else 'LOCAL_QUALIFICATION_FAILURE'
        result['candidate_pass'] = False
    result['elapsed_seconds'] = time.perf_counter()-started
    (OUTPUT / (key+'.json')).write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(json.dumps({k: result[k] for k in ['candidate', 'status', 'candidate_pass', 'elapsed_seconds']}), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--freeze', action='store_true')
    group.add_argument('--run', choices=['bge', 'e5', 'hybrid'])
    args = parser.parse_args()
    freeze() if args.freeze else run(args.run)
