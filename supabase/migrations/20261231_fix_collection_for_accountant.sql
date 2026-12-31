-- 20261231_fix_collection_for_accountant.sql
-- المحاسب مسموح له في الشاشة يسجل تحصيل، لكن الدالة كانت بتقفل صف العميل
-- بـ FOR UPDATE، والمحاسب مالوش صلاحية تعديل على جدول customers، فالRLS
-- كان بيمنع الصف من الظهور وتطلع رسالة «العميل مش موجود في المصنع الحالي».
-- الحل: شيلنا FOR UPDATE وحطينا قفل على مستوى العميل نفسه (advisory lock)
-- عشان يفضل في حماية من التسجيل المزدوج بدون ما نحتاج صلاحية تعديل.

create or replace function public.post_customer_collection_account(
  p_customer_id uuid,
  p_amount numeric,
  p_collection_date date,
  p_account_id uuid,
  p_reference text default null,
  p_notes text default null
) returns uuid
language plpgsql
set search_path to 'public', 'private'
as $fn$

declare
  v_factory_id uuid;
  v_collection_id uuid;
begin
  v_factory_id := private.current_factory_id();
  if v_factory_id is null then raise exception 'active factory is required'; end if;
  if p_customer_id is null then raise exception 'العميل مطلوب'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'مبلغ التحصيل لازم يكون أكبر من صفر'; end if;
  if p_collection_date is null then raise exception 'تاريخ التحصيل مطلوب'; end if;
  if p_account_id is null then raise exception 'حساب الخزينة / البنك مطلوب'; end if;

  -- مفيش FOR UPDATE هنا: المحاسب مالوش صلاحية تعديل على جدول العملاء،
  -- فالقفل كان بيمنع الصف من الظهور ويرمي «العميل مش موجود».
  -- القفل بقى على مستوى العميل نفسه (advisory) عشان منع التسجيل المزدوج.
  perform 1 from public.customers
  where id = p_customer_id and factory_id = v_factory_id;
  if not found then raise exception 'العميل مش موجود في المصنع الحالي'; end if;
  perform pg_advisory_xact_lock(hashtext('collection:' || p_customer_id::text));

  if not exists (
    select 1 from public.money_accounts
    where id = p_account_id and factory_id = v_factory_id and active = true
  ) then
    raise exception 'لازم حساب خزينة / بنك نشط';
  end if;

  -- التحصيل على حساب العميل ككل: مفيش توزيع على فواتير،
  -- والدفع الزيادة يبقى رصيد لصالح العميل.
  insert into public.collections(
    customer_id, collection_date, account_id, amount, reference, notes, factory_id
  ) values (
    p_customer_id, p_collection_date, p_account_id, round(p_amount, 2),
    nullif(trim(p_reference), ''), nullif(trim(p_notes), ''), v_factory_id
  ) returning id into v_collection_id;

  insert into public.money_movements(
    account_id, direction, amount, source_type, source_id, movement_date, reference, notes, factory_id
  ) values (
    p_account_id, 'in', round(p_amount, 2), 'collection', v_collection_id, p_collection_date,
    nullif(trim(p_reference), ''), nullif(trim(p_notes), ''), v_factory_id
  );

  return v_collection_id;
end;

$fn$;
