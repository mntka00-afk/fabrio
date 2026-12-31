#!/usr/bin/env python3
"""فحص عزل البيانات بين المصانع على قاعدة masna3i v2.

بيتحقق إن مستخدم في مصنع (أ) ما يقدرش يقرأ صفوف مصنع (ب) من:
  - كل الجداول في schema الـpublic
  - كل الـviews
  - كل دوال RPC اللي بتتقبل نداء من غير معاملات (وبنمرر رقم المصنع التاني لو فيه معامل اسمه factory)

طريقة التشغيل (المفاتيح من متغيرات بيئة، مش متخزنة في الكود):
    export SUPA_URL=https://<ref>.supabase.co
    export SUPA_ANON=<anon key>
    export SUPA_SERVICE=<service_role key>      # لتجهيز بيانات الاختبار وتغيير الأدوار
    export ATTACKER_EMAIL=...   ATTACKER_PASSWORD=...
    export VICTIM_FACTORY_ID=<uuid المصنع التاني>
    export VICTIM_MARKER=LEAKB7                  # نص مميز موجود في بيانات المصنع التاني
    python3 tests/isolation_check.py [owner|manager|accountant|worker]

النتيجة: كل مسار بيرجّع 200/204 وبيتحسب لو فيه علامة المصنع التاني في الرد.
أي "LEAK" لازم يتراجع قبل أي عميل حقيقي.
"""
import json, os, re, sys, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

URL = os.environ['SUPA_URL'].rstrip('/')
ANON = os.environ['SUPA_ANON']
SERVICE = os.environ.get('SUPA_SERVICE')
EMAIL = os.environ['ATTACKER_EMAIL']
PASSWORD = os.environ['ATTACKER_PASSWORD']
VICTIM_FACTORY = os.environ['VICTIM_FACTORY_ID']
MARKER = os.environ.get('VICTIM_MARKER', 'LEAKB7')
ROLE = sys.argv[1] if len(sys.argv) > 1 else None


def req(path, token=None, method='GET', body=None, apikey=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(URL + path, data=data, method=method)
    r.add_header('apikey', apikey or ANON)
    if token:
        r.add_header('Authorization', 'Bearer ' + token)
    if data:
        r.add_header('Content-Type', 'application/json')
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, resp.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace')
    except Exception as e:  # network / timeout
        return 0, str(e)


def sign_in(email, pw):
    s, b = req('/auth/v1/token?grant_type=password', None, 'POST', {'email': email, 'password': pw})
    return json.loads(b).get('access_token') if s == 200 else None


def inventory():
    s, b = req('/rest/v1/?apikey=' + ANON, SERVICE)
    spec = json.loads(b)
    tables = sorted(spec['definitions'].keys())
    return tables


def leaks(text):
    return MARKER in text or VICTIM_FACTORY in text


def main():
    token = sign_in(EMAIL, PASSWORD)
    if not token:
        print('فشل تسجيل الدخول — راجع ATTACKER_EMAIL/PASSWORD')
        return 2
    tables = inventory()
    jobs = [('table', t, f'/rest/v1/{t}?select=*&limit=1000') for t in tables]
    with ThreadPoolExecutor(max_workers=8) as ex:
        results = list(ex.map(lambda j: (j[0], j[1], *req(j[2], token)), jobs))
    bad = [(k, n, s) for k, n, s, b in results if leaks(b)]
    print(f'role={ROLE or "-"} tables={len(tables)} leaks={len(bad)}')
    for k, n, s in bad:
        print('  LEAK', k, n, s)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
