"""أدوات مشتركة لفحص masna3i v2 الآلي."""
import json, os, secrets, string, urllib.request, urllib.error, datetime

BASE = 'https://cdocbsrotkkhexmnpkqe.supabase.co'
KEYS_PATH = '/workspace/sec/keys.json'

def keys():
    return json.load(open(KEYS_PATH))

ANON = keys()['anon']
SVC = keys()['service']

def req(path, token=None, method='GET', body=None, apikey=None, prefer=None, timeout=60):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE + path, data=data, method=method)
    r.add_header('apikey', apikey or ANON)
    if prefer:
        r.add_header('Prefer', prefer)
    if token:
        r.add_header('Authorization', 'Bearer ' + token)
    if data:
        r.add_header('Content-Type', 'application/json')
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return resp.status, resp.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()
    except Exception as e:
        return 0, str(e)

def admin(path, method='GET', body=None):
    return req(path, SVC, method, body, apikey=SVC)

def sign_in(email, pw):
    s, b = req('/auth/v1/token?grant_type=password', None, 'POST', {'email': email, 'password': pw})
    if s != 200:
        raise RuntimeError(f'sign-in failed for {email}: {s} {b[:160]}')
    return json.loads(b)['access_token']

def rpc(name, args, token):
    s, b = req(f'/rest/v1/rpc/{name}', token, 'POST', args)
    if s not in (200, 201, 204):
        raise RuntimeError(f'{name} -> {s}: {b[:240]}')
    return json.loads(b) if b.strip() else None

def rpc_try(name, args, token):
    s, b = req(f'/rest/v1/rpc/{name}', token, 'POST', args)
    try:
        val = json.loads(b) if b.strip() else None
    except Exception:
        val = b[:200]
    return s, val

def select(table, query, token):
    s, b = req(f'/rest/v1/{table}?{query}', token)
    if s != 200:
        raise RuntimeError(f'select {table} -> {s}: {b[:200]}')
    return json.loads(b)

def select_try(table, query, token):
    s, b = req(f'/rest/v1/{table}?{query}', token)
    try:
        return s, json.loads(b)
    except Exception:
        return s, b[:200]

def insert(table, rows, token, returning='id'):
    s, b = req(f'/rest/v1/{table}?select={returning}', token, 'POST', rows, prefer='return=representation')
    if s not in (200, 201):
        raise RuntimeError(f'insert {table} -> {s}: {b[:240]}')
    return json.loads(b)

def insert_try(table, rows, token):
    s, b = req(f'/rest/v1/{table}?select=id', token, 'POST', rows, prefer='return=representation')
    return s, b[:200]

def create_user(email, pw):
    s, b = admin('/auth/v1/admin/users', 'POST', {'email': email, 'password': pw, 'email_confirm': True})
    if s in (200, 201):
        return json.loads(b)['id']
    users = json.loads(admin('/auth/v1/admin/users?per_page=200')[1]).get('users', [])
    for u in users:
        if u['email'] == email:
            admin(f'/auth/v1/admin/users/{u["id"]}', 'PUT', {'password': pw})
            return u['id']
    raise RuntimeError(f'create user failed: {s} {b[:200]}')

def rand_pw(prefix='Qa'):
    return prefix + ''.join(secrets.choice(string.ascii_letters + string.digits) for _ in range(14))

def now_tag():
    return datetime.datetime.now().strftime('%Y%m%d-%H%M%S')


class Results:
    def __init__(self):
        self.items = []
        self.started = datetime.datetime.now().isoformat(timespec='seconds')

    def add(self, area, title, ok, expected='', actual='', route='', detail=''):
        self.items.append({
            'area': area, 'title': title, 'status': 'pass' if ok else 'fail',
            'expected': expected, 'actual': actual, 'route': route, 'detail': detail,
        })
        mark = 'PASS' if ok else 'FAIL'
        print(f'[{mark}] {area} | {title}' + ('' if ok else f'  → {actual[:160]}'))
        return ok

    def check(self, area, title, fn, expected='', route=''):
        """fn() returns (ok, actual)."""
        try:
            ok, actual = fn()
        except Exception as e:
            ok, actual = False, f'استثناء: {e}'
        return self.add(area, title, ok, expected, str(actual)[:400], route)

    def summary(self):
        p = sum(1 for i in self.items if i['status'] == 'pass')
        f = sum(1 for i in self.items if i['status'] == 'fail')
        return {'pass': p, 'fail': f, 'total': len(self.items)}

    def dump(self, path):
        json.dump({'started': self.started, 'summary': self.summary(), 'items': self.items},
                  open(path, 'w'), ensure_ascii=False, indent=1)


def sql(query):
    """استعلام إداري مباشر على القاعدة (Management API)."""
    import subprocess
    tok = open('/home/sandbox/.vault/supabase-token-mntka55-new-token-12bc5c/password').read().strip()
    r = subprocess.run(['curl', '-s', '-w', '\n%{http_code}', '-X', 'POST',
                        'https://api.supabase.com/v1/projects/cdocbsrotkkhexmnpkqe/database/query',
                        '-H', f'Authorization: Bearer {tok}', '-H', 'Content-Type: application/json',
                        '-d', json.dumps({'query': query})], capture_output=True, text=True)
    body, _, code = r.stdout.rpartition('\n')
    return int(code or 0), body[:300]
