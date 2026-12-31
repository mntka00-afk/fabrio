-- 20261231_unique_codes_per_factory.sql
-- أكواد العملاء والخامات والموديلات كانت UNIQUE على مستوى القاعدة كلها (code لوحده)،
-- فمصنع تاني مايقدرش يستخدم كود زي C-001 أو AB-101 حتى لو مش متعارض معاه.
-- القيد بقى (factory_id, code): كل مصنع له أكواده، ومفيش تعارض بين المصانع.

alter table public.customers drop constraint if exists customers_code_key;
alter table public.customers add constraint customers_factory_code_key unique (factory_id, code);

alter table public.materials drop constraint if exists materials_code_key;
alter table public.materials add constraint materials_factory_code_key unique (factory_id, code);

alter table public.models drop constraint if exists models_code_key;
alter table public.models add constraint models_factory_code_key unique (factory_id, code);
