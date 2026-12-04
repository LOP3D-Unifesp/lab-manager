alter table public.equipment_bookings drop constraint equipment_bookings_estimated_duration_minutes_check;
alter table public.equipment_bookings add constraint equipment_bookings_estimated_duration_minutes_check check (estimated_duration_minutes between 15 and 43200 and estimated_duration_minutes % 15 = 0);

create or replace function private.update_booking_internal(
  p_booking_id uuid,
  p_equipment_id uuid,
  p_project_id uuid,
  p_starts_at timestamptz,
  p_estimated_duration_minutes integer,
  p_material_id uuid default null,
  p_notes text default null,
  p_spool_id uuid default null,
  p_print_minutes integer default null,
  p_setup_minutes integer default null,
  p_buffer_minutes integer default null,
  p_cooldown_minutes integer default null,
  p_pickup_location text default null
) returns public.equipment_bookings
language plpgsql
security definer
set search_path = 'public', 'private'
as $$
declare
  v_booking public.equipment_bookings;
  v_equipment public.equipment;
  v_project public.projects;
  v_material_id uuid;
  v_spool_id uuid;
  v_ends_at timestamptz;
  v_prints boolean;
  v_old_lock integer;
  v_new_lock integer;
begin
  if not private.has_active_profile() then
    raise exception 'active_profile_required' using errcode = 'P0001';
  end if;

  select * into v_booking
  from public.equipment_bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;

  if not private.is_coordinator() and v_booking.profile_id <> auth.uid() then
    raise exception 'booking_forbidden' using errcode = 'P0001';
  end if;

  if v_booking.status not in ('pending', 'approved') then
    raise exception 'booking_not_editable' using errcode = 'P0001';
  end if;

  v_project := private.resolve_booking_project(p_project_id, v_booking.project_id);

  v_prints := private.equipment_uses_material(p_equipment_id);
  perform private.check_booking_duration(
    p_estimated_duration_minutes - v_booking.duration_adjustment_minutes, v_prints, p_print_minutes, p_setup_minutes, p_buffer_minutes, p_cooldown_minutes
  );

  -- A start in the past is only tolerated when it is left untouched, so an
  -- approved booking whose start already passed can still have its project,
  -- equipment or material edited.
  if p_starts_at is null
     or (p_starts_at < now() and p_starts_at <> v_booking.starts_at) then
    raise exception 'invalid_start_time' using errcode = 'P0001';
  end if;

  if p_estimated_duration_minutes not between 15 and 43200 or p_estimated_duration_minutes % 15 <> 0 then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;

  v_ends_at := p_starts_at + make_interval(mins => p_estimated_duration_minutes);
  v_old_lock := hashtext(v_booking.equipment_id::text);
  v_new_lock := hashtext(p_equipment_id::text);

  perform pg_advisory_xact_lock(least(v_old_lock, v_new_lock));
  if v_old_lock <> v_new_lock then
    perform pg_advisory_xact_lock(greatest(v_old_lock, v_new_lock));
  end if;

  select * into v_equipment
  from public.equipment
  where id = p_equipment_id;

  if not found or v_equipment.status <> 'active' then
    raise exception 'equipment_unavailable' using errcode = 'P0001';
  end if;

  if v_prints then
    if p_material_id is null then
      raise exception 'material_required' using errcode = 'P0001';
    end if;

    if not exists (
      select 1
      from public.equipment_materials em
      join public.materials m on m.id = em.material_id
      where em.equipment_id = p_equipment_id
        and em.material_id = p_material_id
        and m.is_active
    ) then
      raise exception 'incompatible_material' using errcode = 'P0001';
    end if;

    v_material_id := p_material_id;
    v_spool_id := private.resolve_booking_spool(p_spool_id, p_material_id, v_project.id, v_booking.spool_id);
  end if;

  if exists (
    select 1
    from public.equipment_bookings b
    where b.id <> p_booking_id
      and b.equipment_id = p_equipment_id
      and b.status in ('pending', 'approved', 'in_progress')
      and p_starts_at < b.ends_at
      and v_ends_at > b.starts_at
  ) then
    raise exception 'booking_conflict' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.maintenance_blocks mb
    where mb.equipment_id = p_equipment_id
      and p_starts_at < mb.ends_at
      and v_ends_at > mb.starts_at
  ) then
    raise exception 'maintenance_conflict' using errcode = 'P0001';
  end if;

  update public.equipment_bookings
  set equipment_id = p_equipment_id,
      material_id = v_material_id,
      spool_id = v_spool_id,
      project_id = v_project.id,
      project_name = v_project.name,
      starts_at = p_starts_at,
      ends_at = v_ends_at,
      estimated_duration_minutes = p_estimated_duration_minutes,
      print_minutes = p_print_minutes,
      setup_minutes = case when p_print_minutes is null then null else coalesce(p_setup_minutes, 0) end,
      buffer_minutes = case when p_print_minutes is null then null else coalesce(p_buffer_minutes, 0) end,
      cooldown_minutes = case when p_print_minutes is null then null else coalesce(p_cooldown_minutes, 0) end,
      pickup_location = nullif(left(btrim(coalesce(p_pickup_location, '')), 200), ''),
      notes = nullif(btrim(coalesce(p_notes, '')), ''),
      -- Mudou o horário: o lembrete vale de novo.
      reminded_at = case when p_starts_at <> v_booking.starts_at then null else v_booking.reminded_at end,
      return_reminded_at = case when v_ends_at <> v_booking.ends_at then null else v_booking.return_reminded_at end
  where id = p_booking_id
  returning * into v_booking;

  return v_booking;
end;
$$;

create or replace function public.extend_booking(p_booking_id uuid, p_extra_minutes integer)
returns public.equipment_bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.equipment_bookings;
  v_ends_at timestamptz;
  v_duration integer;
begin
  if not private.has_active_profile() then
    raise exception 'active_profile_required' using errcode = 'P0001';
  end if;

  select * into v_booking
  from public.equipment_bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;

  if not private.is_coordinator() then
    if v_booking.profile_id is distinct from auth.uid() then
      raise exception 'booking_forbidden' using errcode = 'P0001';
    end if;
    -- Quem depende de aprovação para reservar também depende dela para ocupar mais tempo.
    if exists (select 1 from public.profiles where id = auth.uid() and requires_booking_approval) then
      raise exception 'coordinator_required' using errcode = 'P0001';
    end if;
  end if;

  if v_booking.status <> 'in_progress' then
    raise exception 'booking_not_extendable' using errcode = 'P0001';
  end if;

  if p_extra_minutes is null or p_extra_minutes < 15 or p_extra_minutes % 15 <> 0 or p_extra_minutes > 43200 - v_booking.estimated_duration_minutes then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;

  v_duration := v_booking.estimated_duration_minutes + p_extra_minutes;
  v_ends_at := v_booking.ends_at + make_interval(mins => p_extra_minutes);
  if v_ends_at <= now() then
    raise exception 'extension_too_short' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_booking.equipment_id::text));

  if exists (
    select 1
    from public.equipment_bookings b
    where b.id <> v_booking.id
      and b.equipment_id = v_booking.equipment_id
      and b.status in ('pending', 'approved', 'in_progress')
      and v_booking.ends_at < b.ends_at
      and v_ends_at > b.starts_at
  ) then
    raise exception 'booking_conflict' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.maintenance_blocks mb
    where mb.equipment_id = v_booking.equipment_id
      and v_booking.ends_at < mb.ends_at
      and v_ends_at > mb.starts_at
  ) then
    raise exception 'maintenance_conflict' using errcode = 'P0001';
  end if;

  update public.equipment_bookings
  set ends_at = v_ends_at,
      estimated_duration_minutes = v_duration,
      duration_adjustment_minutes = v_booking.duration_adjustment_minutes + p_extra_minutes,
      return_reminded_at = null
  where id = v_booking.id
  returning * into v_booking;

  return v_booking;
end;
$$;


create or replace function public.move_booking_on_timeline(
  p_booking_id uuid, p_equipment_id uuid, p_starts_at timestamptz,
  p_duration_minutes integer, p_expected_updated_at timestamptz
) returns public.equipment_bookings
language plpgsql security definer set search_path = ''
as $$
declare
  b public.equipment_bookings;
  result public.equipment_bookings;
begin
  select * into b from public.equipment_bookings where id = p_booking_id for update;
  if not found then raise exception 'booking_not_found' using errcode = 'P0001'; end if;
  if not private.has_active_profile() or (not private.is_coordinator() and b.profile_id <> auth.uid()) then
    raise exception 'booking_forbidden' using errcode = 'P0001';
  end if;
  if b.updated_at is distinct from p_expected_updated_at then raise exception 'booking_changed' using errcode = 'P0001'; end if;
  if b.status = 'in_progress' then
    if p_equipment_id <> b.equipment_id or p_starts_at <> b.starts_at then raise exception 'booking_not_editable' using errcode = 'P0001'; end if;
    return public.extend_booking(b.id, p_duration_minutes - b.estimated_duration_minutes);
  end if;
  if b.status not in ('pending', 'approved') then raise exception 'booking_not_editable' using errcode = 'P0001'; end if;
  if p_duration_minutes not between 15 and 43200 or p_duration_minutes % 15 <> 0 then raise exception 'invalid_duration' using errcode = 'P0001'; end if;
  if private.equipment_uses_material(p_equipment_id) is distinct from private.equipment_uses_material(b.equipment_id) then
    raise exception 'incompatible_material' using errcode = 'P0001';
  end if;
  update public.equipment_bookings set duration_adjustment_minutes = b.duration_adjustment_minutes + p_duration_minutes - b.estimated_duration_minutes where id = b.id;
  select * into result from private.update_booking_internal(
    b.id, p_equipment_id, b.project_id, p_starts_at, p_duration_minutes, b.material_id, b.notes, b.spool_id,
    b.print_minutes, b.setup_minutes, b.buffer_minutes, b.cooldown_minutes, b.pickup_location
  );
  return result;
end;
$$;
revoke all on function public.move_booking_on_timeline(uuid, uuid, timestamptz, integer, timestamptz) from public, anon;
grant execute on function public.move_booking_on_timeline(uuid, uuid, timestamptz, integer, timestamptz) to authenticated;
