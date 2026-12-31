-- 20261231_fix_supplier_payment_for_accountant.sql
-- نفس نمط الخطأ اللي كسر المحاسب في التحصيل: دالة دفعة المورد كانت بتقفل صف
-- المورد بـ FOR UPDATE، والمحاسب مالوش صلاحية تعديل على suppliers، فالصف مش
-- بيتقرأ وتطلع «supplier not found in current factory».
-- الحل: شيلنا FOR UPDATE وحطينا advisory lock على المورد نفسه.

create or replace function public.post_supplier_payment_account(
  p_supplier_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_account_id uuid,
  p_reference text default null,
  p_notes text default null
) returns uuid
language plpgsql
set search_path to 'public', 'private'
as $fn$

declare
  v_factory_id uuid;
  v_payment_id uuid;
  v_balance numeric(16,2);
begin
  v_factory_id := private.current_factory_id();
  if v_factory_id is null then
    raise exception 'active factory is required';
  end if;

  if p_supplier_id is null then raise exception 'supplier is required'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'payment amount must be greater than zero'; end if;
  if p_payment_date is null then raise exception 'payment date is required'; end if;
  if p_account_id is null then raise exception 'money account is required'; end if;

  -- مفيش FOR UPDATE: المحاسب مالوش صلاحية تعديل على جدول الموردين،
  -- فالقفل كان بيمنع الصف من الظهور ويطلع «supplier not found».
  -- القفل بقى على المورد نفسه (advisory) عشان منع الدفع المزدوج.
  perform 1
  from public.suppliers
  where id = p_supplier_id and factory_id = v_factory_id;
  if not found then raise exception 'المورد مش موجود في المصنع الحالي'; end if;
  perform pg_advisory_xact_lock(hashtext('supplier-payment:' || p_supplier_id::text));

  if not exists (
    select 1 from public.money_accounts
    where id = p_account_id and factory_id = v_factory_id and active = true
  ) then
    raise exception 'active cash/bank account is required';
  end if;

  select coalesce(payable_balance,0)
    into v_balance
  from public.v_supplier_account_balances
  where supplier_id = p_supplier_id;

  v_balance := coalesce(v_balance,0);
  if p_amount > v_balance then
    raise exception 'payment exceeds supplier account balance; balance is %', v_balance;
  end if;

  insert into public.supplier_payments(
    supplier_id, payment_date, account_id, amount, reference, notes, factory_id
  )
  values(
    p_supplier_id, p_payment_date, p_account_id, round(p_amount,2),
    nullif(trim(p_reference), ''), nullif(trim(p_notes), ''), v_factory_id
  )
  returning id into v_payment_id;

  insert into public.money_movements(
    account_id, direction, amount, source_type, source_id,
    movement_date, reference, notes, factory_id
  )
  values(
    p_account_id, 'out', round(p_amount,2), 'supplier_payment',
    v_payment_id, p_payment_date, nullif(trim(p_reference), ''), nullif(trim(p_notes), ''), v_factory_id
  );

  return v_payment_id;
end;

$fn$;
