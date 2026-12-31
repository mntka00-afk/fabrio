#!/usr/bin/env python3
"""مصفوفة الصلاحيات: كل عملية بتتنفذ بكل دور مسموح له في الشاشة.

المتوقع مبني على WRITE_ROLES في app.js:
  models/inventory/purchases/sales/invoices/customers/suppliers: owner, manager
  cutting/wip/ready: owner, manager, worker
  collections/expenses/accounts/supplier-payments: owner, manager, accountant
  opening-setup: owner, manager ; settings: owner
أي عملية ترفض لدور مسموح له = عيب. وأي عملية تنجح لدور ممنوع = عيب أمني.
"""
import json, sys
sys.path.insert(0, '/workspace/qa')
import lib as L

R = L.Results()
tag = L.now_tag()
ISO = '2026-12-20'

# ---------- الحسابات والمصنع
users = {}
for role in ['owner', 'manager', 'accountant', 'worker']:
    email = f'rm.{role}.{tag}@masna3i.local'
    pw = L.rand_pw('Rm')
    users[role] = {'email': email, 'pw': pw, 'uid': L.create_user(email, pw)}
tok = {r: L.sign_in(u['email'], u['pw']) for r, u in users.items()}
fac = L.rpc('create_first_factory', {'p_name': f'مصفوفة صلاحيات — {tag}'}, tok['owner'])
for role in ['manager', 'accountant', 'worker']:
    L.admin('/rest/v1/factory_memberships', 'POST',
            [{'user_id': users[role]['uid'], 'factory_id': fac, 'role': role, 'active': True}])
print('factory', fac)

accs = L.select('money_accounts', 'select=id', tok['owner'])
account = accs[0]['id'] if accs else L.insert('money_accounts', [{'name': 'الخزنة', 'kind': 'cash', 'active': True}], tok['owner'])[0]['id']
cat = L.select('expense_categories', 'select=id&limit=1', tok['owner'])[0]['id']

def new_material(code):
    return L.insert('materials', [{'code': f'{code}-{tag}', 'name': f'قماش {code}', 'kind': 'fabric', 'unit': 'متر'}], tok['owner'])[0]['id']

def new_model(code, price=900):
    return L.insert('models', [{'code': f'{code}-{tag}', 'name': f'موديل {code}', 'selling_price': price}], tok['owner'])[0]['id']

def new_customer(code):
    return L.insert('customers', [{'code': f'{code}-{tag}', 'name': f'عميل {code}'}], tok['owner'])[0]['id']

supplier = L.insert('suppliers', [{'name': f'مورد {tag}'}], tok['owner'])[0]['id']
material = new_material('FAB')
L.rpc('post_purchase', {'p_invoice_number': f'RM-PUR-{tag}', 'p_supplier_id': supplier, 'p_purchase_date': ISO,
      'p_lines': [{'material_id': material, 'quantity': 2000, 'unit_price': 70}], 'p_notes': None}, tok['owner'])

def cut(model, doc, role, pieces=20, meters=50):
    return L.rpc_try('post_cutting', {'p_model_id': model, 'p_cutting_date': ISO, 'p_actual_pieces': pieces,
                    'p_inputs': [{'material_id': material, 'quantity': meters}],
                    'p_document_number': doc, 'p_notes': None}, tok[role])

def ready_stock(model, role, pieces=10):
    # يحتاج wip أولاً — بيعمل قص كـ owner لو مفيش
    wip = L.select('wip_lots', f'select=id,remaining_pieces&model_id=eq.{model}&remaining_pieces=gt.0', tok['owner'])
    if not wip:
        cut(model, f'RM-PRE-{tag}-{model[:6]}', 'owner', pieces + 5, (pieces + 5) * 2.5)
        wip = L.select('wip_lots', f'select=id,remaining_pieces&model_id=eq.{model}&remaining_pieces=gt.0', tok['owner'])
    return L.rpc_try('post_wip_to_ready', {'p_wip_lot_id': wip[0]['id'], 'p_pieces': pieces,
                     'p_document_number': f'RM-RDY-{tag}-{model[:6]}'}, tok[role])

def invoice(customer, model, number, qty=4, role='owner'):
    return L.rpc_try('post_sale_and_invoice_v2', {'p_invoice_number': number, 'p_sale_date': ISO,
                     'p_items': [{'model_id': model, 'quantity': qty, 'unit_price': 900}],
                     'p_customer_id': customer, 'p_external_customer_name': None, 'p_notes': None}, tok[role])

# ---------- ١) القص
for role in ['owner', 'manager', 'worker']:
    m = new_model(f'CUT{role[:2].upper()}')
    s, res = cut(m, f'RM-CUT-{role}-{tag}', role)
    R.add('القص', f'القص بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
for role in ['accountant']:
    m = new_model(f'CUT{role[:2].upper()}')
    s, res = cut(m, f'RM-CUT-{role}-{tag}', role)
    R.add('القص', f'القص ممنوع لدور {role}', s not in (200, 201), 'مرفوض', f'HTTP {s}')

# ---------- ٢) تحويل WIP للجاهز
for role in ['owner', 'manager', 'worker']:
    m = new_model(f'WIP{role[:2].upper()}')
    cut(m, f'RM-WIP-{role}-{tag}', 'owner', 15, 40)
    wip = L.select('wip_lots', f'select=id&model_id=eq.{m}&remaining_pieces=gt.0', tok['owner'])[0]['id']
    s, res = L.rpc_try('post_wip_to_ready', {'p_wip_lot_id': wip, 'p_pieces': 5, 'p_document_number': f'RM-W2R-{role}-{tag}'}, tok[role])
    R.add('الجاهز', f'تحويل WIP→جاهز بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')

# ---------- ٣) نقل من موديل لموديل
for role in ['owner', 'manager', 'worker']:
    a = new_model(f'TRFA{role[:2].upper()}'); b = new_model(f'TRFB{role[:2].upper()}')
    cut(a, f'RM-TRF-{role}-{tag}', 'owner', 12, 30)
    wip = L.select('wip_lots', f'select=id&model_id=eq.{a}&remaining_pieces=gt.0', tok['owner'])[0]['id']
    L.rpc('post_wip_to_ready', {'p_wip_lot_id': wip, 'p_pieces': 8, 'p_document_number': f'RM-TRF-RDY-{role}-{tag}'}, tok['owner'])
    s, res = L.rpc_try('post_ready_transfer', {'p_from_model_id': a, 'p_to_model_id': b, 'p_pieces': 2,
                       'p_document_number': f'RM-TRF-{role}-{tag}', 'p_reason': 'نقل', 'p_transfer_date': ISO}, tok[role])
    R.add('النقل بين الموديلات', f'نقل الجاهز بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')

# ---------- ٤) الجرد
for role in ['owner', 'manager']:
    s, res = L.rpc_try('post_stocktake', {'p_material_id': material, 'p_actual_quantity': 1900, 'p_effective_date': ISO, 'p_notes': 'جرد'}, tok[role])
    R.add('الجرد', f'الجرد بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
s, res = L.rpc_try('post_stocktake', {'p_material_id': material, 'p_actual_quantity': 1850, 'p_effective_date': ISO, 'p_notes': 'جرد'}, tok['worker'])
R.add('الجرد', 'الجرد ممنوع للعامل', s not in (200, 201), 'مرفوض', f'HTTP {s}')

# ---------- ٥) الشراء
for role in ['owner', 'manager']:
    s, res = L.rpc_try('post_purchase', {'p_invoice_number': f'RM-PUR-{role}-{tag}', 'p_supplier_id': supplier,
                      'p_purchase_date': ISO, 'p_lines': [{'material_id': material, 'quantity': 50, 'unit_price': 70}], 'p_notes': None}, tok[role])
    R.add('الشراء', f'الشراء بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
s, res = L.rpc_try('post_purchase', {'p_invoice_number': f'RM-PUR-W-{tag}', 'p_supplier_id': supplier,
                  'p_purchase_date': ISO, 'p_lines': [{'material_id': material, 'quantity': 50, 'unit_price': 70}], 'p_notes': None}, tok['worker'])
R.add('الشراء', 'الشراء ممنوع للعامل', s not in (200, 201), 'مرفوض', f'HTTP {s}')

# ---------- ٦) الفواتير
cust = new_customer('C1')
for role in ['owner', 'manager']:
    m = new_model(f'INV{role[:2].upper()}')
    ready_stock(m, 'owner', 6)
    s, res = invoice(cust, m, f'RM-INV-{role}-{tag}', 3, role)
    R.add('الفواتير', f'فاتورة بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
for role in ['accountant', 'worker']:
    m = new_model(f'INV{role[:2].upper()}')
    ready_stock(m, 'owner', 6)
    s, res = invoice(cust, m, f'RM-INV-{role}-{tag}', 3, role)
    R.add('الفواتير', f'فاتورة ممنوعة لدور {role}', s not in (200, 201), 'مرفوض', f'HTTP {s}')

# ---------- ٧) الخصم والمرتجع والإلغاء
m = new_model('DSC'); ready_stock(m, 'owner', 10)
inv = invoice(cust, m, f'RM-INV-DSC-{tag}', 5, 'owner')
sale_id = L.select('invoices', f'select=sale_id&invoice_number=eq.RM-INV-DSC-{tag}', tok['owner'])[0]['sale_id']
line = L.select('sale_lines', f'select=id&sale_id=eq.{sale_id}', tok['owner'])[0]['id']
for role in ['owner', 'manager']:
    s, res = L.rpc_try('post_sale_discount', {'p_document_number': f'RM-DSC-{role}-{tag}', 'p_sale_id': sale_id,
                      'p_discount_date': ISO, 'p_amount': 50, 'p_reason': 'خصم'}, tok[role])
    R.add('الخصم', f'خصم بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
s, res = L.rpc_try('post_sale_discount', {'p_document_number': f'RM-DSC-ACC-{tag}', 'p_sale_id': sale_id,
                  'p_discount_date': ISO, 'p_amount': 10, 'p_reason': 'خصم'}, tok['accountant'])
R.add('الخصم', 'الخصم ممنوع للمحاسب', s not in (200, 201), 'مرفوض', f'HTTP {s}')

for role in ['owner', 'manager']:
    s, res = L.rpc_try('post_sale_discount_return', {'p_document_number': f'RM-RET-{role}-{tag}', 'p_sale_id': sale_id,
                      'p_return_date': ISO, 'p_lines': [{'sale_line_id': line, 'quantity': 1, 'condition': 'good_ready'}],
                      'p_reason': 'مرتجع'}, tok[role])
    R.add('المرتجع', f'مرتجع بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')

# ---------- ٨) التحصيل وعكسه
for role in ['owner', 'manager', 'accountant']:
    s, res = L.rpc_try('post_customer_collection_account', {'p_customer_id': cust, 'p_amount': 100, 'p_collection_date': ISO,
                      'p_account_id': account, 'p_reference': f'تحصيل {role}', 'p_notes': None}, tok[role])
    R.add('التحصيل', f'تحصيل بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
s, res = L.rpc_try('post_customer_collection_account', {'p_customer_id': cust, 'p_amount': 10, 'p_collection_date': ISO,
                  'p_account_id': account, 'p_reference': 'w', 'p_notes': None}, tok['worker'])
R.add('التحصيل', 'التحصيل ممنوع للعامل', s not in (200, 201), 'مرفوض', f'HTTP {s}')

cols = L.select('collections', 'select=id&order=created_at.desc&limit=3', tok['owner'])
for i, role in enumerate(['owner', 'manager', 'accountant']):
    if i < len(cols):
        s, res = L.rpc_try('post_collection_reversal', {'p_collection_id': cols[i]['id'], 'p_document_number': f'RM-CREV-{role}-{tag}',
                          'p_reason': 'عكس تحصيل', 'p_reversal_date': ISO}, tok[role])
        R.add('عكس التحصيل', f'عكس تحصيل بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')

# ---------- ٩) المصروفات وعكسها
for role in ['owner', 'manager', 'accountant']:
    s, res = L.rpc_try('post_expense', {'p_expense_number': f'RM-EXP-{role}-{tag}', 'p_category_id': cat, 'p_expense_date': ISO,
                      'p_amount': 100, 'p_cost_type': 'fixed', 'p_account_id': account, 'p_description': 'مصروف', 'p_notes': None}, tok[role])
    R.add('المصروفات', f'مصروف بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
exps = L.select('expenses', 'select=id&order=created_at.desc&limit=3', tok['owner'])
for i, role in enumerate(['owner', 'manager', 'accountant']):
    if i < len(exps):
        s, res = L.rpc_try('post_expense_reversal', {'p_expense_id': exps[i]['id'], 'p_document_number': f'RM-EREV-{role}-{tag}',
                          'p_reason': 'عكس مصروف', 'p_reversal_date': ISO}, tok[role])
        R.add('عكس المصروف', f'عكس مصروف بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')

# ---------- ١٠) مدفوعات الموردين وعكسها
for role in ['owner', 'manager', 'accountant']:
    s, res = L.rpc_try('post_supplier_payment_account', {'p_supplier_id': supplier, 'p_amount': 100, 'p_payment_date': ISO,
                      'p_account_id': account, 'p_reference': f'دفعة {role}', 'p_notes': None}, tok[role])
    R.add('مدفوعات الموردين', f'دفعة مورد بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
pays = L.select('supplier_payments', 'select=id&order=created_at.desc&limit=3', tok['owner'])
for i, role in enumerate(['owner', 'manager', 'accountant']):
    if i < len(pays):
        s, res = L.rpc_try('post_supplier_payment_reversal', {'p_supplier_payment_id': pays[i]['id'], 'p_document_number': f'RM-PREV-{role}-{tag}',
                          'p_reason': 'عكس دفعة', 'p_reversal_date': ISO}, tok[role])
        R.add('عكس مدفوعات الموردين', f'عكس دفعة بدور {role}', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')

# ---------- ١١) عزل المصانع بعد كل ده
VICTIM = 'aa477e4c-ebcc-43e6-88b1-02ca3ebf0858'
leaks = []
for v in ['v_customer_account_balances', 'v_invoice_balances', 'v_customer_account_statement', 'v_reversal_documents', 'v_sale_discounts']:
    s, rows = L.select_try(v, 'select=*&limit=1000', tok['owner'])
    if 'LEAKB7' in json.dumps(rows, ensure_ascii=False) or VICTIM in json.dumps(rows, ensure_ascii=False):
        leaks.append(v)
R.add('العزل', 'مفيش تسريب بين المصانع بعد كل العمليات', not leaks, 'صفر', ', '.join(leaks) or 'صفر')

R.dump('/workspace/qa/roles-matrix.json')
sm = R.summary()
print(f"\n===== {sm['pass']} نجح / {sm['fail']} فشل من {sm['total']} =====")
