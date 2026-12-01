-- Use the existing 30-day reservation ceiling for printers too.
alter table public.equipment_bookings
  drop constraint equipment_bookings_print_minutes_check,
  add constraint equipment_bookings_print_minutes_check
    check (print_minutes is null or print_minutes between 1 and 43200);

create or replace function private.check_booking_duration(
  p_total integer, p_prints boolean, p_print integer, p_setup integer, p_buffer integer, p_cooldown integer
) returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_total is null or p_total not between 30 and 43200 or p_total % 30 <> 0 then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;

  if p_print is null then
    if p_setup is not null or p_buffer is not null or p_cooldown is not null then
      raise exception 'invalid_duration' using errcode = 'P0001';
    end if;
    return;
  end if;

  if not p_prints
     or p_print not between 1 and 43200
     or coalesce(p_setup, 0) not between 0 and 1440
     or coalesce(p_buffer, 0) not between 0 and 1440
     or coalesce(p_cooldown, 0) not between 0 and 1440 then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;

  if p_total <> ceil((p_print + coalesce(p_setup, 0) + coalesce(p_buffer, 0) + coalesce(p_cooldown, 0)) / 30.0)::integer * 30 then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;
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
$$;
