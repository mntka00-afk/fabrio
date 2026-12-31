-- 20261231_fix_cutting_for_worker.sql
-- العامل مسموح له في الشاشة يسجل قص، لكن الدالة كانت SECURITY INVOKER وبتقفل صفوف
-- inventory_layers بـ FOR UPDATE — والعامل مالوش صلاحية تعديل على المخزون، فالصفوف
-- مش بتتقرأ أصلاً وتطلع رسالة مضللة «الخامة غير كافية».
-- الحل: الدالة تشتغل SECURITY DEFINER (بصلاحية المالك) مع فحص صريح للدور والنطاق،
-- وكل قراءة/كتابة جوه الدالة مقيّدة بـ factory_id بتاع المستخدم.
-- ورسالة النقص بقت بتقول اسم الخامة والمطلوب والمتاح والناقص.

create or replace function public.post_cutting(
  p_model_id uuid,
  p_cutting_date date,
  p_actual_pieces integer,
  p_inputs jsonb,
  p_document_number text default (gen_random_uuid())::text,
  p_notes text default null
) returns uuid
language plpgsql
security definer
set search_path to 'public', 'private'
as $fn$

declare
  v_cutting_id uuid;
  v_input_id uuid;
  v_movement_id uuid;
  v_material_id uuid;
  v_needed numeric(14,3);
  v_take numeric(14,3);
  v_item jsonb;
  v_layer record;
  v_accessory record;
  v_variable_snapshot numeric(14,4) := 0;
  v_document_number text;
  v_existing_id uuid;
  v_factory uuid;
  v_mat_name text;
  v_available numeric(14,3);
begin
  v_factory := private.current_factory_id();
  if v_factory is null then raise exception 'active factory is required'; end if;
  perform private.assert_factory_role(array['owner'::app_role,'manager'::app_role,'worker'::app_role]);
  v_document_number := nullif(trim(p_document_number), '');
  if v_document_number is null then
    raise exception 'cutting document number is required';
  end if;

  select id into v_existing_id
  from public.cutting_operations
  where document_number = v_document_number;
  if v_existing_id is not null then
    raise exception 'cutting document number already exists: %', v_document_number using errcode = '23505';
  end if;

  if p_model_id is null then raise exception 'model is required'; end if;
  if p_cutting_date is null then raise exception 'cutting date is required'; end if;
  if p_actual_pieces is null or p_actual_pieces <= 0 then raise exception 'actual pieces must be greater than zero'; end if;
  if p_inputs is null or jsonb_array_length(p_inputs) = 0 then raise exception 'cutting must contain at least one fabric input'; end if;
  if not exists(select 1 from public.models where id = p_model_id and factory_id = v_factory) then raise exception 'الموديل مش موجود في المصنع الحالي'; end if;

  select coalesce(sum(amount_per_piece), 0)
  into v_variable_snapshot
  from public.model_variable_costs
  where model_id = p_model_id;

  insert into public.cutting_operations(
    document_number, model_id, cutting_date, actual_pieces, status, notes, variable_cost_per_piece_snapshot
  )
  values (
    v_document_number, p_model_id, p_cutting_date, p_actual_pieces, 'posted', p_notes, v_variable_snapshot
  )
  returning id into v_cutting_id;

  for v_item in
    select jsonb_build_object('material_id', material_id, 'quantity', sum(quantity))
    from (
      select
        (value->>'material_id')::uuid as material_id,
        (value->>'quantity')::numeric(14,3) as quantity
      from jsonb_array_elements(p_inputs)
    ) s
    group by material_id
  loop
    v_material_id := (v_item->>'material_id')::uuid;
    v_needed := (v_item->>'quantity')::numeric;

    if v_material_id is null or v_needed is null or v_needed <= 0 then
      raise exception 'each cutting input needs a positive material_id and quantity';
    end if;

    select name into v_mat_name
    from public.materials
    where id = v_material_id
      and kind = 'fabric'
      and factory_id = v_factory;
    if not found then
      raise exception 'الخامة المختارة مش موجودة في المصنع الحالي أو مش قماش';
    end if;

    insert into public.cutting_inputs(cutting_operation_id, material_id, actual_quantity)
    values (v_cutting_id, v_material_id, v_needed)
    returning id into v_input_id;

    for v_layer in
      select id, remaining_quantity, unit_cost
      from public.inventory_layers
      where material_id = v_material_id
        and factory_id = v_factory
        and remaining_quantity > 0
      order by received_at, id
      for update
    loop
      exit when v_needed <= 0;
      v_take := least(v_needed, v_layer.remaining_quantity);

      update public.inventory_layers
      set remaining_quantity = remaining_quantity - v_take
      where id = v_layer.id;

      insert into public.cutting_input_allocations(
        cutting_input_id, inventory_layer_id, quantity, unit_cost
      )
      values (v_input_id, v_layer.id, v_take, v_layer.unit_cost);

      insert into public.inventory_movements(
        movement_kind, material_id, quantity, unit_cost,
        cutting_operation_id, cutting_input_id, reference
      )
      values (
        'cutting_out', v_material_id, v_take, v_layer.unit_cost,
        v_cutting_id, v_input_id, 'CUTTING'
      )
      returning id into v_movement_id;

      v_needed := v_needed - v_take;
    end loop;

    if v_needed > 0 then
      select coalesce(sum(remaining_quantity), 0) into v_available
      from public.inventory_layers
      where material_id = v_material_id and factory_id = v_factory;
      raise exception 'الخامة «%» مش كافية: المطلوب % متر، المتاح في المخزن % متر (ناقص % متر). سجّل شراء الأول أو قلّل الكمية.',
        coalesce(v_mat_name, 'غير معروفة'), round(v_needed + v_available, 3), v_available, round(v_needed, 3);
    end if;
  end loop;

  for v_accessory in
    select
      mm.material_id,
      mm.quantity_per_piece
    from public.model_materials mm
    join public.materials m on m.id = mm.material_id
    where mm.model_id = p_model_id
      and m.kind = 'accessory'
      and coalesce(mm.quantity_per_piece, 0) > 0
  loop
    v_needed := round(v_accessory.quantity_per_piece * p_actual_pieces, 3);

    for v_layer in
      select id, remaining_quantity, unit_cost
      from public.inventory_layers
      where material_id = v_accessory.material_id
        and factory_id = v_factory
        and remaining_quantity > 0
      order by received_at, id
      for update
    loop
      exit when v_needed <= 0;
      v_take := least(v_needed, v_layer.remaining_quantity);

      update public.inventory_layers
      set remaining_quantity = remaining_quantity - v_take
      where id = v_layer.id;

      insert into public.inventory_movements(
        movement_kind, material_id, quantity, unit_cost,
        cutting_operation_id, reference, reason
      )
      values (
        'cutting_out',
        v_accessory.material_id,
        v_take,
        v_layer.unit_cost,
        v_cutting_id,
        'ACCESSORY',
        'model recipe consumption'
      );

      v_needed := v_needed - v_take;
    end loop;

    if v_needed > 0 then
      select coalesce(sum(remaining_quantity), 0) into v_available
      from public.inventory_layers
      where material_id = v_accessory.material_id and factory_id = v_factory;
      raise exception 'الخامة المساعدة مش كافية: المطلوب %، المتاح % (ناقص %).',
        round(v_needed + v_available, 3), v_available, round(v_needed, 3);
    end if;
  end loop;

  insert into public.wip_lots(cutting_operation_id, model_id, original_pieces, remaining_pieces)
  values (v_cutting_id, p_model_id, p_actual_pieces, p_actual_pieces);

  return v_cutting_id;
exception
  when unique_violation then
    raise exception 'cutting document number already exists: %', v_document_number using errcode = '23505';
end;

$fn$;
