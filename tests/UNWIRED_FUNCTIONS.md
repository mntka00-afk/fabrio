# دوال فيها `FOR UPDATE` — خريطة، ومطلوب فحصها لو اتربطت بشاشة

## ليه الملف ده
`FOR UPDATE` جوه دالة `SECURITY INVOKER` بيرجع «مش موجود» لأي دور مالوش صلاحية `UPDATE` على الجدول — ده كان سبب عطل المحاسب (تحصيل) والعامل (قص). القاعدة: **العيب بيتصلح بنطاق المصنع أو بقفل استشاري، مش بفتح الصلاحية.**

الملف ده بيحصر كل دالة فيها النمط ده، ويقول كل واحدة: مربوطة بأنهي شاشة، مغطاة بالفحص الآلي ولا لأ، وإيه اللي لازم يتفحص قبل ما تتربط بشاشة أو تتغير.

## القياس
- **22 دالة** في `public` فيها `FOR UPDATE` (استعلام على `pg_proc`، 2026-12-31).
- **21** منها بتتنادى من شاشة فعلًا (بحث في كل `.js`/`.html` عن `rpc('الاسم'` و`rpc: 'الاسم'`).
- **1** مالهاش أي منادي لا في الواجهة ولا في الداتابيز: `post_supplier_payment`.
- **8** منها مش مغطاة بالفحص الآلي اليوم (بحث بالاسم في `qa/e2e_check.py` و`qa/roles_matrix.py`).

**تصحيح رقم قديم:** كنت قلت «~19 دالة مش مربوطة بشاشة». الرقم ده طلع من بحث حرفي فاته 5 دوال بتتنادى من خلال جدول إعدادات في `reversal_v1.js` (`rpc: 'post_expense_reversal'` … إلخ). القياس الصح: **دالة واحدة** بس هي الكود الميت.

## القواعد الثابتة لأي دالة من دول
1. **عزل المصانع:** استدعاء نفس الدالة على مستند/كيان تابع لمصنع تاني لازم يرجّع 403 (أو «مش موجود» بشرط ما يعدّلش حاجة)، والقيم المرجعة متبانش. الاختبار: `qa/e2e_check.py` — قسم «أمان مستندات العكس».
2. **الدور الأقل صلاحية:** الدالة تتنفذ بالدور المسموح ليه في المصفوفة (owner/manager/accountant/worker) — والقفل يشتغل معاه. الاختبار: `qa/roles_matrix.py`.
3. **التكرار:** نفس الاستدعاء مرتين بالضغط مرتين ما يعملش مستندين.
4. **الأرقام:** أي مبلغ أو كمية بعد التنفيذ لازم تتطابق مع حركة واحدة بس (`money_movements` أو `inventory_movements`) — مش اتنين ولا صفر.
5. **الطباعة:** لو الدالة بتغيّر رصيد أو كمية، جرّب الطباعة بعدها — الأرقام بتيجي من مصدر واحد بس.

## الدوال

| الدالة | بتعمل إيه | جداول بتلمسها مباشرة | الشاشة | تغطية الفحص الآلي |
|---|---|---|---|---|
| `cancel_sale_invoice` | إلغاء فاتورة بيع | returns | `reversal_v1.js:25` | e2e(1) |
| `delete_opening_balance` | مسح رصيد افتتاحي | inventory_layers، inventory_movements، money_movements، opening_balances، ready_lots، wip_lots | `opening_v1.js:247` | **مفيش** |
| `edit_sale_invoice` | تعديل فاتورة بيع | invoice_edits، invoice_lines، ready_lots، sale_lines، sale_ready_allocations، sales | `invoice_edit_v1.js:86` | **مفيش** |
| `post_collection_reversal` | إلغاء تحصيل من عميل | collection_allocations، collections، money_movements | `reversal_v1.js:13` | matrix(1) |
| `post_customer_collection_account` | تحصيل من عميل على خزنة/حساب | collections، money_movements | `customer_accounts_v1.js:242` | e2e(4), matrix(2) |
| `post_cutting` | تسجيل قص | cutting_input_allocations، cutting_inputs، cutting_operations، inventory_layers، inventory_movements، wip_lots | `cutting_v1.js:209` | e2e(2), matrix(1) |
| `post_expense_reversal` | إلغاء مصروف | expenses، money_movements | `reversal_v1.js:7` | matrix(1) |
| `post_purchase_discount_return` | مرتجع/خصم مشتريات من مورد | inventory_layers، inventory_movements، supplier_return_lines، supplier_returns | `discount_return_v1.js:235` | **مفيش** |
| `post_ready_transfer` | نقل بين موديلات الجاهز | ready_lots، ready_transfers | `ready_transfer_v1.js:86` | matrix(1) |
| `post_return` | مرتجع بيع | ready_lots، return_damage_lots، return_line_sale_ready_allocations، return_lines، returns | `returns_v1.js:151` | **مفيش** |
| `post_return_redelivery` | إعادة تسليم مرتجع (فاتورة جديدة) | invoice_lines، invoices، ready_lots، sale_lines، sale_ready_allocations، sales | `returns_v1.js:203` | **مفيش** |
| `post_return_repair_to_ready` | مرتجع اتصلح ورجع للجاهز | ready_lots، return_damage_lots | `returns_v1.js:176` | **مفيش** |
| `post_sale_discount` | خصم على فاتورة بيع | sale_discounts | `discount_return_v1.js:314` | e2e(1), matrix(2) |
| `post_sale_discount_return` | مرتجع مع خصم | ready_lots، return_damage_lots، return_line_sale_ready_allocations، return_lines، returns | `discount_return_v1.js:137` | e2e(1), matrix(1) |
| `post_sale_discount_reversal` | عكس خصم بيع | sale_discount_reversals | `printing_v1.js:294` | e2e(1) |
| `post_sale_return_reversal` | عكس مرتجع بيع | ready_lots، return_damage_lots، sale_return_reversals | `printing_v1.js:283` | e2e(1) |
| `post_stocktake` | جرد مخزون | inventory_layers، inventory_movements | `inventory_v1.js:56` | matrix(2) |
| `post_supplier_payment` | دفع مورد (بنظام التوزيع على فواتير) | money_movements، supplier_payment_allocations، supplier_payments | **مفيش** | **مفيش** |
| `post_supplier_payment_account` | دفع مورد على حساب | money_movements، supplier_payments | `supplier_payments_v1.js:86` | matrix(1) |
| `post_supplier_payment_reversal` | إلغاء دفعة مورد | money_movements، supplier_payment_allocations، supplier_payments | `reversal_v1.js:19` | matrix(1) |
| `post_supplier_return` | مرتجع لمورد | inventory_layers، inventory_movements، supplier_return_lines، supplier_returns | `supplier_returns_v1.js:212` | **مفيش** |
| `post_wip_to_ready` | تحويل من تحت التشغيل للجاهز | ready_lots، wip_lots | `wip_v1.js:69` | e2e(1), matrix(3) |

## التفاصيل

### `cancel_sale_invoice` — إلغاء فاتورة بيع
- التوقيع: `cancel_sale_invoice(p_invoice_id uuid, p_document_number text, p_reason text, p_cancel_date date, p_outcome return_line_outcome)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261224_account_collections_v1.sql`
- جداول بتلمسها مباشرة: `returns`
- الشاشة: `reversal_v1.js:25`
- تغطية الفحص الآلي: e2e(1)
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `delete_opening_balance` — مسح رصيد افتتاحي
- التوقيع: `delete_opening_balance(p_opening_balance_id uuid)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261219170100_opening_balance_wip_and_edit_delete.sql`
- جداول بتلمسها مباشرة: `inventory_layers`، `inventory_movements`، `money_movements`، `opening_balances`، `ready_lots`، `wip_lots`
- الشاشة: `opening_v1.js:247`
- تغطية الفحص الآلي: **مفيش**
- يتفحص: الرصيد قبل/بعد: `money_movements` بيزيد حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد يتطابق مع مجموع الحركات.
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `edit_sale_invoice` — تعديل فاتورة بيع
- التوقيع: `edit_sale_invoice(p_invoice_id uuid, p_items jsonb, p_reason text, p_notes text)`
- نوعها: SECURITY DEFINER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261224_roles_v1_guards.sql`
- جداول بتلمسها مباشرة: `invoice_edits`، `invoice_lines`، `ready_lots`، `sale_lines`، `sale_ready_allocations`، `sales`
- الشاشة: `invoice_edit_v1.js:86`
- تغطية الفحص الآلي: **مفيش**
- يتفحص: الرصيد قبل/بعد: `money_movements` بيزيد حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد يتطابق مع مجموع الحركات.
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_collection_reversal` — إلغاء تحصيل من عميل
- التوقيع: `post_collection_reversal(p_collection_id uuid, p_document_number text, p_reason text, p_reversal_date date)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261219230000_document_reversals.sql`
- جداول بتلمسها مباشرة: `collection_allocations`، `collections`، `money_movements`
- الشاشة: `reversal_v1.js:13`
- تغطية الفحص الآلي: matrix(1)
- يتفحص: الرصيد قبل/بعد: `money_movements` بيزيد حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد يتطابق مع مجموع الحركات.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_customer_collection_account` — تحصيل من عميل على خزنة/حساب
- التوقيع: `post_customer_collection_account(p_customer_id uuid, p_amount numeric, p_collection_date date, p_account_id uuid, p_reference text, p_notes text)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261231_fix_collection_for_accountant.sql`
- جداول بتلمسها مباشرة: `collections`، `money_movements`
- الشاشة: `customer_accounts_v1.js:242`
- تغطية الفحص الآلي: e2e(4), matrix(2)
- يتفحص: الرصيد قبل/بعد: `money_movements` بيزيد حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد يتطابق مع مجموع الحركات.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_cutting` — تسجيل قص
- التوقيع: `post_cutting(p_model_id uuid, p_cutting_date date, p_actual_pieces integer, p_inputs jsonb, p_document_number text, p_notes text)`
- نوعها: SECURITY DEFINER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261231_fix_cutting_for_worker.sql`
- جداول بتلمسها مباشرة: `cutting_input_allocations`، `cutting_inputs`، `cutting_operations`، `inventory_layers`، `inventory_movements`، `wip_lots`
- الشاشة: `cutting_v1.js:209`
- تغطية الفحص الآلي: e2e(2), matrix(1)
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_expense_reversal` — إلغاء مصروف
- التوقيع: `post_expense_reversal(p_expense_id uuid, p_document_number text, p_reason text, p_reversal_date date)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261219230000_document_reversals.sql`
- جداول بتلمسها مباشرة: `expenses`، `money_movements`
- الشاشة: `reversal_v1.js:7`
- تغطية الفحص الآلي: matrix(1)
- يتفحص: الرصيد قبل/بعد: `money_movements` بيزيد حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد يتطابق مع مجموع الحركات.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_purchase_discount_return` — مرتجع/خصم مشتريات من مورد
- التوقيع: `post_purchase_discount_return(p_document_number text, p_supplier_id uuid, p_return_date date, p_lines jsonb, p_reason text)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261219140000_discount_and_return_documents.sql`
- جداول بتلمسها مباشرة: `inventory_layers`، `inventory_movements`، `supplier_return_lines`، `supplier_returns`
- الشاشة: `discount_return_v1.js:235`
- تغطية الفحص الآلي: **مفيش**
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_ready_transfer` — نقل بين موديلات الجاهز
- التوقيع: `post_ready_transfer(p_from_model_id uuid, p_to_model_id uuid, p_pieces integer, p_document_number text, p_reason text, p_transfer_date date)`
- نوعها: SECURITY DEFINER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261224_roles_v1_guards.sql`
- جداول بتلمسها مباشرة: `ready_lots`، `ready_transfers`
- الشاشة: `ready_transfer_v1.js:86`
- تغطية الفحص الآلي: matrix(1)
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_return` — مرتجع بيع
- التوقيع: `post_return(p_return_number text, p_sale_id uuid, p_return_date date, p_lines jsonb, p_notes text)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20260918025600_reporting_data_contract_foundation.sql`
- جداول بتلمسها مباشرة: `ready_lots`، `return_damage_lots`، `return_line_sale_ready_allocations`، `return_lines`، `returns`
- الشاشة: `returns_v1.js:151`
- تغطية الفحص الآلي: **مفيش**
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_return_redelivery` — إعادة تسليم مرتجع (فاتورة جديدة)
- التوقيع: `post_return_redelivery(p_invoice_number text, p_sale_date date, p_return_line_id uuid, p_quantity integer, p_unit_price numeric, p_notes text)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20260918025600_reporting_data_contract_foundation.sql`
- جداول بتلمسها مباشرة: `invoice_lines`، `invoices`، `ready_lots`، `sale_lines`، `sale_ready_allocations`، `sales`
- الشاشة: `returns_v1.js:203`
- تغطية الفحص الآلي: **مفيش**
- يتفحص: الرصيد قبل/بعد: `money_movements` بيزيد حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد يتطابق مع مجموع الحركات.
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_return_repair_to_ready` — مرتجع اتصلح ورجع للجاهز
- التوقيع: `post_return_repair_to_ready(p_return_line_id uuid, p_pieces integer)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20260918122234_returns_damage_dispositions_and_discounted_sale_v1.sql`
- جداول بتلمسها مباشرة: `ready_lots`، `return_damage_lots`
- الشاشة: `returns_v1.js:176`
- تغطية الفحص الآلي: **مفيش**
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_sale_discount` — خصم على فاتورة بيع
- التوقيع: `post_sale_discount(p_sale_id uuid, p_document_number text, p_amount numeric, p_reason text, p_discount_date date)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261220020000_sale_discount_document.sql`
- جداول بتلمسها مباشرة: `sale_discounts`
- الشاشة: `discount_return_v1.js:314`
- تغطية الفحص الآلي: e2e(1), matrix(2)
- يتفحص: الرصيد قبل/بعد: `money_movements` بيزيد حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد يتطابق مع مجموع الحركات.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_sale_discount_return` — مرتجع مع خصم
- التوقيع: `post_sale_discount_return(p_document_number text, p_sale_id uuid, p_return_date date, p_lines jsonb, p_reason text)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261224_account_collections_v1.sql`
- جداول بتلمسها مباشرة: `ready_lots`، `return_damage_lots`، `return_line_sale_ready_allocations`، `return_lines`، `returns`
- الشاشة: `discount_return_v1.js:137`
- تغطية الفحص الآلي: e2e(1), matrix(1)
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_sale_discount_reversal` — عكس خصم بيع
- التوقيع: `post_sale_discount_reversal(p_discount_id uuid, p_document_number text, p_reason text, p_reversal_date date)`
- نوعها: SECURITY DEFINER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261224_roles_v1_guards.sql`
- جداول بتلمسها مباشرة: `sale_discount_reversals`
- الشاشة: `printing_v1.js:294`
- تغطية الفحص الآلي: e2e(1)
- يتفحص: الرصيد قبل/بعد: `money_movements` بيزيد حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد يتطابق مع مجموع الحركات.
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_sale_return_reversal` — عكس مرتجع بيع
- التوقيع: `post_sale_return_reversal(p_return_id uuid, p_document_number text, p_reason text, p_reversal_date date)`
- نوعها: SECURITY DEFINER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261224_roles_v1_guards.sql`
- جداول بتلمسها مباشرة: `ready_lots`، `return_damage_lots`، `sale_return_reversals`
- الشاشة: `printing_v1.js:283`
- تغطية الفحص الآلي: e2e(1)
- يتفحص: الرصيد قبل/بعد: `money_movements` بيزيد حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد يتطابق مع مجموع الحركات.
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_stocktake` — جرد مخزون
- التوقيع: `post_stocktake(p_material_id uuid, p_actual_quantity numeric, p_effective_date date, p_notes text)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20260918120000_reconcile_stocktake_migration_tracking.sql`
- جداول بتلمسها مباشرة: `inventory_layers`، `inventory_movements`
- الشاشة: `inventory_v1.js:56`
- تغطية الفحص الآلي: matrix(2)
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_supplier_payment` — دفع مورد (بنظام التوزيع على فواتير)
- التوقيع: `post_supplier_payment(p_supplier_id uuid, p_payment_date date, p_account_id uuid, p_allocations jsonb, p_reference text, p_notes text)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: مش لاقيه في `supabase/migrations` (اتعرّفت في baseline)
- جداول بتلمسها مباشرة: `money_movements`، `supplier_payment_allocations`، `supplier_payments`
- الشاشة: **مفيش — كود مش مستخدم**
- تغطية الفحص الآلي: **مفيش**
- يتفحص: الرصيد قبل/بعد: `money_movements` بيزيد حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد يتطابق مع مجموع الحركات.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_supplier_payment_account` — دفع مورد على حساب
- التوقيع: `post_supplier_payment_account(p_supplier_id uuid, p_amount numeric, p_payment_date date, p_account_id uuid, p_reference text, p_notes text)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261231_fix_supplier_payment_for_accountant.sql`
- جداول بتلمسها مباشرة: `money_movements`، `supplier_payments`
- الشاشة: `supplier_payments_v1.js:86`
- تغطية الفحص الآلي: matrix(1)
- يتفحص: الرصيد قبل/بعد: `money_movements` بيزيد حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد يتطابق مع مجموع الحركات.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_supplier_payment_reversal` — إلغاء دفعة مورد
- التوقيع: `post_supplier_payment_reversal(p_supplier_payment_id uuid, p_document_number text, p_reason text, p_reversal_date date)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261219230000_document_reversals.sql`
- جداول بتلمسها مباشرة: `money_movements`، `supplier_payment_allocations`، `supplier_payments`
- الشاشة: `reversal_v1.js:19`
- تغطية الفحص الآلي: matrix(1)
- يتفحص: الرصيد قبل/بعد: `money_movements` بيزيد حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد يتطابق مع مجموع الحركات.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_supplier_return` — مرتجع لمورد
- التوقيع: `post_supplier_return(p_return_number text, p_supplier_id uuid, p_return_date date, p_lines jsonb, p_notes text)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20260918114116_fix_supplier_return_rpc_v1.sql`
- جداول بتلمسها مباشرة: `inventory_layers`، `inventory_movements`، `supplier_return_lines`، `supplier_returns`
- الشاشة: `supplier_returns_v1.js:212`
- تغطية الفحص الآلي: **مفيش**
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

### `post_wip_to_ready` — تحويل من تحت التشغيل للجاهز
- التوقيع: `post_wip_to_ready(p_wip_lot_id uuid, p_pieces integer, p_document_number text)`
- نوعها: SECURITY INVOKER
- آخر ملف migration فيه التعريف: `supabase/migrations/20261219170100_opening_balance_wip_and_edit_delete.sql`
- جداول بتلمسها مباشرة: `ready_lots`، `wip_lots`
- الشاشة: `wip_v1.js:69`
- تغطية الفحص الآلي: e2e(1), matrix(3)
- يتفحص: الكمية قبل/بعد على اللوط أو المادة: فرق واحد بس، ومجموع `inventory_movements` يساوي الفرق.
- يتفحص: تنفيذها بدور مالوش `UPDATE` على الجداول دي (زي accountant أو worker) — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → 403، ومفيش أي تعديل في الداتابيز.
- يتفحص: استدعاء مرتين → مستند واحد بس.

## اللي مالوش تغطية في الأداة دلوقتي

- `delete_opening_balance` — مسح رصيد افتتاحي (`supabase/migrations/20261219170100_opening_balance_wip_and_edit_delete.sql`)
- `edit_sale_invoice` — تعديل فاتورة بيع (`supabase/migrations/20261224_roles_v1_guards.sql`)
- `post_purchase_discount_return` — مرتجع/خصم مشتريات من مورد (`supabase/migrations/20261219140000_discount_and_return_documents.sql`)
- `post_return` — مرتجع بيع (`supabase/migrations/20260918025600_reporting_data_contract_foundation.sql`)
- `post_return_redelivery` — إعادة تسليم مرتجع (فاتورة جديدة) (`supabase/migrations/20260918025600_reporting_data_contract_foundation.sql`)
- `post_return_repair_to_ready` — مرتجع اتصلح ورجع للجاهز (`supabase/migrations/20260918122234_returns_damage_dispositions_and_discounted_sale_v1.sql`)
- `post_supplier_payment` — دفع مورد (بنظام التوزيع على فواتير)
- `post_supplier_return` — مرتجع لمورد (`supabase/migrations/20260918114116_fix_supplier_return_rpc_v1.sql`)

## المربوط بشاشة بس مش مغطى بالاسم

دوال بتتنادى من شاشة وبتلمس فلوس أو مخزون، ومفيش فحص بالاسم ليها في الأداة — أول ما تتغير أو تتربط بشاشة جديدة، تاخد فحص زي اللي فوق:

- `delete_opening_balance` — مسح رصيد افتتاحي → `opening_v1.js:247`
- `edit_sale_invoice` — تعديل فاتورة بيع → `invoice_edit_v1.js:86`
- `post_purchase_discount_return` — مرتجع/خصم مشتريات من مورد → `discount_return_v1.js:235`
- `post_return` — مرتجع بيع → `returns_v1.js:151`
- `post_return_redelivery` — إعادة تسليم مرتجع (فاتورة جديدة) → `returns_v1.js:203`
- `post_return_repair_to_ready` — مرتجع اتصلح ورجع للجاهز → `returns_v1.js:176`
- `post_supplier_return` — مرتجع لمورد → `supplier_returns_v1.js:212`

## لو ربطت واحدة منهم بشاشة

1. زوّد فحص بالاسم في `qa/roles_matrix.py` (كل دور مسموح) و`qa/e2e_check.py` (السيناريو الكامل).
2. شغّل `bash qa/run.sh` — لازم يطلع 0 فشل، والتنضيف هيشتغل لوحده بعدها.
3. لو الفحص كشف مشكلة في العزل، متصلحهاش بفتح صلاحية — استخدم نطاق المصنع أو قفل استشاري.
