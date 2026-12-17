# SIMLAB: Robotik AI gateway (v5.5.1) — sign-in required, per-account and per-address quotas, origin/path/model/size limits,
# answer length cap, no streaming, token cache, nothing about questions or answers written to the log. Fake Ollama + fake Supabase auth.
import json, os, subprocess, sys, time, threading, base64, urllib.request, urllib.error
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
GW = os.path.join(ROOT, 'deploy', 'ai-gateway', 'gateway.py')
R, errs, auth_calls, seen_upstream = {}, [], [], []
class Ollama(BaseHTTPRequestHandler):
    def log_message(s, *a): pass
    def j(s, o): b = json.dumps(o).encode(); s.send_response(200); s.send_header('Content-Type', 'application/json'); s.end_headers(); s.wfile.write(b)
    def do_GET(s): s.j({'models': [{'name': 'phi4-mini:latest'}, {'name': 'secret-model'}]})
    def do_POST(s):
        b = json.loads(s.rfile.read(int(s.headers['Content-Length']))); seen_upstream.append(b)
        if s.path == '/api/embed': return s.j({'embeddings': [[0.1] * 3 for _ in b['input']]})
        s.j({'message': {'role': 'assistant', 'content': 'A' * 9000}, 'context': [1, 2, 3]})
class Auth(BaseHTTPRequestHandler):
    def log_message(s, *a): pass
    def do_GET(s):
        tok = (s.headers.get('Authorization') or '')[7:]; auth_calls.append(1)
        users = {'good-alice': 'u-alice', 'good-bob': 'u-bob'}
        sig = tok.split('.')[-1] if tok.count('.') == 2 else ''
        if s.headers.get('apikey') != 'anon-key' or sig not in users: s.send_response(401); s.end_headers(); return
        b = json.dumps({'id': users[sig]}).encode(); s.send_response(200); s.send_header('Content-Type', 'application/json'); s.end_headers(); s.wfile.write(b)
for port, H in ((9931, Ollama), (9932, Auth)): threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever, daemon=True).start()
ISS = 'http://127.0.0.1:9932'
def jwt(sig, exp=None, iss=ISS + '/auth/v1'):
    e = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
    return e({'alg': 'ES256'}) + '.' + e({'iss': iss, 'exp': exp or time.time() + 3600, 'sub': 'x'}) + '.' + sig
env = dict(os.environ, OLLAMA_URL='http://127.0.0.1:9931', PORT='9933', AUTH_MODE='supabase', SUPABASE_PROJECTS=ISS + '=anon-key', USER_LIMIT_PER_MINUTE='3',
           LIMIT_PER_MINUTE='50', MAX_ANSWER_CHARS='500', MAX_BODY_BYTES='20000', ALLOWED_MODELS='phi4-mini,nomic-embed-text')
gw = subprocess.Popen([sys.executable, '-u', GW], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True); time.sleep(1.2)
O = 'https://robotikfix.github.io'
def call(path, body=None, origin=O, tok=None, method=None):
    h = {'Content-Type': 'application/json'}
    if origin: h['Origin'] = origin
    if tok: h['Authorization'] = 'Bearer ' + tok
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request('http://127.0.0.1:9933' + path, data=data, headers=h, method=method or ('POST' if data else 'GET'))
    try:
        with urllib.request.urlopen(req, timeout=10) as r: return r.status, json.loads(r.read() or b'{}'), dict(r.headers)
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b'{}'), dict(e.headers)
chat = lambda tok, model='phi4-mini', **k: call('/api/chat', {'model': model, 'stream': True, 'options': {'num_predict': 99999}, 'messages': [{'role': 'user', 'content': 'SECRET-QUESTION brake noise'}]}, tok=tok, **k)
A, B = jwt('good-alice'), jwt('good-bob')
try:
    R['no_origin_refused'] = chat(A, origin=None)[0] == 403
    R['other_site_refused'] = chat(A, origin='https://evil.example')[0] == 403
    R['no_signin_401'] = chat(None)[0] == 401
    R['tags_need_signin_too'] = call('/api/tags')[0] == 401
    R['forged_token_401'] = chat(jwt('forged'))[0] == 401
    R['expired_token_401'] = chat(jwt('good-alice', exp=time.time() - 10))[0] == 401
    R['other_project_token_401'] = chat(jwt('good-alice', iss='https://someone-else.supabase.co/auth/v1'))[0] == 401
    st, b, h = chat(A)
    R['signed_in_answer'] = st == 200 and h.get('Access-Control-Allow-Origin') == O
    R['answer_length_capped'] = len(b['message']['content']) == 500
    R['streaming_off_tokens_capped'] = seen_upstream[-1]['stream'] is False and seen_upstream[-1]['options']['num_predict'] <= 900
    R['tags_filtered_to_allowed_models'] = [m['name'] for m in call('/api/tags', tok=A)[1]['models']] == ['phi4-mini:latest']
    R['model_not_allowed'] = chat(A, model='secret-model')[0] == 400
    R['pull_blocked'] = call('/api/pull', {'name': 'x'}, tok=A)[0] == 404
    R['too_big_refused'] = call('/api/chat', {'model': 'phi4-mini', 'messages': [{'role': 'user', 'content': 'x' * 30000}]}, tok=A)[0] == 413
    R['too_many_messages_refused'] = call('/api/chat', {'model': 'phi4-mini', 'messages': [{'role': 'user', 'content': 'x'}] * 25}, tok=A)[0] == 400
    before = len(auth_calls); chat(A); R['token_check_cached'] = len(auth_calls) == before
    codes = [chat(A)[0] for _ in range(3)]
    R['per_account_quota'] = 429 in codes
    R['other_account_not_affected'] = chat(B)[0] == 200
    R['preflight_allows_auth_header'] = 'Authorization' in call('/api/chat', origin=O, method='OPTIONS')[2].get('Access-Control-Allow-Headers', '')
    h = call('/health')[1]; R['health_counts_only'] = set(h['counts']) == {'ok', 'refused', 'busy', 'errors', 'unauthorised'}
finally:
    gw.terminate(); log = gw.communicate(timeout=5)[0]
R['log_has_no_questions_or_answers'] = 'SECRET-QUESTION' not in log and 'AAAA' not in log and 'good-alice' not in log
for k, v in R.items(): print(k, '=>', v)
bad = [k for k, v in R.items() if v is not True]
print('\n'.join(errs + ['FAILED: ' + k for k in bad]) or 'NO ERRORS')
