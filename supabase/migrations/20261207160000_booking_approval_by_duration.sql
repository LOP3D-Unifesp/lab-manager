-- Aprovação de reservas por duração. Impressora segue o botão por pessoa ("exige aprovação"); nos demais
-- equipamentos só períodos acima de 24h pedem aprovação. Coordenação é sempre aprovada direto.
create function private.booking_needs_approval(p_profile_id uuid, p_prints boolean, p_minutes integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = p_profile_id
      and role = 'researcher'
      and case when p_prints then requires_booking_approval else p_minutes > 1440 end
  );
$$;
alter function private.booking_needs_approval(uuid, boolean, integer) owner to postgres;
revoke all on function private.booking_needs_approval(uuid, boolean, integer) from public, anon;

comment on column public.profiles.requires_booking_approval
  is 'Vale para impressoras: as impressões da pessoa aguardam aprovação da coordenação.';

CREATE OR REPLACE FUNCTION private.create_booking_internal(p_equipment_id uuid, p_project_id uuid, p_starts_at timestamp with time zone, p_estimated_duration_minutes integer, p_material_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text, p_spool_id uuid DEFAULT NULL::uuid, p_print_minutes integer DEFAULT NULL::integer, p_setup_minutes integer DEFAULT NULL::integer, p_buffer_minutes integer DEFAULT NULL::integer, p_cooldown_minutes integer DEFAULT NULL::integer, p_pickup_location text DEFAULT NULL::text)
 RETURNS equipment_bookings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_profile public.profiles;
  v_equipment public.equipment;
  v_project public.projects;
  v_material_id uuid;
  v_spool_id uuid;
  v_ends_at timestamptz;
  v_prints boolean;
  v_booking public.equipment_bookings;
begin
  select * into v_profile
  from public.profiles
  where id = auth.uid() and is_active;

  if not found then
    raise exception 'active_profile_required' using errcode = 'P0001';
  end if;

  v_project := private.resolve_booking_project(p_project_id);

  v_prints := private.equipment_uses_material(p_equipment_id);
  perform private.check_booking_duration(
    p_estimated_duration_minutes, v_prints, p_print_minutes, p_setup_minutes, p_buffer_minutes, p_cooldown_minutes
  );

  if p_starts_at is null or p_starts_at < now() then
    raise exception 'invalid_start_time' using errcode = 'P0001';
  end if;

  v_ends_at := p_starts_at + make_interval(mins => p_estimated_duration_minutes);

  perform pg_advisory_xact_lock(hashtext(p_equipment_id::text));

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
    v_spool_id := private.resolve_booking_spool(p_spool_id, p_material_id, v_project.id);
  end if;

  if exists (
    select 1
    from public.equipment_bookings b
    where b.equipment_id = p_equipment_id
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

  insert into public.equipment_bookings (
    equipment_id,
    profile_id,
    material_id,
    spool_id,
    project_id,
    project_name,
    starts_at,
    ends_at,
    estimated_duration_minutes,
    print_minutes,
    setup_minutes,
    buffer_minutes,
    cooldown_minutes,
    pickup_location,
    status,
    notes
  )
  values (
    p_equipment_id,
    v_profile.id,
    v_material_id,
    v_spool_id,
    v_project.id,
    v_project.name,
    p_starts_at,
    v_ends_at,
    p_estimated_duration_minutes,
    p_print_minutes,
    case when p_print_minutes is null then null else coalesce(p_setup_minutes, 0) end,
    case when p_print_minutes is null then null else coalesce(p_buffer_minutes, 0) end,
    case when p_print_minutes is null then null else coalesce(p_cooldown_minutes, 0) end,
    nullif(left(btrim(coalesce(p_pickup_location, '')), 200), ''),
    (case
       when private.booking_needs_approval(v_profile.id, v_prints, p_estimated_duration_minutes) then 'pending'
       else 'approved'
     end)::public.booking_status,
    nullif(btrim(coalesce(p_notes, '')), '')
  )
  returning * into v_booking;

  return v_booking;
end;
$function$;

CREATE OR REPLACE FUNCTION private.update_booking_internal(p_booking_id uuid, p_equipment_id uuid, p_project_id uuid, p_starts_at timestamp with time zone, p_estimated_duration_minutes integer, p_material_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text, p_spool_id uuid DEFAULT NULL::uuid, p_print_minutes integer DEFAULT NULL::integer, p_setup_minutes integer DEFAULT NULL::integer, p_buffer_minutes integer DEFAULT NULL::integer, p_cooldown_minutes integer DEFAULT NULL::integer, p_pickup_location text DEFAULT NULL::text)
 RETURNS equipment_bookings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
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
  v_back_to_pending boolean;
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
    p_estimated_duration_minutes, v_prints, p_print_minutes, p_setup_minutes, p_buffer_minutes, p_cooldown_minutes
  );

  -- A start in the past is only tolerated when it is left untouched, so an
  -- approved booking whose start already passed can still have its project,
  -- equipment or material edited.
  if p_starts_at is null
     or (p_starts_at < now() and p_starts_at <> v_booking.starts_at) then
    raise exception 'invalid_start_time' using errcode = 'P0001';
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

  -- Quem muda equipamento, início ou duração para algo que pede aprovação volta para a fila da coordenação.
  v_back_to_pending := v_booking.status = 'approved'
    and not private.is_coordinator()
    and (p_equipment_id, p_starts_at, p_estimated_duration_minutes)
        is distinct from (v_booking.equipment_id, v_booking.starts_at, v_booking.estimated_duration_minutes)
    and private.booking_needs_approval(v_booking.profile_id, v_prints, p_estimated_duration_minutes);

  update public.equipment_bookings
  set status = case when v_back_to_pending then 'pending'::public.booking_status else v_booking.status end,
      approved_at = case when v_back_to_pending then null else v_booking.approved_at end,
      approved_by = case when v_back_to_pending then null else v_booking.approved_by end,
      pending_warned_at = case when v_back_to_pending then null else v_booking.pending_warned_at end,
      equipment_id = p_equipment_id,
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
$function$;

CREATE OR REPLACE FUNCTION public.extend_booking(p_booking_id uuid, p_extra_minutes integer)
 RETURNS equipment_bookings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- Se a reserva já estendida pediria aprovação, só a coordenação estende.
    if private.booking_needs_approval(
      auth.uid(), private.equipment_uses_material(v_booking.equipment_id),
      v_booking.estimated_duration_minutes + p_extra_minutes
    ) then
      raise exception 'coordinator_required' using errcode = 'P0001';
    end if;
  end if;

  if v_booking.status <> 'in_progress' then
    raise exception 'booking_not_extendable' using errcode = 'P0001';
  end if;

  if p_extra_minutes is null or p_extra_minutes < 30 or p_extra_minutes % 30 <> 0 or p_extra_minutes > 43200 - v_booking.estimated_duration_minutes then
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
      print_minutes = case when v_booking.print_minutes is not null then v_booking.print_minutes + p_extra_minutes end,
      return_reminded_at = null
  where id = v_booking.id
  returning * into v_booking;

  return v_booking;
end;
$function$;

CREATE OR REPLACE FUNCTION private.notify_booking_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_equipment text;
  v_params jsonb;
  v_next public.equipment_bookings;
begin
  select name into v_equipment from public.equipment where id = new.equipment_id;
  v_params := jsonb_build_object('project', new.project_name, 'equipment', v_equipment);

  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      perform private.notify_staff(false, 'booking_pending', v_params, '/reservas?reserva=' || new.id, new.id);
    end if;
    return new;
  end if;

  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'pending' then
    perform private.notify_staff(false, 'booking_pending', v_params, '/reservas?reserva=' || new.id, new.id);
  elsif new.status = 'approved' and old.status = 'pending' then
    perform private.notify(new.profile_id, 'booking_approved', v_params, '/reservas/minhas', new.id);
  elsif new.status = 'rejected' then
    perform private.notify(
      new.profile_id, 'booking_rejected',
      v_params || jsonb_build_object('reason', new.rejected_reason), '/reservas/minhas', new.id
    );
  elsif new.status = 'cancelled' then
    if new.cancel_reason = 'not_approved' then
      perform private.notify(new.profile_id, 'booking_expired', v_params, '/reservas/minhas', new.id);
    elsif coalesce(new.cancelled_by, auth.uid()) is distinct from new.profile_id then
      perform private.notify(new.profile_id, 'booking_cancelled', v_params, '/reservas/minhas', new.id);
    else
      perform private.notify_staff(false, 'booking_cancelled', v_params, '/reservas/historico', new.id);
    end if;
  elsif new.status = 'failed' then
    v_params := v_params || jsonb_strip_nulls(jsonb_build_object('failure', new.failure_reason, 'reason', new.failure_notes));
    perform private.notify_staff(false, 'booking_failed', v_params, '/reservas?reserva=' || new.id, new.id);
    -- private.notify ignora quem fez a ação; a coordenação já foi avisada acima.
    if not exists (select 1 from public.profiles where id = new.profile_id and role = 'coordinator') then
      perform private.notify(new.profile_id, 'booking_failed', v_params, '/reservas/minhas', new.id);
    end if;
  end if;

  if old.status = 'in_progress' and new.status in ('completed', 'failed') and new.release_kind is null then
    v_next := private.next_in_line(new.equipment_id, old.ends_at, new.id);
    if v_next.id is not null and (now() < old.ends_at - interval '10 minutes' or v_next.busy_notified_at is not null) then
      perform private.notify(
        v_next.profile_id, 'booking_machine_free',
        jsonb_build_object('project', v_next.project_name, 'equipment', v_equipment),
        '/reservas?reserva=' || v_next.id, v_next.id
      );
    end if;
  end if;

  return new;
end;
$function$;
