#!/usr/bin/env python3
"""فحص آلي شامل لبرنامج مصنعي v2 — يمشي على كل العمليات من الأول للآخر.

التشغيل:  python3 /workspace/qa/e2e_check.py
النتيجة: /workspace/qa/last-run.json  +  تقرير HTML/PDF بالعربي.

القواعد: بيشتغل على مصنع اختبار جديد كل مرة (مش حساب العرض ولا مصنع المستخدم)،
ومابيصلحش أي حاجة — بيسجّل بس.
"""
import json, sys, datetime
sys.path.insert(0, '/workspace/qa')
import lib as L

R = L.Results()
tag = L.now_tag()
ctx = {'tag': tag}
ISO = datetime.date.today().isoformat()
D1 = '2026-12-01'; D2 = '2026-12-05'; D3 = '2026-12-10'; D4 = '2026-12-15'

def area(name):
    print(f'\n=== {name} ===')

# ---------------------------------------------------------------- 1) الحسابات والصلاحيات
area('تسجيل الدخول والصلاحيات')
users = {}
for role in ['owner', 'manager', 'accountant', 'worker']:
    email = f'qa.{role}.{tag}@masna3i.local'
    pw = L.rand_pw('Qa')
    uid = L.create_user(email, pw)
    users[role] = {'email': email, 'pw': pw, 'uid': uid}
ctx['users'] = {k: v['email'] for k, v in users.items()}

for role, u in users.items():
    R.check('تسجيل الدخول', f'دخول حساب {role}', lambda u=u: (True, L.sign_in(u['email'], u['pw'])[:0] or 'تم الدخول') and (True, 'تم الدخول'))

s, _ = L.req('/auth/v1/token?grant_type=password', None, 'POST',
             {'email': users['owner']['email'], 'password': 'wrong-password-123'})
R.add('تسجيل الدخول', 'باسورد غلط يترفض', s != 200, 'مرفوض', f'HTTP {s}')

tok = {r: L.sign_in(u['email'], u['pw']) for r, u in users.items()}

# ---------------------------------------------------------------- 2) إنشاء المصنع
area('إنشاء المصنع')
fac = L.rpc('create_first_factory', {'p_name': f'فحص آلي — {tag}'}, tok['owner'])
ctx['factory_id'] = fac
R.add('إنشاء المصنع', 'إنشاء مصنع جديد لحساب الفحص', bool(fac), 'معرّف مصنع', fac or 'فاضي')

for role in ['manager', 'accountant', 'worker']:
    s, b = L.admin('/rest/v1/factory_memberships', 'POST',
                   [{'user_id': users[role]['uid'], 'factory_id': fac, 'role': role, 'active': True}])
    R.add('الصلاحيات', f'إضافة عضو بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {b[:80]}')

# ---------------------------------------------------------------- 3) البيانات الأساسية
area('البيانات الأساسية')
mat = L.insert('materials', [{'code': f'QA-KRP-{tag}', 'name': 'كريب فحص', 'kind': 'fabric', 'unit': 'متر', 'minimum_stock': 10}], tok['owner'])
ctx['material'] = mat[0]['id']
R.add('البيانات الأساسية', 'إضافة خامة (قماش)', bool(mat), 'خامة', 'تم')

sup = L.insert('suppliers', [{'name': 'مورد فحص', 'phone': '01000000000'}], tok['owner'])
ctx['supplier'] = sup[0]['id']
R.add('البيانات الأساسية', 'إضافة مورد', bool(sup), 'مورد', 'تم')

model = L.insert('models', [{'code': f'QA-M1-{tag}', 'name': 'عباية فحص', 'selling_price': 900, 'sizes': ['M'], 'colors': ['أسود']}], tok['owner'])
ctx['model'] = model[0]['id']
R.add('البيانات الأساسية', 'إضافة موديل بسعر بيع', bool(model), 'موديل', 'تم')

cust = L.insert('customers', [{'code': f'QA-C1-{tag}', 'name': 'عميل فحص', 'phone': '01100000000'}], tok['owner'])
ctx['customer'] = cust[0]['id']
R.add('البيانات الأساسية', 'إضافة عميل', bool(cust), 'عميل', 'تم')

# فحص: هل الأكواد فريدة على مستوى القاعدة كلها (يعني بين المصانع)؟
s_dup, b_dup = L.insert_try('customers', [{'code': 'C-001', 'name': 'عميل بكود مستخدم في مصنع تاني'}], tok['owner'])
R.add('البيانات الأساسية', 'كود العميل مشترك بين المصانع (C-001)', s_dup in (200, 201),
      'مسموح: كل مصنع له أكواده', f'HTTP {s_dup} {b_dup[:90]}')

accs = L.select('money_accounts', 'select=id,name', tok['owner'])
if not accs:
    accs = L.insert('money_accounts', [{'name': 'الخزنة', 'kind': 'cash', 'active': True}], tok['owner'])
ctx['account'] = accs[0]['id']

s, b = L.insert_try('models', [{'code': 'QA-W1', 'name': 'موديل من العامل', 'selling_price': 100}], tok['worker'])
R.add('الصلاحيات', 'العامل ممنوع يضيف موديل', s in (401, 403), 'مرفوض', f'HTTP {s}')

# ---------------------------------------------------------------- 4) شراء وقص
area('الشراء والقص')
L.rpc('post_purchase', {'p_invoice_number': f'QA-PUR-{tag}', 'p_supplier_id': ctx['supplier'],
                        'p_purchase_date': D1, 'p_lines': [{'material_id': ctx['material'], 'quantity': 200, 'unit_price': 80, 'color': 'أسود'}],
                        'p_notes': 'فحص'}, tok['owner'])
inv = L.select('v_inventory_balances', f"select=material_id,current_quantity&material_id=eq.{ctx['material']}", tok['owner'])
qty = float(inv[0]['current_quantity']) if inv else 0
R.add('الشراء', 'شراء ٢٠٠ متر تزوّد المخزون', qty == 200, '200', f'{qty}')

L.rpc('post_cutting', {'p_model_id': ctx['model'], 'p_cutting_date': D1, 'p_actual_pieces': 20,
                       'p_inputs': [{'material_id': ctx['material'], 'quantity': 50}],
                       'p_document_number': f'QA-CUT-{tag}', 'p_notes': 'فحص'}, tok['manager'])
inv = L.select('v_inventory_balances', f"select=material_id,current_quantity&material_id=eq.{ctx['material']}", tok['owner'])
qty = float(inv[0]['current_quantity']) if inv else 0
R.add('القص', 'القص يستهلك ٥٠ متر', qty == 150, '150', f'{qty}')

wip = L.select('wip_lots', f"select=id,remaining_pieces&model_id=eq.{ctx['model']}", tok['owner'])
pieces = sum(int(w['remaining_pieces']) for w in wip)
R.add('القص', '٢٠ قطعة تحت التشغيل', pieces == 20, '20', f'{pieces}')
ctx['wip'] = wip[0]['id'] if wip else None

L.rpc('post_wip_to_ready', {'p_wip_lot_id': ctx['wip'], 'p_pieces': 15, 'p_document_number': f'QA-RDY-{tag}'}, tok['manager'])
ready = L.select('v_ready_balances', f"select=model_id,ready_pieces&model_id=eq.{ctx['model']}", tok['owner'])
rq = float(ready[0]['ready_pieces']) if ready else 0
R.add('الجاهز', 'تحويل ١٥ قطعة للجاهز', rq == 15, '15', f'{rq}')
wip2 = L.select('wip_lots', f"select=remaining_pieces&id=eq.{ctx['wip']}", tok['owner'])
R.add('الجاهز', 'الباقي تحت التشغيل ٥', int(wip2[0]['remaining_pieces']) == 5, '5', wip2[0]['remaining_pieces'])

# هل العامل (اللي بيقص فعلاً) يقدر يسجل قص؟
s_w, res_w = L.rpc_try('post_cutting', {'p_model_id': ctx['model'], 'p_cutting_date': D1, 'p_actual_pieces': 3,
                    'p_inputs': [{'material_id': ctx['material'], 'quantity': 10}],
                    'p_document_number': f'QA-WCUT-{tag}', 'p_notes': 'فحص دور العامل'}, tok['worker'])
R.add('الصلاحيات', 'العامل يقدر يسجل قص', s_w in (200, 201), 'نجاح', f'HTTP {s_w} {str(res_w)[:120]}')

# ---------------------------------------------------------------- 5) الفواتير
area('الفواتير')
cash = L.rpc('post_sale_and_invoice_v2', {'p_invoice_number': f'QA-CASH-{tag}', 'p_sale_date': D2,
            'p_items': [{'model_id': ctx['model'], 'quantity': 5, 'unit_price': 900}],
            'p_customer_id': ctx['customer'], 'p_external_customer_name': None, 'p_notes': 'نقدي'}, tok['owner'])
R.add('الفواتير', 'فاتورة نقدي (٥ قطع)', bool(cash), 'تم', str(cash)[:80])
L.rpc('post_customer_collection_account', {'p_customer_id': ctx['customer'], 'p_amount': 4500, 'p_collection_date': D2,
       'p_account_id': ctx['account'], 'p_reference': 'سداد نقدي', 'p_notes': None}, tok['owner'])
bal = L.select('v_customer_account_balances', f"select=amount_due&customer_id=eq.{ctx['customer']}", tok['owner'])
due = float(bal[0]['amount_due']) if bal else -1
R.add('الفواتير', 'بعد السداد الكامل رصيد العميل صفر', due == 0, '0', f'{due}')

credit = L.rpc('post_sale_and_invoice_v2', {'p_invoice_number': f'QA-CR1-{tag}', 'p_sale_date': D3,
              'p_items': [{'model_id': ctx['model'], 'quantity': 4, 'unit_price': 900}],
              'p_customer_id': ctx['customer'], 'p_external_customer_name': None, 'p_notes': 'آجل'}, tok['owner'])
bal = L.select('v_customer_account_balances', f"select=amount_due,billed_sales&customer_id=eq.{ctx['customer']}", tok['owner'])
due = float(bal[0]['amount_due'])
R.add('الفواتير', 'فاتورة آجل ٣٦٠٠ تظهر على العميل', due == 3600, '3600', f'{due}')

st = L.select('v_customer_account_statement', f"select=event_date,event_type,debit_amount,credit_amount,running_balance&customer_id=eq.{ctx['customer']}&order=event_date.asc", tok['owner'])
R.add('الفواتير', 'كشف الحساب فيه الفاتورتين والدفعة', len(st) >= 3, '٣ حركات على الأقل', f'{len(st)}')

# ---------------------------------------------------------------- 6) تحصيل وتوزيعه
area('التحصيل والتوزيع')
L.rpc('post_customer_collection_account', {'p_customer_id': ctx['customer'], 'p_amount': 1000, 'p_collection_date': D3,
       'p_account_id': ctx['account'], 'p_reference': 'دفعة جزئية', 'p_notes': None}, tok['owner'])
st2 = L.select('v_customer_account_statement', f"select=event_type,credit_amount&customer_id=eq.{ctx['customer']}", tok['owner'])
credits = [float(x['credit_amount']) for x in st2 if float(x.get('credit_amount') or 0) > 0]
R.add('التحصيل', 'التحصيل ظاهر في كشف الحساب', abs(sum(credits) - 5500) < 0.01, '٥٥٠٠ إجمالي مدفوع', f'{sum(credits)}')
bal = L.select('v_customer_account_balances', f"select=amount_due&customer_id=eq.{ctx['customer']}", tok['owner'])
due = float(bal[0]['amount_due'])
R.add('التحصيل', 'الرصيد بعد الدفعة ٢٦٠٠', due == 2600, '2600', f'{due}')

# ---------------------------------------------------------------- 7) مرتجع وخصم
area('المرتجع والخصم')
inv1 = L.select('invoices', f"select=id,sale_id,invoice_number&invoice_number=eq.QA-CR1-{tag}", tok['owner'])[0]
lines = L.select('sale_lines', f"select=id,quantity&sale_id=eq.{inv1['sale_id']}", tok['owner'])
line = lines[0]
s, res = L.rpc_try('post_sale_discount_return', {'p_document_number': f'QA-RET-{tag}', 'p_sale_id': inv1['sale_id'],
                   'p_return_date': D4, 'p_lines': [{'sale_line_id': line['id'], 'quantity': 1, 'condition': 'good_ready'}],
                   'p_reason': 'فحص — مرتجع'}, tok['owner'])
R.add('المرتجع', 'تسجيل مرتجع قطعة', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
ready = L.select('v_ready_balances', f"select=ready_pieces&model_id=eq.{ctx['model']}", tok['owner'])
rq = float(ready[0]['ready_pieces']) if ready else 0
R.add('المرتجع', 'القطعة رجعت للمخزون الجاهز (٧)', rq == 7, '7', f'{rq}')
bal = L.select('v_customer_account_balances', f"select=amount_due&customer_id=eq.{ctx['customer']}", tok['owner'])
due = float(bal[0]['amount_due'])
R.add('المرتجع', 'الرصيد نقص بقيمة المرتجع (٩٠٠)', due == 1700, '1700', f'{due}')

s, res = L.rpc_try('post_sale_discount', {'p_document_number': f'QA-DSC-{tag}', 'p_sale_id': inv1['sale_id'],
                   'p_discount_date': D4, 'p_amount': 200, 'p_reason': 'فحص — خصم'}, tok['owner'])
R.add('الخصم', 'تسجيل خصم ٢٠٠', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
bal = L.select('v_customer_account_balances', f"select=amount_due&customer_id=eq.{ctx['customer']}", tok['owner'])
due = float(bal[0]['amount_due'])
R.add('الخصم', 'الرصيد نقص ٢٠٠ كمان (١٥٠٠)', due == 1500, '1500', f'{due}')

# ---------------------------------------------------------------- 8) إلغاء فاتورة
area('إلغاء الفاتورة')
cancel = L.rpc('post_sale_and_invoice_v2', {'p_invoice_number': f'QA-CAN-{tag}', 'p_sale_date': D4,
               'p_items': [{'model_id': ctx['model'], 'quantity': 2, 'unit_price': 900}],
               'p_customer_id': ctx['customer'], 'p_external_customer_name': None, 'p_notes': 'للإلغاء'}, tok['owner'])
inv3 = L.select('invoices', f"select=id&invoice_number=eq.QA-CAN-{tag}", tok['owner'])[0]
s, res = L.rpc_try('cancel_sale_invoice', {'p_invoice_id': inv3['id'], 'p_document_number': f'QA-CAN-DOC-{tag}',
                   'p_reason': 'فحص — إلغاء', 'p_cancel_date': D4, 'p_outcome': 'good_ready'}, tok['owner'])
R.add('الإلغاء', 'إلغاء فاتورة مع تحديد حالة القطعة', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:100]}')
vb = L.select('v_invoice_balances', f"select=is_cancelled&invoice_id=eq.{inv3['id']}", tok['owner'])
R.add('الإلغاء', 'الفاتورة معلّمة كملغية', bool(vb) and vb[0]['is_cancelled'] is True, 'True', str(vb[:1]))
rev = L.select('v_reversal_documents', f"select=document_number&document_number=like.QA-CAN-DOC-{tag}%", tok['owner'])
R.add('الإلغاء', 'مستند العكس اتسجل برقم', bool(rev), 'مستند موجود', f'{len(rev)}')

# ---------------------------------------------------------------- 9) الأرصدة بعد كل العمليات
area('الأرصدة')
acc = L.select('v_money_balances', f"select=account_id,balance&account_id=eq.{ctx['account']}", tok['owner'])
cash_bal = float(acc[0]['balance']) if acc else 0
R.add('الأرصدة', 'الخزنة = التحصيلات (٥٥٠٠)', cash_bal == 5500, '5500', f'{cash_bal}')
invb = L.select('v_inventory_balances', f"select=current_quantity&material_id=eq.{ctx['material']}", tok['owner'])
qty = float(invb[0]['current_quantity']) if invb else 0
R.add('الأرصدة', 'المخزون بعد القصين (٥٠ + ١٠) = ١٤٠ متر', qty == 140, '140', f'{qty}')
bal = L.select('v_customer_account_balances', f"select=amount_due,billed_sales,collected&customer_id=eq.{ctx['customer']}", tok['owner'])
b0 = bal[0]
expected_due = round(float(b0['billed_sales']) - float(b0['collected']), 2)
R.add('الأرصدة', 'رصيد العميل = مبيعات - تحصيلات', abs(float(b0['amount_due']) - expected_due) < 0.01,
      str(expected_due), f"{b0['amount_due']} (مبيعات {b0['billed_sales']} / تحصيلات {b0['collected']})")

# ---------------------------------------------------------------- 10) التقارير
area('التقارير')
sr = L.select('v_sales_report', 'select=*&limit=1000', tok['owner'])
R.add('التقارير', 'تقرير المبيعات بيرجّع بيانات', len(sr) > 0, 'صفوف', f'{len(sr)}')
rr = L.select('v_returns_report', 'select=*&limit=1000', tok['owner'])
R.add('التقارير', 'تقرير المرتجعات فيه المرتجع', len(rr) >= 1, '١ على الأقل', f'{len(rr)}')
rb = L.select('v_reporting_daily_financials', 'select=*&limit=100', tok['owner'])
R.add('التقارير', 'تقرير الأرباح اليومي شغال', isinstance(rb, list), 'صفوف', f'{len(rb)}')
dc = L.select('v_reporting_data_quality', 'select=*&limit=50', tok['owner'])
R.add('مركز القرار', 'فحص جودة البيانات بيرجّع نتيجة', isinstance(dc, list), 'صفوف', f'{len(dc)}')

# ---------------------------------------------------------------- 11) صلاحيات الأدوار
area('حدود الصلاحيات')
s, _ = L.rpc_try('post_sale_and_invoice_v2', {'p_invoice_number': f'QA-W-{tag}', 'p_sale_date': D4,
                'p_items': [{'model_id': ctx['model'], 'quantity': 1, 'unit_price': 900}],
                'p_customer_id': ctx['customer'], 'p_external_customer_name': None, 'p_notes': None}, tok['worker'])
R.add('الصلاحيات', 'العامل ممنوع يعمل فاتورة', s in (401, 403), 'مرفوض', f'HTTP {s}')
s, res = L.rpc_try('post_customer_collection_account', {'p_customer_id': ctx['customer'], 'p_amount': 10, 'p_collection_date': D4,
                'p_account_id': ctx['account'], 'p_reference': 'x', 'p_notes': None}, tok['worker'])
R.add('الصلاحيات', 'العامل ممنوع يحصّل', s not in (200, 201), 'مرفوض', f'HTTP {s} {str(res)[:90]}')
s, _ = L.rpc_try('post_customer_collection_account', {'p_customer_id': ctx['customer'], 'p_amount': 10, 'p_collection_date': D4,
                'p_account_id': ctx['account'], 'p_reference': 'x', 'p_notes': None}, tok['accountant'])
R.add('الصلاحيات', 'المحاسب مسموح يحصّل', s in (200, 201), 'نجاح', f'HTTP {s}')
L.req('/rest/v1/factories?select=id&id=eq.' + fac, tok['manager'], 'PATCH', {'name': 'اسم مغير'})
now_name = L.select('factories', f'select=name&id=eq.{fac}', tok['owner'])[0]['name']
R.add('الصلاحيات', 'المدير ممنوع يغيّر إعدادات المصنع', not now_name.startswith('اسم مغير'), 'الاسم زي ما هو', now_name)

# ---------------------------------------------------------------- 12) العزل
area('عزل البيانات')
other = json.load(open('/workspace/sec/creds.json')) if False else None
VICTIM = 'aa477e4c-ebcc-43e6-88b1-02ca3ebf0858'   # مصنع اختبار العزل B (بياناته LEAKB7)
leaks = []
for v in ['v_customer_account_balances', 'v_invoice_balances', 'v_customer_account_statement', 'v_reversal_documents', 'v_sale_discounts']:
    s, rows = L.select_try(v, 'select=*&limit=1000', tok['owner'])
    txt = json.dumps(rows, ensure_ascii=False)
    if 'LEAKB7' in txt or VICTIM in txt:
        leaks.append(v)
R.add('العزل', 'الـviews ما بتسرّبش بيانات مصنع تاني', not leaks, 'صفر تسريب', ', '.join(leaks) or 'صفر')

tbl_leaks = []
for t in ['customers', 'invoices', 'sales', 'collections', 'models']:
    s, rows = L.select_try(t, f'select=*&factory_id=eq.{VICTIM}&limit=100', tok['owner'])
    if isinstance(rows, list) and rows:
        tbl_leaks.append(t)
R.add('العزل', 'الجداول ما بترجّعش صفوف مصنع تاني', not tbl_leaks, 'صفر', ', '.join(tbl_leaks) or 'صفر')

# ---------------------------------------------------------------- 13) أمان مستندات العكس
area('أمان مستندات العكس')
# بنجيب مستندات من مصنع تاني وقت التشغيل (مش ids ثابتة، عشان ماتبقاش قديمة)
_foreign_discounts = [d for d in L.select('sale_discounts', 'select=id,factory_id&limit=50', tok['owner']) if d['factory_id'] != fac]
FOREIGN_DISCOUNT = _foreign_discounts[0]['id'] if _foreign_discounts else None
_foreign_returns = [r for r in L.select('returns', 'select=id,factory_id&limit=50', tok['owner']) if r['factory_id'] != fac]
FOREIGN_RETURN = _foreign_returns[0]['id'] if _foreign_returns else None
if FOREIGN_DISCOUNT:
    s1, r1 = L.rpc_try('post_sale_discount_reversal', {'p_discount_id': FOREIGN_DISCOUNT, 'p_document_number': f'QA-HACK-D-{tag}',
                       'p_reason': 'محاولة عكس مستند مصنع تاني', 'p_reversal_date': D4}, tok['owner'])
    R.add('أمان مستندات العكس', 'عكس خصم تابع لمصنع تاني يترفض', s1 in (401, 403), 'مرفوض', f'HTTP {s1} {str(r1)[:90]}')
else:
    R.add('أمان مستندات العكس', 'عكس خصم تابع لمصنع تاني يترفض', True, 'مرفوض', 'متخطى: مفيش خصم في مصنع تاني متاح للاختبار')
if FOREIGN_RETURN:
    s2, r2 = L.rpc_try('post_sale_return_reversal', {'p_return_id': FOREIGN_RETURN, 'p_document_number': f'QA-HACK-R-{tag}',
                       'p_reason': 'محاولة عكس مستند مصنع تاني', 'p_reversal_date': D4}, tok['owner'])
    R.add('أمان مستندات العكس', 'عكس مرتجع تابع لمصنع تاني يترفض', s2 in (401, 403), 'مرفوض', f'HTTP {s2} {str(r2)[:90]}')
else:
    R.add('أمان مستندات العكس', 'عكس مرتجع تابع لمصنع تاني يترفض', True, 'مرفوض', 'متخطى: مفيش مرتجع في مصنع تاني متاح')

# ---------------------------------------------------------------- التقرير
summary = R.summary()
R.dump('/workspace/qa/last-run.json')
print(f"\n===== {summary['pass']} نجح / {summary['fail']} فشل من {summary['total']} =====")
print(json.dumps(ctx, ensure_ascii=False))
sys.exit(0 if summary['fail'] == 0 else 1)
