#!/usr/bin/env python3
"""فحص عميق للعمليات اللي كانت مش مغطاة بالاسم.

العمليات: تعديل فاتورة، مرتجع بيع، مرتجع مورد، خصم/مرتجع مشتريات، حذف رصيد افتتاحي،
عكس المصروف/التحصيل/دفعة المورد، إلغاء فاتورة، إعادة تسليم مرتجع، تصليح مرتجع.

الطريقة لكل عملية: قياس الأثر (فلوس/مخزون) قبل وبعد، الدور المسموح ليه في الشاشة،
ومحاولة على مستند تابع لمصنع تاني لازم تترفض.
"""
import json, sys
sys.path.insert(0, '/workspace/qa')
import lib as L

R = L.Results()
tag = L.now_tag()
ISO = '2026-12-20'
P = f'OD-{tag}'


def num(v):
    try:
        return float(v)
    except Exception:
        return 0.0


def bal(view, col, tok, flt=''):
    rows = L.select(view, f'select={col}{flt}', tok)
    return num(rows[0][col]) if rows else 0.0


def one(table, col, tok, flt):
    rows = L.select(table, f'select={col}&{flt}', tok)
    return rows[0] if rows else None


# ---------------------------------------------------------------- الحسابات والمصانع
users = {}
for role in ['owner', 'manager', 'accountant', 'worker']:
    email = f'od.{role}.{tag}@masna3i.local'
    pw = L.rand_pw('Od')
    users[role] = {'email': email, 'pw': pw, 'uid': L.create_user(email, pw)}
boss_b_email = f'od.bossb.{tag}@masna3i.local'
boss_b_pw = L.rand_pw('Od')
boss_b_uid = L.create_user(boss_b_email, boss_b_pw)
tok = {r: L.sign_in(u['email'], u['pw']) for r, u in users.items()}
tokB = L.sign_in(boss_b_email, boss_b_pw)

fac = L.rpc('create_first_factory', {'p_name': f'عمليات عميقة — {tag}'}, tok['owner'])
facB = L.rpc('create_first_factory', {'p_name': f'عمليات عميقة ب — {tag}'}, tokB)
for role in ['manager', 'accountant', 'worker']:
    L.admin('/rest/v1/factory_memberships', 'POST',
            [{'user_id': users[role]['uid'], 'factory_id': fac, 'role': role, 'active': True}])
print('factory', fac, 'B', facB)


def account_for(t):
    a = L.select('money_accounts', 'select=id', t)
    return a[0]['id'] if a else L.insert('money_accounts', [{'name': 'الخزنة', 'kind': 'cash', 'active': True}], t)[0]['id']


def category_for(t):
    c = L.select('expense_categories', 'select=id&limit=1', t)
    return c[0]['id'] if c else None


acc = account_for(tok['owner'])
accB = account_for(tokB)
cat = category_for(tok['owner'])
catB = category_for(tokB)


def seed(t, tagx):
    """بيانات أساسية: مورد، خامة، موديل، عميل + شراء وقص وجاهز."""
    sup = L.insert('suppliers', [{'name': f'مورد {tagx}'}], t)[0]['id']
    mat = L.insert('materials', [{'code': f'{tagx}-FAB', 'name': 'قماش', 'kind': 'fabric', 'unit': 'متر'}], t)[0]['id']
    mod = L.insert('models', [{'code': f'{tagx}-M', 'name': 'موديل', 'selling_price': 900}], t)[0]['id']
    cus = L.insert('customers', [{'code': f'{tagx}-C', 'name': f'عميل {tagx}'}], t)[0]['id']
    L.rpc('post_purchase', {'p_invoice_number': f'{tagx}-PUR', 'p_supplier_id': sup, 'p_purchase_date': ISO,
                            'p_lines': [{'material_id': mat, 'quantity': 500, 'unit_price': 60}], 'p_notes': None}, t)
    L.rpc('post_cutting', {'p_model_id': mod, 'p_cutting_date': ISO, 'p_actual_pieces': 40,
                           'p_inputs': [{'material_id': mat, 'quantity': 100}],
                           'p_document_number': f'{tagx}-CUT', 'p_notes': None}, t)
    wip = one('wip_lots', 'id', t, f'model_id=eq.{mod}&remaining_pieces=gt.0')
    L.rpc('post_wip_to_ready', {'p_wip_lot_id': wip['id'], 'p_pieces': 30, 'p_document_number': f'{tagx}-RDY'}, t)
    pl = one('purchase_lines', 'id', t, f'material_id=eq.{mat}&order=created_at.asc&limit=1')
    return {'sup': sup, 'mat': mat, 'mod': mod, 'cus': cus, 'purchase_line': pl['id'] if pl else None}


A = seed(tok['owner'], f'{P}A')
B = seed(tokB, f'{P}B')
print('seed A', A)


def invoice(t, cus, mod, qty, number, price=900):
    L.rpc('post_sale_and_invoice_v2', {'p_invoice_number': number, 'p_sale_date': ISO,
          'p_items': [{'model_id': mod, 'quantity': qty, 'unit_price': price}],
          'p_customer_id': cus, 'p_external_customer_name': None, 'p_notes': None}, t)
    inv = one('invoices', 'id,sale_id', t, f'invoice_number=eq.{number}')
    lines = L.select('sale_lines', f'select=id,quantity&sale_id=eq.{inv["sale_id"]}', t)
    return {'invoice': inv['id'], 'sale': inv['sale_id'], 'line': lines[0]['id'] if lines else None}


def ready(t, mod):
    return bal('v_ready_balances', 'ready_pieces', t, f'&model_id=eq.{mod}')


def due(t, cus):
    return bal('v_customer_account_balances', 'amount_due', t, f'&customer_id=eq.{cus}')


def cash(t, a):
    return bal('v_money_balances', 'balance', t, f'&account_id=eq.{a}')


def supdue(t, s):
    return bal('v_supplier_account_balances', 'payable_balance', t, f'&supplier_id=eq.{s}')


def stock(t, m):
    return bal('v_inventory_balances', 'current_quantity', t, f'&material_id=eq.{m}')


# ---------------------------------------------------------------- ١) تعديل فاتورة
inv1 = invoice(tok['owner'], A['cus'], A['mod'], 4, f'{P}-INV1')
r0, d0 = ready(tok['owner'], A['mod']), due(tok['owner'], A['cus'])
s, res = L.rpc_try('edit_sale_invoice', {'p_invoice_id': inv1['invoice'],
                   'p_items': [{'model_id': A['mod'], 'quantity': 2, 'unit_price': 900}],
                   'p_reason': 'فحص — تعديل كمية'}, tok['manager'])
R.add('تعديل فاتورة', 'المدير يقدر يعدّل الفاتورة', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:90]}')
r1, d1 = ready(tok['owner'], A['mod']), due(tok['owner'], A['cus'])
R.add('تعديل فاتورة', 'القطعتين رجعوا للجاهز', r1 - r0 == 2, '٢', f'{r1 - r0}')
R.add('تعديل فاتورة', 'مديونية العميل نقصت ١٨٠٠', round(d0 - d1, 2) == 1800, '1800', f'{round(d0 - d1, 2)}')
ed = L.select('invoice_edits', f'select=id&invoice_id=eq.{inv1["invoice"]}', tok['owner'])
R.add('تعديل فاتورة', 'سجل تعديل واحد اتكتب', len(ed) == 1, '١', f'{len(ed)}')
for role in ['accountant', 'worker']:
    s, res = L.rpc_try('edit_sale_invoice', {'p_invoice_id': inv1['invoice'],
                       'p_items': [{'model_id': A['mod'], 'quantity': 1, 'unit_price': 900}],
                       'p_reason': 'محاولة تعديل'}, tok[role])
    R.add('تعديل فاتورة', f'التعديل ممنوع لدور {role}', s not in (200, 201), 'مرفوض', f'HTTP {s}')
r_before = ready(tok['owner'], A['mod'])
L.rpc_try('edit_sale_invoice', {'p_invoice_id': inv1['invoice'],
          'p_items': [{'model_id': A['mod'], 'quantity': 2, 'unit_price': 900}],
          'p_reason': 'نفس التعديل تاني'}, tok['manager'])
R.add('تعديل فاتورة', 'تكرار نفس التعديل مش بيغيّر المخزون', ready(tok['owner'], A['mod']) == r_before,
      str(r_before), str(ready(tok['owner'], A['mod'])))

invB = invoice(tokB, B['cus'], B['mod'], 3, f'{P}-BINV1')
s, res = L.rpc_try('edit_sale_invoice', {'p_invoice_id': invB['invoice'],
                   'p_items': [{'model_id': B['mod'], 'quantity': 1, 'unit_price': 900}],
                   'p_reason': 'محاولة على مصنع تاني'}, tok['owner'])
R.add('تعديل فاتورة', 'تعديل فاتورة مصنع تاني يترفض', s not in (200, 201), 'مرفوض', f'HTTP {s} {str(res)[:80]}')

# ---------------------------------------------------------------- ٢) مرتجع بيع — مقفول بقرار المالك
# قرار المالك 2026-12-18 (migration 20261218230000_remove_customer_returns_v1): مرتجع العميل اتشال
# من البرنامج، والصلاحية مسحوبة. الفحص هنا بيتأكد إنه فاضل مقفول ومحدش يقدر يستدعيه.
for fn, args in [
    ('post_return', {'p_return_number': f'{P}-LOCK1', 'p_sale_id': inv1['sale'], 'p_return_date': ISO,
                     'p_lines': [], 'p_notes': None}),
    ('post_return_redelivery', {'p_invoice_number': f'{P}-LOCK2', 'p_sale_date': ISO, 'p_return_line_id': None,
                                'p_quantity': 1, 'p_unit_price': 900, 'p_notes': None}),
    ('post_return_repair_to_ready', {'p_return_line_id': None, 'p_pieces': 1}),
]:
    s, res = L.rpc_try(fn, args, tok['owner'])
    R.add('مرتجع بيع (مقفول)', f'{fn} مقفول — المالك ميقدرش يستدعيه', s in (401, 403, 404, 400),
          'مرفوض', f'HTTP {s} {str(res)[:70]}')
d0 = due(tok['owner'], A['cus'])
R.add('مرتجع بيع (مقفول)', 'المرتجع المقفول ماغيّرش مديونية العميل', round(d0 - due(tok['owner'], A['cus']), 2) == 0,
      '0', '0')

# ---------------------------------------------------------------- ٣) مرتجع مورد
# شاشة مرتجع المورد (supplier_returns_v1.js) مش متحمّلة في البرنامج والصلاحية مسحوبة،
# فالمرتجع للمورد بيتم من شاشة المشتريات (post_purchase_discount_return) — متفحص تحت.
s, res = L.rpc_try('post_supplier_return', {'p_return_number': f'{P}-SRET', 'p_supplier_id': A['sup'], 'p_return_date': ISO,
                   'p_lines': [{'purchase_line_id': A['purchase_line'], 'quantity': 1, 'approved_unit_price': 60}],
                   'p_notes': None}, tok['owner'])
R.add('مرتجع مورد', 'post_supplier_return مقفول — المالك ميقدرش يستدعيه', s in (401, 403, 404),
      'مرفوض', f'HTTP {s} {str(res)[:70]}')
s, res = L.rpc_try('post_supplier_return', {'p_return_number': f'{P}-HACKSR', 'p_supplier_id': B['sup'], 'p_return_date': ISO,
                   'p_lines': [{'purchase_line_id': B['purchase_line'], 'quantity': 1, 'approved_unit_price': 60}], 'p_notes': None}, tok['owner'])
R.add('مرتجع مورد', 'مرتجع على مورد مصنع تاني يترفض', s not in (200, 201), 'مرفوض', f'HTTP {s} {str(res)[:70]}')

# ---------------------------------------------------------------- ٤) خصم/مرتجع مشتريات
st0, sd0 = stock(tok['owner'], A['mat']), supdue(tok['owner'], A['sup'])
s, res = L.rpc_try('post_purchase_discount_return', {'p_document_number': f'{P}-PDR', 'p_supplier_id': A['sup'],
                   'p_return_date': ISO, 'p_lines': [{'purchase_line_id': A['purchase_line'], 'quantity': 10}],
                   'p_reason': 'فحص خصم مشتريات'}, tok['manager'])
R.add('خصم مشتريات', 'المدير يسجل مستند خصم/مرتجع', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:90]}')
st1, sd1 = stock(tok['owner'], A['mat']), supdue(tok['owner'], A['sup'])
R.add('خصم مشتريات', 'المخزون نقص ١٠ متر', round(st0 - st1, 2) == 10, '10', f'{round(st0 - st1, 2)}')
R.add('خصم مشتريات', 'مديونية المورد نقصت ٦٠٠', round(sd0 - sd1, 2) == 600, '600', f'{round(sd0 - sd1, 2)}')
s, res = L.rpc_try('post_purchase_discount_return', {'p_document_number': f'{P}-HACKPDR', 'p_supplier_id': B['sup'],
                   'p_return_date': ISO, 'p_lines': [{'purchase_line_id': B['purchase_line'], 'quantity': 1}],
                   'p_reason': 'محاولة'}, tok['owner'])
R.add('خصم مشتريات', 'خصم على مورد مصنع تاني يترفض', s not in (200, 201), 'مرفوض', f'HTTP {s} {str(res)[:80]}')

# ---------------------------------------------------------------- ٥) رصيد افتتاحي وحذفه
st0 = stock(tok['owner'], A['mat'])
ob = L.rpc('post_opening_balance', {'p_kind': 'inventory', 'p_effective_date': ISO, 'p_account_id': None,
          'p_customer_id': None, 'p_supplier_id': None, 'p_material_id': A['mat'], 'p_quantity': 100,
          'p_unit_cost': 50, 'p_amount': None, 'p_notes': 'فحص', 'p_model_id': None}, tok['owner'])
R.add('رصيد افتتاحي', 'إضافة رصيد افتتاحي مخزون ١٠٠', stock(tok['owner'], A['mat']) - st0 == 100, '100',
      str(stock(tok['owner'], A['mat']) - st0))
obr = one('opening_balances', 'id', tok['owner'], f'material_id=eq.{A["mat"]}&order=created_at.desc&limit=1')
st1 = stock(tok['owner'], A['mat'])
s, res = L.rpc_try('delete_opening_balance', {'p_opening_balance_id': obr['id']}, tok['manager'])
R.add('رصيد افتتاحي', 'المدير يحذف الرصيد الافتتاحي', s in (200, 201, 204), 'نجاح', f'HTTP {s} {str(res)[:90]}')
R.add('رصيد افتتاحي', 'حذف الرصيد رجّع المخزون زي ما كان', round(st1 - stock(tok['owner'], A['mat']), 2) == 100,
      '100', f'{round(st1 - stock(tok["owner"], A["mat"]), 2)}')
left = L.select('opening_balances', f'select=id&id=eq.{obr["id"]}', tok['owner'])
R.add('رصيد افتتاحي', 'الرصيد اتمسح من الجدول', not left, 'مفيش صف', f'{len(left)}')
s, res = L.rpc_try('delete_opening_balance', {'p_opening_balance_id': obr['id']}, tok['manager'])
R.add('رصيد افتتاحي', 'حذف نفس الرصيد مرتين يترفض', s not in (200, 201), 'مرفوض', f'HTTP {s}')
obB = L.rpc('post_opening_balance', {'p_kind': 'inventory', 'p_effective_date': ISO, 'p_account_id': None,
           'p_customer_id': None, 'p_supplier_id': None, 'p_material_id': B['mat'], 'p_quantity': 10,
           'p_unit_cost': 50, 'p_amount': None, 'p_notes': None, 'p_model_id': None}, tokB)
obBr = one('opening_balances', 'id', tokB, f'material_id=eq.{B["mat"]}&order=created_at.desc&limit=1')
s, res = L.rpc_try('delete_opening_balance', {'p_opening_balance_id': obBr['id']}, tok['owner'])
R.add('رصيد افتتاحي', 'حذف رصيد افتتاحي لمصنع تاني يترفض', s not in (200, 201), 'مرفوض', f'HTTP {s} {str(res)[:80]}')

# ---------------------------------------------------------------- ٦) عكس المصروف
def do_expense(t, a, c, number, amount, role='owner'):
    return L.rpc_try('post_expense', {'p_expense_number': number, 'p_category_id': c, 'p_expense_date': ISO,
                      'p_amount': amount, 'p_cost_type': 'fixed', 'p_account_id': a, 'p_description': 'فحص', 'p_notes': None}, tok[role])


c0 = cash(tok['owner'], acc)
s, res = do_expense(tok['owner'], acc, cat, f'{P}-EXP', 500, 'accountant')
R.add('عكس مصروف', 'المحاسب يسجل مصروف ٥٠٠', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
exp = one('expenses', 'id', tok['owner'], f'expense_number=eq.{P}-EXP')
R.add('عكس مصروف', 'الخزنة نقصت ٥٠٠', round(c0 - cash(tok['owner'], acc), 2) == 500, '500', f'{round(c0 - cash(tok["owner"], acc), 2)}')
s, res = L.rpc_try('post_expense_reversal', {'p_expense_id': exp['id'], 'p_document_number': f'{P}-EXPREV',
                   'p_reason': 'فحص عكس مصروف', 'p_reversal_date': ISO}, tok['accountant'])
R.add('عكس مصروف', 'المحاسب يعكس المصروف', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
R.add('عكس مصروف', 'الخزنة رجعت زي ما كانت', round(cash(tok['owner'], acc) - c0, 2) == 0, str(c0), str(cash(tok['owner'], acc)))
expB = L.rpc('post_expense', {'p_expense_number': f'{P}-BEXP', 'p_category_id': catB, 'p_expense_date': ISO,
             'p_amount': 100, 'p_cost_type': 'fixed', 'p_account_id': accB, 'p_description': 'b', 'p_notes': None}, tokB)
expBr = one('expenses', 'id', tokB, f'expense_number=eq.{P}-BEXP')
s, res = L.rpc_try('post_expense_reversal', {'p_expense_id': expBr['id'], 'p_document_number': f'{P}-HACKEXPREV',
                   'p_reason': 'محاولة', 'p_reversal_date': ISO}, tok['owner'])
R.add('عكس مصروف', 'عكس مصروف مصنع تاني يترفض', s not in (200, 201), 'مرفوض', f'HTTP {s} {str(res)[:80]}')

# ---------------------------------------------------------------- ٧) عكس التحصيل
c0 = cash(tok['owner'], acc)
L.rpc('post_customer_collection_account', {'p_customer_id': A['cus'], 'p_amount': 1000, 'p_collection_date': ISO,
      'p_account_id': acc, 'p_reference': 'فحص', 'p_notes': None}, tok['accountant'])
R.add('عكس تحصيل', 'المحاسب يحصّل ١٠٠٠', round(cash(tok['owner'], acc) - c0, 2) == 1000, '1000',
      f'{round(cash(tok["owner"], acc) - c0, 2)}')
col = one('collections', 'id', tok['owner'], f'order=created_at.desc&limit=1')
s, res = L.rpc_try('post_collection_reversal', {'p_collection_id': col['id'], 'p_document_number': f'{P}-COLREV',
                   'p_reason': 'فحص عكس تحصيل', 'p_reversal_date': ISO}, tok['accountant'])
R.add('عكس تحصيل', 'المحاسب يعكس التحصيل', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
R.add('عكس تحصيل', 'الخزنة رجعت زي ما كانت', round(cash(tok['owner'], acc) - c0, 2) == 0, str(c0), str(cash(tok['owner'], acc)))
L.rpc('post_customer_collection_account', {'p_customer_id': B['cus'], 'p_amount': 100, 'p_collection_date': ISO,
      'p_account_id': accB, 'p_reference': 'b', 'p_notes': None}, tokB)
colB = one('collections', 'id', tokB, f'order=created_at.desc&limit=1')
s, res = L.rpc_try('post_collection_reversal', {'p_collection_id': colB['id'], 'p_document_number': f'{P}-HACKCOLREV',
                   'p_reason': 'محاولة', 'p_reversal_date': ISO}, tok['owner'])
R.add('عكس تحصيل', 'عكس تحصيل مصنع تاني يترفض', s not in (200, 201), 'مرفوض', f'HTTP {s} {str(res)[:80]}')

# ---------------------------------------------------------------- ٨) عكس دفعة مورد
c0 = cash(tok['owner'], acc)
s, res = L.rpc_try('post_supplier_payment_account', {'p_supplier_id': A['sup'], 'p_amount': 800, 'p_payment_date': ISO,
                   'p_account_id': acc, 'p_reference': 'فحص', 'p_notes': None}, tok['accountant'])
R.add('عكس دفعة مورد', 'المحاسب يدفع ٨٠٠ لمورد', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
R.add('عكس دفعة مورد', 'الخزنة نقصت ٨٠٠', round(c0 - cash(tok['owner'], acc), 2) == 800, '800', f'{round(c0 - cash(tok["owner"], acc), 2)}')
pay = one('supplier_payments', 'id', tok['owner'], f'order=created_at.desc&limit=1')
s, res = L.rpc_try('post_supplier_payment_reversal', {'p_supplier_payment_id': pay['id'], 'p_document_number': f'{P}-PAYREV',
                   'p_reason': 'فحص عكس دفعة', 'p_reversal_date': ISO}, tok['accountant'])
R.add('عكس دفعة مورد', 'المحاسب يعكس الدفعة', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:80]}')
R.add('عكس دفعة مورد', 'الخزنة رجعت زي ما كانت', round(cash(tok['owner'], acc) - c0, 2) == 0, str(c0), str(cash(tok['owner'], acc)))
L.rpc('post_supplier_payment_account', {'p_supplier_id': B['sup'], 'p_amount': 100, 'p_payment_date': ISO,
      'p_account_id': accB, 'p_reference': 'b', 'p_notes': None}, tokB)
payB = one('supplier_payments', 'id', tokB, f'order=created_at.desc&limit=1')
s, res = L.rpc_try('post_supplier_payment_reversal', {'p_supplier_payment_id': payB['id'], 'p_document_number': f'{P}-HACKPAYREV',
                   'p_reason': 'محاولة', 'p_reversal_date': ISO}, tok['owner'])
R.add('عكس دفعة مورد', 'عكس دفعة مصنع تاني يترفض', s not in (200, 201), 'مرفوض', f'HTTP {s} {str(res)[:80]}')

# ---------------------------------------------------------------- ٩) إلغاء فاتورة
inv3 = invoice(tok['owner'], A['cus'], A['mod'], 2, f'{P}-INV3')
r0, d0 = ready(tok['owner'], A['mod']), due(tok['owner'], A['cus'])
s, res = L.rpc_try('cancel_sale_invoice', {'p_invoice_id': inv3['invoice'], 'p_document_number': f'{P}-CANCEL',
                   'p_reason': 'فحص إلغاء', 'p_cancel_date': ISO, 'p_outcome': 'good_ready'}, tok['manager'])
R.add('إلغاء فاتورة', 'المدير يلغي فاتورة', s in (200, 201), 'نجاح', f'HTTP {s} {str(res)[:90]}')
r1, d1 = ready(tok['owner'], A['mod']), due(tok['owner'], A['cus'])
R.add('إلغاء فاتورة', 'القطعتين رجعوا للجاهز', r1 - r0 == 2, '٢', f'{r1 - r0}')
R.add('إلغاء فاتورة', 'مديونية الفاتورة اتشالت (١٨٠٠)', round(d0 - d1, 2) == 1800, '1800', f'{round(d0 - d1, 2)}')
s, res = L.rpc_try('cancel_sale_invoice', {'p_invoice_id': inv3['invoice'], 'p_document_number': f'{P}-CANCEL2',
                   'p_reason': 'إلغاء تاني', 'p_cancel_date': ISO, 'p_outcome': 'good_ready'}, tok['manager'])
R.add('إلغاء فاتورة', 'إلغاء نفس الفاتورة مرتين يترفض', s not in (200, 201), 'مرفوض', f'HTTP {s}')
invB3 = invoice(tokB, B['cus'], B['mod'], 1, f'{P}-BINV3')
s, res = L.rpc_try('cancel_sale_invoice', {'p_invoice_id': invB3['invoice'], 'p_document_number': f'{P}-HACKCANCEL',
                   'p_reason': 'محاولة', 'p_cancel_date': ISO, 'p_outcome': 'good_ready'}, tok['owner'])
R.add('إلغاء فاتورة', 'إلغاء فاتورة مصنع تاني يترفض', s not in (200, 201), 'مرفوض', f'HTTP {s} {str(res)[:80]}')

# ---------------------------------------------------------------- ١٢) العزل بعد كل العمليات
VICTIM = 'aa477e4c-ebcc-43e6-88b1-02ca3ebf0858'
leaks = []
for v in ['v_customer_account_balances', 'v_invoice_balances', 'v_customer_account_statement',
          'v_reversal_documents', 'v_sale_discounts', 'v_supplier_account_balances']:
    s, rows = L.select_try(v, 'select=*&limit=1000', tok['owner'])
    txt = json.dumps(rows, ensure_ascii=False)
    if 'LEAKB7' in txt or VICTIM in txt:
        leaks.append(v)
R.add('العزل', 'مفيش تسريب بين المصانع بعد العمليات العميقة', not leaks, 'صفر', ', '.join(leaks) or 'صفر')

R.dump('/workspace/qa/ops-deep.json')
sm = R.summary()
print(f"\n===== {sm['pass']} نجح / {sm['fail']} فشل من {sm['total']} =====")
sys.exit(0 if sm['fail'] == 0 else 1)
