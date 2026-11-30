"""Dormant TA-002b local qualification adapter; no HTTP, DB, Talk or activation.

Only hash-admitted protected V3 fixture chunks may reach the encoder. Session
authority belongs to the unchanged caller/DB boundary, not to a local model.
"""
import hashlib
import importlib.metadata
import json
import math
import os
from pathlib import Path
import platform
import re
import socket
import sys
import time

from app import BoundaryError, QUALIFICATION, require_cuda

MODELS = {
    'bge': {'id': 'BAAI/bge-m3', 'revision': '5617a9f61b028005a4858fdac845db406aefb181',
            'weight': 'pytorch_model.bin', 'weight_hash': 'b5e0ce3470abf5ef3831aa1bd5553b486803e83251590ab7ff35a117cf6aad38',
            'pooling': 'cls', 'query_prefix': '', 'document_prefix': ''},
    'e5': {'id': 'intfloat/multilingual-e5-large', 'revision': '3d7cfbdacd47fdda877c5cd8a79fbcc4f2a574f3',
           'weight': 'model.safetensors', 'weight_hash': '020afdebf2762b29fcaf286629a96c3b3b65af241f6a08226b1cfee60a21def6',
           'pooling': 'mean', 'query_prefix': 'query: ', 'document_prefix': 'passage: '},
}
TENANT = '11111111-1111-4111-8111-111111111111'
REVISION = 'fad55c937667f036cc7af5b21d45efd8db1ed049'
SCHEMA = 'GOVIA_TA002B_EXACT_V3_TEXT_512_V1'
LIMIT = 512
DIMENSION = 1024


def digest(value):
    return hashlib.sha256(value if isinstance(value, bytes) else value.encode('utf-8')).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':'))


def space(key):
    model = MODELS[key]
    return {'projection_schema_version': SCHEMA + '_' + key.upper(), 'provider_id': 'LOCAL_GPU_TRANSFORMERS_TA002B',
            'model_id': model['id'], 'model_version': model['revision'], 'dimension': DIMENSION}


def validate_vector(vector):
    if (not isinstance(vector, list) or len(vector) != DIMENSION
            or any(type(v) not in (int, float) or not math.isfinite(v) for v in vector)
            or not any(v != 0 for v in vector)):
        raise BoundaryError('INVALID_QUERY_EMBEDDING')
    return vector


def deny_network():
    attempts = []
    def denied(*args, **kwargs):
        attempts.append('DENIED')
        raise BoundaryError('A4_NETWORK_DISABLED')
    socket.socket.connect = denied
    socket.socket.connect_ex = denied
    socket.create_connection = denied
    socket.getaddrinfo = denied
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1',
                      HF_HUB_DISABLE_IMPLICIT_TOKEN='1', TOKENIZERS_PARALLELISM='false',
                      HF_HUB_DISABLE_PROGRESS_BARS='1', DO_NOT_TRACK='1')
    return attempts


def verify_snapshot(snapshot, manifest, key):
    config = MODELS[key]
    snapshot = Path(snapshot)
    if (snapshot.name != config['revision'] or manifest['model_id'] != config['id']
            or manifest['model_version'] != config['revision'] or manifest['license'] != 'MIT'
            or manifest['dimension'] != DIMENSION):
        raise BoundaryError('UNADMITTED_MODEL')
    artifacts = {a['name']: a for a in manifest['artifacts']}
    common = {'README.md', 'config.json', 'modules.json', 'sentence_bert_config.json', 'tokenizer_config.json',
              'special_tokens_map.json', '1_Pooling/config.json', 'tokenizer.json', 'sentencepiece.bpe.model'}
    expected = common | {config['weight']} | ({'config_sentence_transformers.json'} if key == 'bge' else set())
    if set(artifacts) != expected or {p.relative_to(snapshot).as_posix() for p in snapshot.rglob('*') if p.is_file()} != expected:
        raise BoundaryError('ARTIFACT_SET_MISMATCH')
    if artifacts[config['weight']]['sha256'] != config['weight_hash']:
        raise BoundaryError('WEIGHTS_MISMATCH')
    for name, item in artifacts.items():
        file = snapshot / name
        if file.is_symlink() or file.stat().st_size != item['bytes']:
            raise BoundaryError('ARTIFACT_SIZE_MISMATCH')
        with file.open('rb') as handle:
            if hashlib.file_digest(handle, 'sha256').hexdigest() != item['sha256']:
                raise BoundaryError('ARTIFACT_HASH_MISMATCH')
    architecture = json.loads((snapshot / 'config.json').read_text())
    pooling = json.loads((snapshot / '1_Pooling/config.json').read_text())
    if (architecture.get('auto_map') or architecture['architectures'] != ['XLMRobertaModel']
            or architecture['hidden_size'] != DIMENSION or pooling['word_embedding_dimension'] != DIMENSION
            or pooling['pooling_mode_cls_token'] != (key == 'bge')
            or pooling['pooling_mode_mean_tokens'] != (key == 'e5')):
        raise BoundaryError('MODEL_RECIPE_DRIFT')


class LocalRuntime:
    def __init__(self, key, snapshot, manifest):
        if key not in MODELS:
            raise BoundaryError('UNADMITTED_MODEL')
        self.key, self.snapshot, self.manifest = key, Path(snapshot), manifest
        self.calls, self.latencies, self.token_counts = 0, [], []

    def load(self):
        if platform.python_version() != QUALIFICATION['python'] or sys.prefix == sys.base_prefix:
            raise BoundaryError('QUALIFIED_ISOLATED_PYTHON_REQUIRED')
        for name, version in QUALIFICATION.items():
            if name not in ('python', 'cuda_runtime') and importlib.metadata.version(name) != version:
                raise BoundaryError('RUNTIME_DEPENDENCY_DRIFT')
        verify_snapshot(self.snapshot, self.manifest, self.key)
        import torch
        from transformers import AutoModel, AutoTokenizer
        require_cuda(torch)
        self.torch = torch
        torch.set_num_threads(min(8, os.cpu_count() or 1))
        torch.set_float32_matmul_precision('highest')
        torch.backends.cuda.matmul.allow_tf32 = False
        torch.backends.cudnn.allow_tf32 = False
        torch.cuda.reset_peak_memory_stats(0)
        self.tokenizer = AutoTokenizer.from_pretrained(str(self.snapshot), local_files_only=True, trust_remote_code=False)
        # BGE publishes PyTorch weights at this revision. weights_only forbids
        # arbitrary pickle globals; no remote Python/custom module is admitted.
        self.model = AutoModel.from_pretrained(str(self.snapshot), local_files_only=True, trust_remote_code=False,
                                               use_safetensors=self.key == 'e5', weights_only=True)
        self.model = self.model.to('cuda:0').float().eval()
        self.verify_parameters()

    def verify_parameters(self):
        if not self.torch.cuda.is_available() or any(p.device.type != 'cuda' or p.device.index != 0
                or (p.is_floating_point() and p.dtype != self.torch.float32) for p in self.model.parameters()):
            raise BoundaryError('CUDA_FP32_REQUIRED')

    def encode(self, text, document=False):
        if not isinstance(text, str) or not text.strip() or len(text.encode('utf-8', errors='strict')) > 8192:
            raise BoundaryError('CONTENT_BOUND')
        config = MODELS[self.key]
        payload = config['document_prefix' if document else 'query_prefix'] + text
        features = self.tokenizer([payload], padding=False, truncation=False, return_tensors='pt')
        if features['input_ids'].shape[1] > LIMIT:
            raise BoundaryError('INPUT_EXCEEDS_MODEL_CONTEXT')
        self.verify_parameters()
        features = {k: v.to('cuda:0') for k, v in features.items()}
        started = time.perf_counter()
        with self.torch.inference_mode():
            hidden = self.model(**features).last_hidden_state
            if config['pooling'] == 'cls':
                embedding = hidden[:, 0]
            else:
                mask = features['attention_mask']
                embedding = hidden.masked_fill(~mask[..., None].bool(), 0).sum(1) / mask.sum(1)[..., None]
            embedding = self.torch.nn.functional.normalize(embedding, p=2, dim=1)
            self.torch.cuda.synchronize(0)
            if tuple(embedding.shape) != (1, DIMENSION) or embedding.dtype != self.torch.float32:
                raise BoundaryError('INVALID_QUERY_EMBEDDING')
            vector = validate_vector(embedding[0].cpu().tolist())
        elapsed = (time.perf_counter()-started)*1000
        self.calls += 1
        self.latencies.append(elapsed)
        self.token_counts.append(int(features['input_ids'].shape[1]))
        if elapsed > 5000 or self.torch.cuda.max_memory_allocated(0) > 4*1024**3:
            raise BoundaryError('RESOURCE_BOUND')
        return vector

    def health(self):
        return {'space': space(self.key), 'precision': 'FP32', 'device': 'cuda:0',
                'calls': self.calls, 'max_encode_ms': max(self.latencies, default=0),
                'max_tokens': max(self.token_counts, default=0),
                'peak_allocated_bytes': self.torch.cuda.max_memory_allocated(0),
                'peak_reserved_bytes': self.torch.cuda.max_memory_reserved(0)}


class AdmittedFixtureProvider:
    """Local fixture integrity gate, not a substitute for persisted session/SQL authorization."""
    def __init__(self, runtime, documents):
        self.runtime = runtime
        self.documents = {c['chunk_id']: canonical(c) for rows in documents.values() for c in rows}

    def document(self, chunk, tenant=TENANT):
        if (tenant != TENANT or self.documents.get(chunk.get('chunk_id')) != canonical(chunk)
                or chunk['origin']['organisation_id'] != tenant or chunk['origin']['revision'] != REVISION
                or len(chunk['text'].encode('utf-8')) > 1024):
            raise BoundaryError('SOURCE_NOT_ADMITTED')
        return validate_vector(self.runtime.encode(chunk['text'], document=True))

    def question(self, text, expected_space):
        if expected_space != space(self.runtime.key):
            raise BoundaryError('EXACT_SPACE_MISMATCH')
        return validate_vector(self.runtime.encode(text))


def cosine(left, right):
    validate_vector(left)
    validate_vector(right)
    return sum(a*b for a, b in zip(left, right))/math.sqrt(sum(a*a for a in left)*sum(b*b for b in right))


def dense_ranking(query, material):
    ranked = sorted(material, key=lambda row: (-cosine(query, row[1]), row[0]['chunk_id']))
    symbols = []
    for chunk, _ in ranked:
        if chunk['origin']['symbol'] not in symbols:
            symbols.append(chunk['origin']['symbol'])
    return symbols


def lexical_ranking(question, documents):
    # Frozen offline fixture adapter of talk.ts lexicalAgentLookup policy:
    # first 512 UTF-16 code units, unique Unicode alphanumeric tokens (2..48),
    # first 8, OR substring match on name/code, stable identity order, limit 5.
    # Here name/code are the admitted technical symbol's identifier. No new
    # BM25, TF-IDF, stemming, descriptions or privileged source is introduced.
    text = question.encode('utf-16-le', errors='surrogatepass')[:1024].decode('utf-16-le', errors='surrogatepass')
    tokens = list(dict.fromkeys(re.findall(r'[^\W_]{2,48}', text, flags=re.UNICODE)))[:8]
    if not tokens:
        return []
    symbols = {c['origin']['symbol'] for c in documents}
    return sorted(s for s in symbols if any(t.casefold() in s.casefold() for t in tokens))[:5]


def rrf(dense, lexical):
    if len(set(dense)) != len(dense) or len(set(lexical)) != len(lexical) or not set(lexical).issubset(dense):
        raise BoundaryError('INVALID_RRF_DOMAIN')
    values = {symbol: 1/(60+rank) for rank, symbol in enumerate(dense, 1)}
    for rank, symbol in enumerate(lexical, 1):
        values[symbol] += 1/(60+rank)
    return sorted(values, key=lambda symbol: (-values[symbol], dense.index(symbol), symbol))
