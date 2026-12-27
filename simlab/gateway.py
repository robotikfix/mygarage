"""SIMLAB mini-Supabase gateway.

Serves the MyGarage files and emulates the parts of Supabase the apps use, on top of a REAL PostgreSQL 16 database
that has the real migrations installed. Every REST/RPC/storage call runs as the caller's database role
(anon / authenticated / service_role) with auth.uid() set, so Row Level Security and the SQL functions are the
ones being tested — not a mock. Edge functions are forwarded to the real handler code running in Deno (serve.ts).

  /auth/v1/signup · /auth/v1/token (password, refresh_token) · /auth/v1/user
  /auth/v1/factors (TOTP enrol) · /factors/<id>/challenge · /factors/<id>/verify (real RFC 6238 codes → aal2 session) · DELETE /factors/<id>
  /rest/v1/<table>  GET (select, embedding, filters, order, limit) · POST (insert / upsert) · PATCH
  /rest/v1/rpc/<fn> POST
  /storage/v1/object/<bucket>/<path> POST · /object/authenticated/... GET · /object/sign/... POST · /object/signed/... GET
  /functions/v1/<name>  → Deno (simlab/edge/serve.ts)
  /config.js        → test configuration (the real config.js is never read)

For SIMLAB only. Not a production component.
"""
import json, os, re, secrets, sys, threading, urllib.parse, urllib.request, hashlib, http.server
import psycopg2, psycopg2.extras
from psycopg2 import sql

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
DSN = os.environ.get('SIMLAB_DSN', 'host=/tmp/pg port=5544 user=postgres dbname=simlab_e2e')
PORT = int(os.environ.get('SIMLAB_PORT', '8090'))
DENO = os.environ.get('SIMLAB_DENO', 'http://127.0.0.1:8091')
ANON, SERVICE = 'simlab-anon-key', 'simlab-service-key'
OFFLINE_PUBLIC_JWK = json.loads(os.environ.get('OFFLINE_PUBLIC_JWK', 'null'))
TOKENS = {}            # access token -> uid
PAIR = {}              # access token -> its refresh token (sign-out cancels both)
REFRESH = {}           # refresh token -> uid
FILES = {}             # (bucket, path) -> (bytes, mime)
SIGNED = {}            # signed token -> (bucket, path)
LOCK = threading.Lock()
AAL = {}               # access/refresh token -> 'aal1' | 'aal2' (what Supabase Auth puts in the token's aal claim)
FACTORS = {}           # uid -> [{id, secret, status}]
CHALLENGES = {}        # challenge id -> factor id
CTX = threading.local()
import base64, hmac, struct, time
def totp(secret, t=None, step=30):
    k = base64.b32decode(secret + '=' * (-len(secret) % 8)); c = int((t or time.time()) // step)
    h = hmac.new(k, struct.pack('>Q', c), 'sha1').digest(); o = h[-1] & 15
    return '%06d' % ((struct.unpack('>I', h[o:o + 4])[0] & 0x7fffffff) % 1000000)
psycopg2.extras.register_uuid()

def db():
    c = psycopg2.connect(DSN); c.autocommit = False; return c

def run(role, uid, q, args=None, fetch=True):
    """Run one statement as the caller's role, inside a transaction, the way PostgREST does."""
    c = db()
    try:
        with c.cursor() as cur:
            cur.execute(sql.SQL('set local role {}').format(sql.Identifier(role)))
            cur.execute("select set_config('test.uid', %s, true), set_config('test.role', %s, true), set_config('request.jwt.claims', %s, true)",
                        (uid or '', role if role != 'authenticated' else '', json.dumps({'sub': uid, 'role': role, 'aal': getattr(CTX, 'aal', 'aal1') if uid else 'aal1'})))
            cur.execute(q, args)
            rows = cur.fetchall() if fetch and cur.description else None
            cols = [d[0] for d in cur.description] if cur.description else []
        c.commit(); return cols, rows
    except psycopg2.Error as e:
        c.rollback(); raise
    finally:
        c.close()

def ident(s):
    if not re.fullmatch(r'[a-z_][a-z0-9_]*', s or ''): raise ValueError('bad identifier ' + str(s))
    return sql.Identifier(s)

def caller(headers):
    key = headers.get('apikey') or ''
    auth = (headers.get('Authorization') or '').replace('Bearer ', '')
    if auth == SERVICE or key == SERVICE and not auth: return 'service_role', None
    if auth in TOKENS: CTX.aal = AAL.get(auth, 'aal1'); return 'authenticated', TOKENS[auth]
    if auth in ('', ANON) and key in (ANON, SERVICE): return 'anon', None
    return None, None

def split_top(s):
    out, depth, cur = [], 0, ''
    for ch in s:
        if ch == '(' : depth += 1
        if ch == ')' : depth -= 1
        if ch == ',' and depth == 0: out.append(cur); cur = ''
        else: cur += ch
    if cur: out.append(cur)
    return out

FK_CACHE = {}
def fk_between(a, b):
    """Return ('parent', fk_col_on_a) when a.fk -> b, or ('child', fk_col_on_b) when b.fk -> a."""
    k = (a, b)
    if k in FK_CACHE: return FK_CACHE[k]
    q = """select cl.relname, att.attname, rcl.relname from pg_constraint con join pg_class cl on cl.oid = con.conrelid
      join pg_class rcl on rcl.oid = con.confrelid join pg_attribute att on att.attrelid = con.conrelid and att.attnum = con.conkey[1]
      join pg_namespace n on n.oid = cl.relnamespace where con.contype = 'f' and n.nspname = 'public' and ((cl.relname = %s and rcl.relname = %s) or (cl.relname = %s and rcl.relname = %s))"""
    _, rows = run('postgres', None, q, (a, b, b, a))
    res = None
    for src, col, dst in rows or []:
        res = ('parent', col) if src == a else ('child', col)
    FK_CACHE[k] = res; return res

def select_list(table, sel, alias):
    parts = []
    for item in split_top(sel or '*'):
        item = item.strip()
        m = re.fullmatch(r'([a-z_]+)\((.*)\)', item)
        if not m:
            parts.append(sql.SQL('{}.*').format(sql.Identifier(alias)) if item == '*' else sql.SQL('{}.{}').format(sql.Identifier(alias), ident(item)))
            continue
        emb, cols = m.group(1), m.group(2)
        rel = fk_between(table, emb)
        if not rel: raise ValueError(f'no relationship between {table} and {emb}')
        inner = sql.SQL(', ').join([sql.SQL('e.*')] if cols.strip() in ('', '*') else [ident(c.strip()) for c in cols.split(',')])
        if rel[0] == 'parent':
            parts.append(sql.SQL('(select row_to_json(x) from (select {} from public.{} e where e.id = {}.{}) x) as {}').format(inner, ident(emb), sql.Identifier(alias), ident(rel[1]), ident(emb)))
        else:
            parts.append(sql.SQL("coalesce((select json_agg(x) from (select {} from public.{} e where e.{} = {}.id) x), '[]') as {}").format(inner, ident(emb), ident(rel[1]), sql.Identifier(alias), ident(emb)))
    return sql.SQL(', ').join(parts)

def where(params, alias='t'):
    conds, args = [], []
    for k, vals in params.items():
        if k in ('select', 'order', 'limit', 'offset', 'on_conflict'): continue
        for v in vals:
            col = sql.SQL('{}.{}').format(sql.Identifier(alias), ident(k))
            neg = v.startswith('not.')
            if neg: v = v[4:]
            op, _, val = v.partition('.')
            if op == 'is': c = sql.SQL('{} is {}').format(col, sql.SQL({'null': 'null', 'true': 'true', 'false': 'false'}[val]))
            elif op == 'in':
                items = [x.strip().strip('"') for x in val.strip('()').split(',') if x.strip()]
                c = sql.SQL('{}::text = any(%s)').format(col); args.append(items)
            elif op in ('eq', 'neq', 'gt', 'gte', 'lt', 'lte'):
                c = sql.SQL('{}::text {} %s' if op in ('eq', 'neq') else '{} {} %s').format(col, sql.SQL({'eq': '=', 'neq': '<>', 'gt': '>', 'gte': '>=', 'lt': '<', 'lte': '<='}[op])); args.append(val)
            else: raise ValueError('unsupported filter ' + op)
            conds.append(sql.SQL('not ({})').format(c) if neg else c)
    return (sql.SQL(' where ') + sql.SQL(' and ').join(conds)) if conds else sql.SQL(''), args

def order_limit(params):
    out = sql.SQL('')
    if 'order' in params:
        obs = []
        for o in params['order'][0].split(','):
            bits = o.split('.'); c = ident(bits[0]); d = 'desc' if 'desc' in bits[1:] else 'asc'
            nl = ' nulls last' if 'nullslast' in bits else ' nulls first' if 'nullsfirst' in bits else ''
            obs.append(sql.SQL('t.{} ' + d + nl).format(c))
        out += sql.SQL(' order by ') + sql.SQL(', ').join(obs)
    if 'limit' in params: out += sql.SQL(' limit {}').format(sql.Literal(int(params['limit'][0])))
    return out

def rest(method, table, params, body, role, uid, prefer):
    t = ident(table)
    if method == 'GET':
        w, a = where(params)
        q = sql.SQL('select coalesce(json_agg(r), {}) from (select {} from public.{} t{}{}) r').format(sql.Literal('[]'), select_list(table, params.get('select', ['*'])[0], 't'), t, w, order_limit(params))
        return 200, run(role, uid, q, a)[1][0][0]
    if method == 'POST':
        rows = body if isinstance(body, list) else [body]
        cols = sorted({k for r in rows for k in r})
        cl = sql.SQL(', ').join(ident(c) for c in cols)
        conflict = sql.SQL('')
        if 'on_conflict' in params and 'merge-duplicates' in prefer:
            keys = [k.strip() for k in params['on_conflict'][0].split(',')]
            upd = [c for c in cols if c not in keys] or keys[:1]
            conflict = sql.SQL(' on conflict ({}) do update set {}').format(sql.SQL(', ').join(ident(k) for k in keys), sql.SQL(', ').join(sql.SQL('{} = excluded.{}').format(ident(c), ident(c)) for c in upd))
        q = sql.SQL('with ins as (insert into public.{} as t ({}) select {} from json_populate_recordset(null::public.{}, %s){} returning t.*) select coalesce(json_agg(ins), {}) from ins').format(t, cl, cl, t, conflict, sql.Literal('[]'))
        return 201, run(role, uid, q, (json.dumps(rows),))[1][0][0]
    if method == 'PATCH':
        cols = sorted(body); w, a = where(params)
        sets = sql.SQL(', ').join(sql.SQL('{} = r.{}').format(ident(c), ident(c)) for c in cols)
        q = sql.SQL('with u as (update public.{} t set {} from json_populate_record(null::public.{}, %s) r{} returning t.*) select coalesce(json_agg(u), {}) from u').format(t, sets, t, w, sql.Literal('[]'))
        return 200, run(role, uid, q, [json.dumps(body)] + a)[1][0][0]
    if method == 'DELETE':
        w, a = where(params)
        q = sql.SQL('with d as (delete from public.{} t{} returning t.*) select coalesce(json_agg(d), {}) from d').format(t, w, sql.Literal('[]'))
        return 200, run(role, uid, q, a)[1][0][0]
    raise ValueError('method')

FN_CACHE = {}
def rpc(fn, args, role, uid):
    if fn not in FN_CACHE:
        _, rows = run('postgres', None, """select p.proargnames, array(select format_type(t, null) from unnest(p.proargtypes) t), p.proretset, format_type(p.prorettype, null), p.prokind
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = %s""", (fn,))
        if not rows: raise ValueError('function not found: ' + fn)
        FN_CACHE[fn] = rows[0]
    names, types, retset, rettype, _ = FN_CACHE[fn]
    names = (names or [])[:len(types)]
    use = [(n, ty) for n, ty in zip(names, types) if n in args]
    vals = [json.dumps(args[n]) if ty in ('jsonb', 'json') else args[n] for n, ty in use]
    call = sql.SQL('public.{}({})').format(ident(fn), sql.SQL(', ').join(sql.SQL('{} => %s::' + ty).format(ident(n)) for n, ty in use))
    if retset or rettype == 'record':
        q = sql.SQL('select coalesce(json_agg(r), {}) from {} r').format(sql.Literal('[]'), call)
    elif rettype == 'void':
        run(role, uid, sql.SQL('select {}').format(call), vals); return None
    else:
        q = sql.SQL('select to_json({})').format(call)
    return run(role, uid, q, vals)[1][0][0]

class H(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def send(self, code, body=b'', ctype='application/json', extra=None):
        if not isinstance(body, (bytes, bytearray)): body = json.dumps(body, default=str).encode()
        self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        for k, v in (extra or {}).items(): self.send_header(k, v)
        self.end_headers(); self.wfile.write(body)
    def err(self, code, msg): self.send(code, {'message': msg, 'error': msg})
    def body(self):
        n = int(self.headers.get('Content-Length') or 0); return self.rfile.read(n) if n else b''
    def do_OPTIONS(self): self.send(204, b'', 'text/plain')
    def do_GET(self): self.route('GET')
    def do_POST(self): self.route('POST')
    def do_PATCH(self): self.route('PATCH')
    def do_DELETE(self): self.route('DELETE')
    def route(self, method):
        u = urllib.parse.urlsplit(self.path); p = u.path; params = urllib.parse.parse_qs(u.query, keep_blank_values=True)
        try:
            if p.startswith('/auth/v1/'): return self.auth(method, p[9:], params)
            if p.startswith('/rest/v1/'): return self.restapi(method, p[9:], params)
            if p.startswith('/storage/v1/object/'): return self.storage(method, p[19:])
            if p.startswith('/functions/v1/'): return self.function(method, p, u.query)
            if p.startswith('/simlab/'): return self.simlab(p, params)
            if p == '/config.js': return self.send(200, ('window.MG_CONFIG = ' + json.dumps({'url': f'http://127.0.0.1:{PORT}', 'key': ANON, 'whatsappNumber': '2348032516258', 'offlinePublicJwk': OFFLINE_PUBLIC_JWK}) + ';').encode(), 'application/javascript')
            return self.static(p)
        except psycopg2.Error as e:
            return self.err(403 if 'row-level security' in str(e) or 'permission denied' in str(e) else 409 if 'duplicate key' in str(e) else 400, (e.diag.message_primary or str(e)))
        except ValueError as e: return self.err(400, str(e))
    def static(self, p):
        f = os.path.normpath(os.path.join(ROOT, p.lstrip('/') or 'index.html'))
        if not f.startswith(ROOT) or os.path.basename(f) == 'config.js' or not os.path.isfile(f): return self.err(404, 'not found')
        ext = os.path.splitext(f)[1]
        ctype = {'.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml'}.get(ext, 'application/octet-stream')
        self.send(200, open(f, 'rb').read(), ctype)
    # ---- auth ----
    def issue(self, uid, email, aal='aal1'):
        at, rt = 'at_' + secrets.token_urlsafe(24), 'rt_' + secrets.token_urlsafe(24)
        TOKENS[at] = uid; REFRESH[rt] = uid; PAIR[at] = rt; AAL[at] = AAL[rt] = aal
        return {'access_token': at, 'refresh_token': rt, 'expires_in': 3600, 'token_type': 'bearer', 'user': {'id': uid, 'email': email}}
    def auth(self, method, p, params):
        if method == 'GET' and p == 'user':
            role, uid = caller(self.headers)
            if role != 'authenticated': return self.err(401, 'invalid JWT')
            _, r = run('postgres', None, 'select email from auth.users where id = %s', (uid,))
            return self.send(200, {'id': uid, 'email': r[0][0], 'factors': [{'id': f['id'], 'factor_type': 'totp', 'status': f['status']} for f in FACTORS.get(uid, [])]})
        if p.startswith('factors'):
            role, uid = caller(self.headers); tok = (self.headers.get('Authorization') or '').replace('Bearer ', '')
            if role != 'authenticated': return self.err(401, 'invalid JWT')
            b = json.loads(self.body() or b'{}'); parts = p.split('/'); mine = FACTORS.setdefault(uid, [])
            if p == 'factors' and method == 'POST':
                if any(f['status'] == 'verified' for f in mine) and AAL.get(tok) != 'aal2': return self.err(422, 'AAL2 required to enroll a new factor')
                f = {'id': secrets.token_hex(8), 'secret': base64.b32encode(secrets.token_bytes(20)).decode().rstrip('='), 'status': 'unverified'}; mine.append(f)
                uri = f"otpauth://totp/Robotik%20MyGarage:{uid}?secret={f['secret']}&issuer=Robotik%20MyGarage"
                return self.send(200, {'id': f['id'], 'type': 'totp', 'totp': {'qr_code': 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>', 'secret': f['secret'], 'uri': uri}})
            f = next((x for x in mine if len(parts) > 1 and x['id'] == parts[1]), None)
            if not f: return self.err(404, 'Factor not found')
            if method == 'DELETE':
                if f['status'] == 'verified' and AAL.get(tok) != 'aal2': return self.err(422, 'AAL2 required')
                mine.remove(f); return self.send(200, {'id': f['id']})
            if parts[-1] == 'challenge': cid = secrets.token_hex(8); CHALLENGES[cid] = f['id']; return self.send(200, {'id': cid, 'expires_at': int(time.time()) + 300})
            if parts[-1] == 'verify':
                if CHALLENGES.pop(b.get('challenge_id', ''), None) != f['id']: return self.err(422, 'Challenge not found')
                code = str(b.get('code', ''))
                if code not in {totp(f['secret'], time.time() + d) for d in (-30, 0, 30)}: return self.err(422, 'Invalid TOTP code entered')
                f['status'] = 'verified'
                _, r = run('postgres', None, 'select email from auth.users where id = %s', (uid,)); return self.send(200, self.issue(uid, r[0][0], 'aal2'))
            return self.err(404, 'factor route')
        if p == 'logout':   # like the real server: the pass must be live; the sign-in's renewal key stops working
            role, uid = caller(self.headers); tok = (self.headers.get('Authorization') or '').replace('Bearer ', ''); self.body()
            if role != 'authenticated': return self.err(403, 'invalid JWT')
            rt = PAIR.pop(tok, None); REFRESH.pop(rt, None); TOKENS.pop(tok, None); return self.send(204, b'', 'text/plain')
        b = json.loads(self.body() or b'{}')
        if p == 'signup':
            email = b.get('email', '').lower(); pw = hashlib.sha256(b.get('password', '').encode()).hexdigest()
            _, r = run('postgres', None, 'select 1 from auth.users where email = %s', (email,))
            if r: return self.err(422, 'User already registered')
            _, r = run('postgres', None, 'insert into auth.users(id, email, phone) values (gen_random_uuid(), %s, %s) returning id', (email, 'pw:' + pw))
            return self.send(200, self.issue(str(r[0][0]), email))
        if p == 'token' and params.get('grant_type') == ['password']:
            email = b.get('email', '').lower(); pw = hashlib.sha256(b.get('password', '').encode()).hexdigest()
            _, r = run('postgres', None, 'select id from auth.users where email = %s and phone = %s', (email, 'pw:' + pw))
            if not r: return self.err(400, 'Invalid login credentials')
            return self.send(200, self.issue(str(r[0][0]), email))
        if p == 'token' and params.get('grant_type') == ['refresh_token']:
            rt = b.get('refresh_token', ''); uid = REFRESH.pop(rt, None)
            if not uid: return self.err(400, 'Invalid Refresh Token')
            _, r = run('postgres', None, 'select email from auth.users where id = %s', (uid,)); return self.send(200, self.issue(uid, r[0][0], AAL.pop(rt, 'aal1')))
        return self.err(404, 'auth route')
    # ---- rest ----
    def restapi(self, method, p, params):
        role, uid = caller(self.headers)
        if not role: return self.err(401, 'JWT expired')
        if p.startswith('rpc/'):
            return self.send(200, rpc(p[4:], json.loads(self.body() or b'{}'), role, uid))
        b = json.loads(self.body() or b'null') if method != 'GET' else None
        code, data = rest(method, p, params, b, role, uid, self.headers.get('Prefer') or '')
        self.send(code, data)
    # ---- storage ----
    def storage(self, method, p):
        role, uid = caller(self.headers)
        if p.startswith('signed/'):
            bp = SIGNED.get(p[7:])
            if not bp or bp not in FILES: return self.err(404, 'not found')
            return self.send(200, FILES[bp][0], FILES[bp][1])
        if not role or role == 'anon': return self.err(401, 'unauthorised')
        if method == 'DELETE':
            bucket = p.strip('/'); n = 0
            for path in json.loads(self.body() or b'{}').get('prefixes', []):
                _, r = run(role, uid, 'delete from storage.objects where bucket_id = %s and name = %s returning 1', (bucket, path))
                if r: FILES.pop((bucket, path), None); n += 1
            return self.send(200, [{'name': x} for x in range(n)])
        mode = 'upload'
        if p.startswith('authenticated/'): p, mode = p[14:], 'download'
        elif p.startswith('sign/'): p, mode = p[5:], 'sign'
        bucket, _, path = p.partition('/'); path = urllib.parse.unquote(path)
        if mode == 'upload' and method == 'POST':
            data = self.body(); mime = self.headers.get('Content-Type') or 'application/octet-stream'
            _, b = run('postgres', None, 'select file_size_limit, allowed_mime_types from storage.buckets where id = %s', (bucket,))
            if not b: return self.err(404, 'Bucket not found')
            if b[0][0] and len(data) > b[0][0]: return self.err(413, 'Payload too large')
            if b[0][1] and mime not in b[0][1]: return self.err(415, f'mime type {mime} is not supported')
            if self.headers.get('x-upsert') == 'true': run(role, uid, 'delete from storage.objects where bucket_id = %s and name = %s', (bucket, path), fetch=False)
            elif (bucket, path) in FILES: return self.err(409, 'The resource already exists')
            run(role, uid, 'insert into storage.objects(bucket_id, name, owner) values (%s, %s, auth.uid())', (bucket, path), fetch=False)
            FILES[(bucket, path)] = (data, mime); return self.send(200, {'Key': bucket + '/' + path})
        _, r = run(role, uid, 'select 1 from storage.objects where bucket_id = %s and name = %s', (bucket, path))
        if not r or (bucket, path) not in FILES: return self.err(404, 'Object not found')
        if mode == 'sign':
            t = secrets.token_urlsafe(16); SIGNED[t] = (bucket, path); return self.send(200, {'signedURL': '/object/signed/' + t})
        return self.send(200, FILES[(bucket, path)][0], FILES[(bucket, path)][1])
    # ---- edge functions (real handler code in Deno) ----
    def function(self, method, p, query):
        data = self.body() if method == 'POST' else None
        hdr = {k: v for k, v in self.headers.items() if k.lower() in ('authorization', 'apikey', 'content-type', 'origin', 'x-paystack-signature', 'x-hub-signature-256', 'x-cron-secret')}
        req = urllib.request.Request(DENO + p + ('?' + query if query else ''), data=data, headers=hdr, method=method)
        try:
            with urllib.request.urlopen(req, timeout=30) as r: return self.send(r.status, r.read(), r.headers.get('Content-Type') or 'application/json')
        except urllib.error.HTTPError as e: return self.send(e.code, e.read(), e.headers.get('Content-Type') or 'application/json')
    def simlab(self, p, params):
        if p == '/simlab/checkout': return self.send(200, f"<h1>SIMLAB Paystack checkout</h1><p>{params.get('reference', [''])[0]}</p>".encode(), 'text/html')
        if p.startswith('/simlab/admin/'):
            if (self.headers.get('Authorization') or '') != 'Bearer ' + SERVICE: return self.err(401, 'service only')
            b = json.loads(self.body() or b'{}'); op = p[14:]
            if op == 'remove-prefix':
                keys = [k for k in FILES if k[0] == b['bucket'] and k[1].startswith(b['prefix'])]
                for k in keys: FILES.pop(k, None)
                run('postgres', None, 'delete from storage.objects where bucket_id = %s and name like %s', (b['bucket'], b['prefix'] + '%'), fetch=False)
                return self.send(200, {'removed': len(keys)})
            if op == 'remove-object':
                FILES.pop((b['bucket'], b['path']), None); run('postgres', None, 'delete from storage.objects where bucket_id = %s and name = %s', (b['bucket'], b['path']), fetch=False); return self.send(200, {})
            if op == 'soft-delete':
                run('postgres', None, "update auth.users set email = 'deleted-' || id || '@erased.invalid', phone = null where id = %s", (b['id'],), fetch=False)
                for t, u in list(TOKENS.items()):
                    if u == b['id']: TOKENS.pop(t, None)
                return self.send(200, {})
        if p == '/simlab/corrupt':      # flips one byte of a stored object (atomic-restore test)
            k = (params['bucket'][0], params['path'][0]); data, mime = FILES[k]; b = bytearray(data); b[-1] ^= 1; FILES[k] = (bytes(b), mime); return self.send(200, {'ok': True})
        if p == '/simlab/objects': return self.send(200, [{'bucket': b, 'path': k, 'size': len(v[0]), 'plaintext': any(w in v[0] for w in (b'Corolla', b'KJA 301', b'vehicles', b'PNG'))} for (b, k), v in FILES.items()])
        return self.err(404, 'simlab')

if __name__ == '__main__':
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H)
    print('SIMLAB gateway on', PORT, flush=True); srv.serve_forever()
