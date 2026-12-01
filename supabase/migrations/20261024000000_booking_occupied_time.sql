-- Tempo de máquina ocupada, local da peça, reservas de vários dias e lembretes.
--
-- Só acrescenta: o site antigo continua reservando com a duração total (create_booking e update_booking aceitam as
-- mesmas chamadas de antes) e as reservas já feitas ficam sem o detalhamento.

-- Resfriamento do material: vem sugerido na reserva, que pode mudá-lo.
alter table public.materials
  add column cooldown_minutes integer not null default 0 check (cooldown_minutes between 0 and 1440);
grant select (cooldown_minutes), insert (cooldown_minutes), update (cooldown_minutes) on public.materials to authenticated;
comment on column public.materials.cooldown_minutes is 'Minutes the machine stays occupied after the print so the part can cool and be removed.';

-- Detalhamento do tempo ocupado. estimated_duration_minutes continua sendo o total (e ends_at = início + total).
alter table public.equipment_bookings
  add column print_minutes integer check (print_minutes is null or print_minutes between 1 and 1440),
  add column setup_minutes integer check (setup_minutes is null or setup_minutes between 0 and 1440),
  add column buffer_minutes integer check (buffer_minutes is null or buffer_minutes between 0 and 1440),
  add column cooldown_minutes integer check (cooldown_minutes is null or cooldown_minutes between 0 and 1440),
  add column pickup_location text check (pickup_location is null or length(pickup_location) <= 200),
  add column reminded_at timestamptz,
  add column return_reminded_at timestamptz;
grant select (print_minutes, setup_minutes, buffer_minutes, cooldown_minutes, pickup_location) on public.equipment_bookings to authenticated;
comment on column public.equipment_bookings.print_minutes is 'Print time given by the slicer; null on bookings made without the breakdown.';
comment on column public.equipment_bookings.pickup_location is 'Where the finished part is left for the next person.';

-- Quem não imprime pode reservar até 30 dias (viagens e eventos); a impressora segue limitada por reserva.
alter table public.equipment_bookings drop constraint equipment_bookings_estimated_duration_minutes_check;
alter table public.equipment_bookings add constraint equipment_bookings_estimated_duration_minutes_check
  check (estimated_duration_minutes >= 30 and estimated_duration_minutes <= 43200 and estimated_duration_minutes % 30 = 0);

-- Confere a duração e, quando vem o detalhamento, se a soma bate com o total (arredondado para meia hora).
-- Sem detalhamento vale o limite de antes: 24h na impressora, 30 dias nos demais equipamentos.
create function private.check_booking_duration(
  p_total integer, p_prints boolean, p_print integer, p_setup integer, p_buffer integer, p_cooldown integer
) returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_limit integer := case when p_prints then 1440 else 43200 end;
begin
  if p_total is null or p_total < 30 or p_total % 30 <> 0 then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;

  if p_print is null then
    if p_setup is not null or p_buffer is not null or p_cooldown is not null or p_total > v_limit then
      raise exception 'invalid_duration' using errcode = 'P0001';
    end if;
    return;
  end if;

  if not p_prints
     or p_print < 1 or p_print > 1440
     or coalesce(p_setup, 0) not between 0 and 1440
     or coalesce(p_buffer, 0) not between 0 and 1440
     or coalesce(p_cooldown, 0) not between 0 and 1440
     or p_total > 2880
     or p_total <> ceil((p_print + coalesce(p_setup, 0) + coalesce(p_buffer, 0) + coalesce(p_cooldown, 0)) / 30.0)::integer * 30 then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;
end;
$$;
alter function private.check_booking_duration(integer, boolean, integer, integer, integer, integer) owner to postgres;
revoke all on function private.check_booking_duration(integer, boolean, integer, integer, integer, integer) from public, anon;

drop function public.create_booking(uuid, uuid, timestamptz, integer, uuid, text, uuid);
drop function private.create_booking_internal(uuid, uuid, timestamptz, integer, uuid, text, uuid);
drop function public.update_booking(uuid, uuid, uuid, timestamptz, integer, uuid, text, uuid);
drop function private.update_booking_internal(uuid, uuid, uuid, timestamptz, integer, uuid, text, uuid);

create function private.create_booking_internal(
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
       when v_profile.role = 'researcher' and v_profile.requires_booking_approval then 'pending'
       else 'approved'
     end)::public.booking_status,
    nullif(btrim(coalesce(p_notes, '')), '')
  )
  returning * into v_booking;

  return v_booking;
end;
$$;
alter function private.create_booking_internal(uuid, uuid, timestamptz, integer, uuid, text, uuid, integer, integer, integer, integer, text) owner to postgres;
revoke all on function private.create_booking_internal(uuid, uuid, timestamptz, integer, uuid, text, uuid, integer, integer, integer, integer, text) from public, anon;

create function public.create_booking(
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
language sql
security definer
set search_path = 'public', 'private'
as $$
  select private.create_booking_internal(
    p_equipment_id, p_project_id, p_starts_at, p_estimated_duration_minutes, p_material_id, p_notes, p_spool_id,
    p_print_minutes, p_setup_minutes, p_buffer_minutes, p_cooldown_minutes, p_pickup_location
  );
$$;
alter function public.create_booking(uuid, uuid, timestamptz, integer, uuid, text, uuid, integer, integer, integer, integer, text) owner to postgres;
revoke all on function public.create_booking(uuid, uuid, timestamptz, integer, uuid, text, uuid, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.create_booking(uuid, uuid, timestamptz, integer, uuid, text, uuid, integer, integer, integer, integer, text) to authenticated;

create function private.update_booking_internal(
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
alter function private.update_booking_internal(uuid, uuid, uuid, timestamptz, integer, uuid, text, uuid, integer, integer, integer, integer, text) owner to postgres;
revoke all on function private.update_booking_internal(uuid, uuid, uuid, timestamptz, integer, uuid, text, uuid, integer, integer, integer, integer, text) from public, anon;

create function public.update_booking(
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
language sql
security definer
set search_path = 'public', 'private'
as $$
  select private.update_booking_internal(
    p_booking_id, p_equipment_id, p_project_id, p_starts_at, p_estimated_duration_minutes, p_material_id, p_notes, p_spool_id,
    p_print_minutes, p_setup_minutes, p_buffer_minutes, p_cooldown_minutes, p_pickup_location
  );
$$;
alter function public.update_booking(uuid, uuid, uuid, timestamptz, integer, uuid, text, uuid, integer, integer, integer, integer, text) owner to postgres;
revoke all on function public.update_booking(uuid, uuid, uuid, timestamptz, integer, uuid, text, uuid, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.update_booking(uuid, uuid, uuid, timestamptz, integer, uuid, text, uuid, integer, integer, integer, integer, text) to authenticated;

-- Mais tempo passa a respeitar o limite do equipamento (48h na impressora com detalhamento, 30 dias nos demais) e,
-- quando a reserva tem o tempo de impressão, o acréscimo conta como impressão.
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
  v_limit integer;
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

  v_limit := case
    when not private.equipment_uses_material(v_booking.equipment_id) then 43200
    when v_booking.print_minutes is not null then 2880
    else 1440
  end;
  v_duration := v_booking.estimated_duration_minutes + p_extra_minutes;
  if p_extra_minutes is null or p_extra_minutes < 30 or p_extra_minutes % 30 <> 0 or v_duration > v_limit then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;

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
      print_minutes = case when v_booking.print_minutes is not null then least(1440, v_booking.print_minutes + p_extra_minutes) end,
      return_reminded_at = null
  where id = v_booking.id
  returning * into v_booking;

  return v_booking;
end;
$$;

-- Lembretes: levar o arquivo fatiado (1h antes, impressoras) e devolver (reservas de mais de 24h, 3h antes do fim).
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'booking_pending', 'booking_approved', 'booking_rejected', 'booking_cancelled', 'booking_failed',
  'booking_reminder', 'booking_return',
  'request_new', 'request_resolved', 'request_status', 'feedback_new', 'purchase_new', 'purchase_status',
  'project_join_request', 'project_join_decision', 'task_assigned', 'task_timer_reminder', 'task_status', 'task_comment', 'task_mention'
]));

create function private.send_booking_reminders() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
begin
  -- Reservas feitas com menos de 1h de antecedência não recebem o aviso: a tela já avisou ao reservar.
  for v_row in
    select b.id, b.profile_id, b.project_name, b.starts_at, b.ends_at, e.name as equipment
    from public.equipment_bookings b
    join public.equipment e on e.id = b.equipment_id
    where b.status = 'approved'
      and b.reminded_at is null
      and b.starts_at > now()
      and b.starts_at <= now() + interval '1 hour'
      and b.created_at <= b.starts_at - interval '1 hour'
      and private.equipment_uses_material(b.equipment_id)
    for update of b skip locked
  loop
    update public.equipment_bookings set reminded_at = now() where id = v_row.id;
    perform private.notify(
      v_row.profile_id, 'booking_reminder',
      jsonb_build_object('project', v_row.project_name, 'equipment', v_row.equipment, 'starts_at', v_row.starts_at, 'ends_at', v_row.ends_at),
      '/reservas/minhas', v_row.id
    );
  end loop;

  for v_row in
    select b.id, b.profile_id, b.project_name, b.starts_at, b.ends_at, e.name as equipment
    from public.equipment_bookings b
    join public.equipment e on e.id = b.equipment_id
    where b.status in ('approved', 'in_progress')
      and b.return_reminded_at is null
      and b.estimated_duration_minutes > 1440
      and b.ends_at > now()
      and b.ends_at <= now() + interval '3 hours'
    for update of b skip locked
  loop
    update public.equipment_bookings set return_reminded_at = now() where id = v_row.id;
    perform private.notify(
      v_row.profile_id, 'booking_return',
      jsonb_build_object('project', v_row.project_name, 'equipment', v_row.equipment, 'starts_at', v_row.starts_at, 'ends_at', v_row.ends_at),
      '/reservas/minhas', v_row.id
    );
  end loop;
end;
$$;
alter function private.send_booking_reminders() owner to postgres;
revoke all on function private.send_booking_reminders() from public, anon, authenticated;

select cron.schedule('booking-reminders', '*/5 * * * *', 'select private.send_booking_reminders()');
