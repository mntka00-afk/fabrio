# دوال فيها `FOR UPDATE` — خريطة الحالة، وإيه اللي بيتفحص في كل واحدة

## ليه الملف ده
`FOR UPDATE` جوه دالة `SECURITY INVOKER` بيرجع «مش موجود» لأي دور مالوش صلاحية `UPDATE` على الجدول — ده كان سبب عطل المحاسب (تحصيل) والعامل (قص). القاعدة: **العيب بيتصلح بنطاق المصنع أو بقفل استشاري، مش بفتح الصلاحية.**

الملف بيحصر كل دالة فيها النمط ده، وحالة كل واحدة، والفحص اللي بيغطيها في `tests/`.

## ⚠ متحملهمش — شاشتين متشالتين بقرار محمد
- **مرتجع المورد** (`post_supplier_return` / `supplier_returns_v1.js`): محمد شاله بنفسه يوم **١٩ ديسمبر ٢٠٢٦**، واعتمد بدله **«خصم ومرتجع» من شاشة المشتريات** (`post_purchase_discount_return`) — وده اللي شغال ومتفحص.
- **النقل بين الموديلات** (`post_ready_transfer` / `ready_transfer_v1.js`): محمد رفضه بنفسه يوم **٢١ ديسمبر ٢٠٢٦** ووصفه إنه **مالوش لازمة عنده**.

الدالتين موجودين في الداتابيز وشغالين تقنيًا، بس الشاشات مش متحمّلة **عن قصد مش بالغلط**. لو حد ربطهم بعد كده، يبقى بيرجّع قرار اتشال. المصدر: `/memory/knowledge/decisions/masna3i-factory-decisions.md`.

## القياس
- **22 دالة** في `public` فيها `FOR UPDATE` (استعلام على `pg_proc`، 2026-12-31).
- **16** بتتنادى من شاشة **محمّلة فعلًا** في `index.html` (مش أي ملف موجود في الريبو).
- **3** مقفولة بقرار المالك (مرتجع العميل — migration `20261218230000_remove_customer_returns_v1.sql`).
- **2** شاشتها موجودة كملف بس **مش متحمّلة** في `index.html`، وده **بقرار محمد**: `post_ready_transfer` (٢١ ديسمبر) و`post_supplier_return` (١٩ ديسمبر).
- **1** كود ميت مالهاش أي منادي: `post_supplier_payment`.

**تصحيحين لقياس قديم:** «~19 دالة مش مربوطة بشاشة» كان غلط (بحث حرفي فات الدوال اللي بتتنادى من جدول إعدادات في `reversal_v1.js`)، و«21 مربوطة بشاشة» كان بيعتبر أي ملف JS في الريبو شاشة — وفي ملفات مش متحمّلة في `index.html` أصلًا (زي `returns_v1.js`).

## القواعد الثابتة لأي دالة من دول
1. **عزل المصانع:** استدعاء الدالة على مستند/كيان تابع لمصنع تاني لازم يترفض وميغيّرش حاجة.
2. **الدور المسموح ليه في الشاشة:** العملية لازم تنجح للدور اللي الشاشة بتسمح له (owner/manager/accountant/worker حسب الشاشة).
3. **التكرار:** نفس الاستدعاء مرتين ما يعملش مستندين ولا يغيّر الرصيد مرتين.
4. **الأرقام:** أي مبلغ أو كمية بعد التنفيذ لازم يطابق حركة واحدة بس، ونتأكد بالقياس قبل/بعد مش بالنظر للرسالة.
5. **الطباعة:** لو الدالة بتغيّر رصيد أو كمية، الأرقام في الطباعة لازم تيجي من مصدر واحد.

## الحالة والفحص

| الدالة | الحالة | الفحص اللي بيغطيها |
|---|---|---|
| `cancel_sale_invoice` | مربوط بشاشة شغّالة | e2e(1), ops_deep(3) |
| `delete_opening_balance` | مربوط بشاشة شغّالة | ops_deep(3) |
| `edit_sale_invoice` | مربوط بشاشة شغّالة | ops_deep(4) |
| `post_collection_reversal` | مربوط بشاشة شغّالة | roles_matrix(1), ops_deep(2) |
| `post_customer_collection_account` | مربوط بشاشة شغّالة | e2e(4), roles_matrix(2), ops_deep(2) |
| `post_cutting` | مربوط بشاشة شغّالة | e2e(2), roles_matrix(1), ops_deep(1) |
| `post_expense_reversal` | مربوط بشاشة شغّالة | roles_matrix(1), ops_deep(2) |
| `post_purchase_discount_return` | مربوط بشاشة شغّالة | ops_deep(3) |
| `post_ready_transfer` | **مقفولة بقرار محمد — ٢١ ديسمبر ٢٠٢٦** (مالهاش لازمة عنده) | roles_matrix(1) |
| `post_return` | مقفول بقرار المالك | ops_deep(1) |
| `post_return_redelivery` | مقفول بقرار المالك | ops_deep(1) |
| `post_return_repair_to_ready` | مقفول بقرار المالك | ops_deep(1) |
| `post_sale_discount` | مربوط بشاشة شغّالة | e2e(1), roles_matrix(2) |
| `post_sale_discount_return` | مربوط بشاشة شغّالة | e2e(1), roles_matrix(1) |
| `post_sale_discount_reversal` | مربوط بشاشة شغّالة | e2e(1) |
| `post_sale_return_reversal` | مربوط بشاشة شغّالة | e2e(1) |
| `post_stocktake` | مربوط بشاشة شغّالة | roles_matrix(2) |
| `post_supplier_payment` | كود ميت (مفيش منادي) | **مفيش** |
| `post_supplier_payment_account` | مربوط بشاشة شغّالة | roles_matrix(1), ops_deep(2) |
| `post_supplier_payment_reversal` | مربوط بشاشة شغّالة | roles_matrix(1), ops_deep(2) |
| `post_supplier_return` | **مقفولة بقرار محمد — ١٩ ديسمبر ٢٠٢٦** (اعتمد بدلها خصم ومرتجع من شاشة المشتريات) | ops_deep(3) |
| `post_wip_to_ready` | مربوط بشاشة شغّالة | e2e(1), roles_matrix(3), ops_deep(1) |

## تفاصيل الدوال

### `cancel_sale_invoice`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `cancel_sale_invoice(p_invoice_id uuid, p_document_number text, p_reason text, p_cancel_date date, p_outcome return_line_outcome)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20261224_account_collections_v1.sql`
- جداول بتلمسها مباشرة: `returns`
- الشاشة: `reversal_v1.js:25`
- تغطية الفحص: e2e(1), ops_deep(3)
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `delete_opening_balance`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `delete_opening_balance(p_opening_balance_id uuid)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20261219170100_opening_balance_wip_and_edit_delete.sql`
- جداول بتلمسها مباشرة: `inventory_layers`، `inventory_movements`، `money_movements`، `opening_balances`، `ready_lots`، `wip_lots`
- الشاشة: `opening_v1.js:247`
- تغطية الفحص: ops_deep(3)
- يتفحص: الرصيد قبل/بعد: حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد = مجموع الحركات.
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `edit_sale_invoice`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `edit_sale_invoice(p_invoice_id uuid, p_items jsonb, p_reason text, p_notes text)` — SECURITY DEFINER
- ملف التعريف: `supabase/migrations/20261224_roles_v1_guards.sql`
- جداول بتلمسها مباشرة: `invoice_edits`، `invoice_lines`، `ready_lots`، `sale_lines`، `sale_ready_allocations`، `sales`
- الشاشة: `invoice_edit_v1.js:86`
- تغطية الفحص: ops_deep(4)
- يتفحص: الرصيد قبل/بعد: حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد = مجموع الحركات.
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_collection_reversal`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_collection_reversal(p_collection_id uuid, p_document_number text, p_reason text, p_reversal_date date)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20261219230000_document_reversals.sql`
- جداول بتلمسها مباشرة: `collection_allocations`، `collections`، `money_movements`
- الشاشة: `reversal_v1.js:13`
- تغطية الفحص: roles_matrix(1), ops_deep(2)
- يتفحص: الرصيد قبل/بعد: حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد = مجموع الحركات.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_customer_collection_account`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_customer_collection_account(p_customer_id uuid, p_amount numeric, p_collection_date date, p_account_id uuid, p_reference text, p_notes text)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20261231_fix_collection_for_accountant.sql`
- جداول بتلمسها مباشرة: `collections`، `money_movements`
- الشاشة: `customer_accounts_v1.js:242`
- تغطية الفحص: e2e(4), roles_matrix(2), ops_deep(2)
- يتفحص: الرصيد قبل/بعد: حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد = مجموع الحركات.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_cutting`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_cutting(p_model_id uuid, p_cutting_date date, p_actual_pieces integer, p_inputs jsonb, p_document_number text, p_notes text)` — SECURITY DEFINER
- ملف التعريف: `supabase/migrations/20261231_fix_cutting_for_worker.sql`
- جداول بتلمسها مباشرة: `cutting_input_allocations`، `cutting_inputs`، `cutting_operations`، `inventory_layers`، `inventory_movements`، `wip_lots`
- الشاشة: `cutting_v1.js:209`
- تغطية الفحص: e2e(2), roles_matrix(1), ops_deep(1)
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_expense_reversal`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_expense_reversal(p_expense_id uuid, p_document_number text, p_reason text, p_reversal_date date)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20261219230000_document_reversals.sql`
- جداول بتلمسها مباشرة: `expenses`، `money_movements`
- الشاشة: `reversal_v1.js:7`
- تغطية الفحص: roles_matrix(1), ops_deep(2)
- يتفحص: الرصيد قبل/بعد: حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد = مجموع الحركات.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_purchase_discount_return`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_purchase_discount_return(p_document_number text, p_supplier_id uuid, p_return_date date, p_lines jsonb, p_reason text)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20261219140000_discount_and_return_documents.sql`
- جداول بتلمسها مباشرة: `inventory_layers`، `inventory_movements`، `supplier_return_lines`، `supplier_returns`
- الشاشة: `discount_return_v1.js:235`
- تغطية الفحص: ops_deep(3)
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_ready_transfer`
- الحالة: **مقفولة بقرار محمد — ٢١ ديسمبر ٢٠٢٦** (رفضها بنفسه وقال إنها مالهاش لازمة عنده). متحمّلهاش.
- التوقيع: `post_ready_transfer(p_from_model_id uuid, p_to_model_id uuid, p_pieces integer, p_document_number text, p_reason text, p_transfer_date date)` — SECURITY DEFINER
- ملف التعريف: `supabase/migrations/20261224_roles_v1_guards.sql`
- جداول بتلمسها مباشرة: `ready_lots`، `ready_transfers`
- الشاشة: `ready_transfer_v1.js:86`
- تغطية الفحص: roles_matrix(1)
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_return`
- الحالة: مقفول بقرار المالك
- التوقيع: `post_return(p_return_number text, p_sale_id uuid, p_return_date date, p_lines jsonb, p_notes text)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20260918025600_reporting_data_contract_foundation.sql`
- جداول بتلمسها مباشرة: `ready_lots`، `return_damage_lots`، `return_line_sale_ready_allocations`، `return_lines`، `returns`
- الشاشة: `returns_v1.js:151`
- تغطية الفحص: ops_deep(1)
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_return_redelivery`
- الحالة: مقفول بقرار المالك
- التوقيع: `post_return_redelivery(p_invoice_number text, p_sale_date date, p_return_line_id uuid, p_quantity integer, p_unit_price numeric, p_notes text)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20260918025600_reporting_data_contract_foundation.sql`
- جداول بتلمسها مباشرة: `invoice_lines`، `invoices`، `ready_lots`، `sale_lines`، `sale_ready_allocations`، `sales`
- الشاشة: `returns_v1.js:203`
- تغطية الفحص: ops_deep(1)
- يتفحص: الرصيد قبل/بعد: حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد = مجموع الحركات.
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_return_repair_to_ready`
- الحالة: مقفول بقرار المالك
- التوقيع: `post_return_repair_to_ready(p_return_line_id uuid, p_pieces integer)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20260918122234_returns_damage_dispositions_and_discounted_sale_v1.sql`
- جداول بتلمسها مباشرة: `ready_lots`، `return_damage_lots`
- الشاشة: `returns_v1.js:176`
- تغطية الفحص: ops_deep(1)
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_sale_discount`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_sale_discount(p_sale_id uuid, p_document_number text, p_amount numeric, p_reason text, p_discount_date date)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20261220020000_sale_discount_document.sql`
- جداول بتلمسها مباشرة: `sale_discounts`
- الشاشة: `discount_return_v1.js:314`
- تغطية الفحص: e2e(1), roles_matrix(2)
- يتفحص: الرصيد قبل/بعد: حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد = مجموع الحركات.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_sale_discount_return`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_sale_discount_return(p_document_number text, p_sale_id uuid, p_return_date date, p_lines jsonb, p_reason text)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20261224_account_collections_v1.sql`
- جداول بتلمسها مباشرة: `ready_lots`، `return_damage_lots`، `return_line_sale_ready_allocations`، `return_lines`، `returns`
- الشاشة: `discount_return_v1.js:137`
- تغطية الفحص: e2e(1), roles_matrix(1)
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_sale_discount_reversal`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_sale_discount_reversal(p_discount_id uuid, p_document_number text, p_reason text, p_reversal_date date)` — SECURITY DEFINER
- ملف التعريف: `supabase/migrations/20261224_roles_v1_guards.sql`
- جداول بتلمسها مباشرة: `sale_discount_reversals`
- الشاشة: `printing_v1.js:294`
- تغطية الفحص: e2e(1)
- يتفحص: الرصيد قبل/بعد: حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد = مجموع الحركات.
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_sale_return_reversal`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_sale_return_reversal(p_return_id uuid, p_document_number text, p_reason text, p_reversal_date date)` — SECURITY DEFINER
- ملف التعريف: `supabase/migrations/20261224_roles_v1_guards.sql`
- جداول بتلمسها مباشرة: `ready_lots`، `return_damage_lots`، `sale_return_reversals`
- الشاشة: `printing_v1.js:283`
- تغطية الفحص: e2e(1)
- يتفحص: الرصيد قبل/بعد: حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد = مجموع الحركات.
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_stocktake`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_stocktake(p_material_id uuid, p_actual_quantity numeric, p_effective_date date, p_notes text)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20260918120000_reconcile_stocktake_migration_tracking.sql`
- جداول بتلمسها مباشرة: `inventory_layers`، `inventory_movements`
- الشاشة: `inventory_v1.js:56`
- تغطية الفحص: roles_matrix(2)
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_supplier_payment`
- الحالة: كود ميت (مفيش منادي)
- التوقيع: `post_supplier_payment(p_supplier_id uuid, p_payment_date date, p_account_id uuid, p_allocations jsonb, p_reference text, p_notes text)` — SECURITY INVOKER
- ملف التعريف: baseline
- جداول بتلمسها مباشرة: `money_movements`، `supplier_payment_allocations`، `supplier_payments`
- الشاشة: مفيش
- تغطية الفحص: **مفيش**
- يتفحص: الرصيد قبل/بعد: حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد = مجموع الحركات.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_supplier_payment_account`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_supplier_payment_account(p_supplier_id uuid, p_amount numeric, p_payment_date date, p_account_id uuid, p_reference text, p_notes text)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20261231_fix_supplier_payment_for_accountant.sql`
- جداول بتلمسها مباشرة: `money_movements`، `supplier_payments`
- الشاشة: `supplier_payments_v1.js:86`
- تغطية الفحص: roles_matrix(1), ops_deep(2)
- يتفحص: الرصيد قبل/بعد: حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد = مجموع الحركات.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_supplier_payment_reversal`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_supplier_payment_reversal(p_supplier_payment_id uuid, p_document_number text, p_reason text, p_reversal_date date)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20261219230000_document_reversals.sql`
- جداول بتلمسها مباشرة: `money_movements`، `supplier_payment_allocations`، `supplier_payments`
- الشاشة: `reversal_v1.js:19`
- تغطية الفحص: roles_matrix(1), ops_deep(2)
- يتفحص: الرصيد قبل/بعد: حركة واحدة بالمبلغ الصح، ورصيد العميل/المورد = مجموع الحركات.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_supplier_return`
- الحالة: **مقفولة بقرار محمد — ١٩ ديسمبر ٢٠٢٦** (شالها بنفسه، واعتمد بدلها «خصم ومرتجع» من شاشة المشتريات). متحمّلهاش.
- التوقيع: `post_supplier_return(p_return_number text, p_supplier_id uuid, p_return_date date, p_lines jsonb, p_notes text)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20260918114116_fix_supplier_return_rpc_v1.sql`
- جداول بتلمسها مباشرة: `inventory_layers`، `inventory_movements`، `supplier_return_lines`، `supplier_returns`
- الشاشة: `supplier_returns_v1.js:212`
- تغطية الفحص: ops_deep(3)
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

### `post_wip_to_ready`
- الحالة: مربوط بشاشة شغّالة
- التوقيع: `post_wip_to_ready(p_wip_lot_id uuid, p_pieces integer, p_document_number text)` — SECURITY INVOKER
- ملف التعريف: `supabase/migrations/20261219170100_opening_balance_wip_and_edit_delete.sql`
- جداول بتلمسها مباشرة: `ready_lots`، `wip_lots`
- الشاشة: `wip_v1.js:69`
- تغطية الفحص: e2e(1), roles_matrix(3), ops_deep(1)
- يتفحص: الكمية قبل/بعد على اللوط/المادة: فرق واحد بس.
- يتفحص: تنفيذها بالدور اللي الشاشة بتسمح له — لازم تنجح أو ترفض برسالة واضحة، مش «مش موجود».
- يتفحص: استدعاء على مستند مصنع تاني → مرفوض ومفيش تعديل.
- يتفحص: استدعاء مرتين → أثر واحد.

## إزاي تغطي دالة جديدة

0. **لو الشاشة مش متحمّلة، متحمّلهاش من غير قرار محمد** — فيه شاشتين متشالتين بقراره (فوق).
1. زوّد فحص في `tests/ops_deep.py` (أثر + دور + عزل) أو `tests/roles_matrix.py` (كل دور).
2. `bash tests/run.sh` — لازم 0 فشل. التنضيف بيشتغل لوحده بعد النجاح.
3. لو الفحص كشف مشكلة عزل، متصلحهاش بفتح صلاحية — استخدم نطاق المصنع أو قفل استشاري.
