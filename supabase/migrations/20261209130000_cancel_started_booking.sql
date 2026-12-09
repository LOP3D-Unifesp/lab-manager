-- Cancelar uma reserva já em andamento: ela passa a valer só até o momento do cancelamento,
-- e o horário que sobrava fica livre para outra pessoa.
create or replace function private.cancel_booking_internal(p_booking_id uuid) returns public.equipment_bookings
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_booking public.equipment_bookings;
begin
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

  if v_booking.status not in ('pending', 'approved', 'in_progress') then
    raise exception 'booking_not_cancellable' using errcode = 'P0001';
  end if;

  update public.equipment_bookings
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = auth.uid(),
      ends_at = case when starts_at < now() and now() < ends_at then now() else ends_at end
  where id = p_booking_id
  returning * into v_booking;

  return v_booking;
end;
$$;
