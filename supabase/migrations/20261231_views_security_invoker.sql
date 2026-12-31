-- 20261231_views_security_invoker.sql
-- إصلاح تسريب بين المصانع: خمس views كانت متعرّفة من غير security_invoker،
-- يعني بتشتغل بصلاحيات مالك الـview (postgres) وبتتخطى RLS بتاع الجداول.
-- النتيجة: أي مستخدم في مصنع كان يقدر يقرأ صفوف مصنع تاني من الخمس views دول.
-- الحل: security_invoker = true عشان سياسات الصفوف بتاعة المستخدم هي اللي تتطبق.
--
-- الحالة قبل الإصلاح (مقيسة 31-12-2026): v_customer_account_balances و
-- v_invoice_balances رجّعوا صفوف مصنع تاني فعليًا. التلاتة التانية كانت
-- بنفس الإعداد الناقص (v_customer_account_statement، v_reversal_documents،
-- v_sale_discounts) — اتقفلوا بنفس التعديل.

alter view public.v_customer_account_balances  set (security_invoker = true);
alter view public.v_customer_account_statement set (security_invoker = true);
alter view public.v_invoice_balances          set (security_invoker = true);
alter view public.v_reversal_documents        set (security_invoker = true);
alter view public.v_sale_discounts            set (security_invoker = true);
