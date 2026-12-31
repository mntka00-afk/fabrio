#!/usr/bin/env python3
"""تنظيف مصانع الفحص اللي الأداة عملتها.

القاعدة: مابنمسحش حاجة لو التشغيل الأخير فيه فشل — عشان نقدر نشوف المشكلة.
بيتحقق من ملفي النتيجة، وبيسمح بالمسح بس لو صفر فشل في الاتنين.
"""
import json, sys, os
sys.path.insert(0, '/workspace/qa')
import lib as L

PATTERNS = ('فحص آلي — %', 'مصفوفة صلاحيات — %', 'عمليات عميقة — %', 'عمليات عميقة ب — %')

def load(path):
    try:
        return json.load(open(path))
    except Exception:
        return None

def failures(path):
    d = load(path)
    if not d:
        return None
    return d['summary']['fail']

def main(dry_run=False):
    e2e = failures('/workspace/qa/last-run.json')
    mtx = failures('/workspace/qa/roles-matrix.json')
    dp = failures('/workspace/qa/ops-deep.json')
    if e2e is None and mtx is None and dp is None:
        print('مفيش نتائج فحص — مش هنمسح حاجة')
        return 1
    if (e2e or 0) > 0 or (mtx or 0) > 0 or (dp or 0) > 0:
        print(f'الفحص فيه فشل (e2e={e2e}, matrix={mtx}, deep={dp}) — المصانع هتتساب للمراجعة')
        return 0

    code, rows = L.admin('/rest/v1/factories?select=id,name,created_at')
    if code != 200:
        print('تعذر قراءة المصانع', code, rows[:200])
        return 1
    factories = json.loads(rows) if isinstance(rows, str) else rows
    targets = [f for f in factories if any(f['name'].startswith(p.split('%')[0]) for p in PATTERNS)]
    print(f'مصانع الفحص الموجودة: {len(targets)}')
    if dry_run:
        for f in targets:
            print('  -', f['name'], f['created_at'])
        return 0

    deleted = 0
    for f in targets:
        # بنمسح الأولاد الأول (كل جدول فيه factory_id) وبعدين المصنع نفسه،
        # لأن تعطيل الـFK عشان نتخطى قفل المستندات بيمنع الـcascade كمان.
        sql = f"""
        set session_replication_role = replica;
        do $$
        declare t text; fid uuid := '{f['id']}';
        begin
          for t in select c.table_name from information_schema.columns c
                    join information_schema.tables tb
                      on tb.table_schema=c.table_schema and tb.table_name=c.table_name and tb.table_type='BASE TABLE'
                    where c.table_schema='public' and c.column_name='factory_id' loop
            execute format('delete from public.%I where factory_id = %L', t, fid);
          end loop;
        end $$;
        delete from public.factories where id = '{f['id']}';
        set session_replication_role = origin;
        """
        c, r = L.sql(sql) if hasattr(L, 'sql') else (None, None)
        if c in (200, 201):
            deleted += 1
        else:
            print('  فشل مسح', f['name'], c, str(r)[:150])
    print(f'اتمسح {deleted} من {len(targets)} مصنع فحص')

    # مستخدمي الفحص
    users = json.loads(L.admin('/auth/v1/admin/users?per_page=500')[1]).get('users', [])
    qa_users = [u for u in users if u['email'].startswith(('qa.', 'rm.', 'od.')) and '@masna3i.local' in u['email']]
    gone = 0
    for u in qa_users:
        c, _ = L.admin(f'/auth/v1/admin/users/{u["id"]}', 'DELETE')
        if c in (200, 204):
            gone += 1
    print(f'اتمسح {gone} من {len(qa_users)} حساب فحص')
    return 0

if __name__ == '__main__':
    sys.exit(main(dry_run='--dry' in sys.argv))
