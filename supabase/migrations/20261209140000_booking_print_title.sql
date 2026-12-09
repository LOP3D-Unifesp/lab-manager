-- Título da impressão: nome da peça (vindo do arquivo fatiado ou digitado), para reconhecer a reserva
-- nos cartões e listas além do nome do projeto. Só acrescenta.
alter table public.equipment_bookings
  add column print_title text;

alter table public.equipment_bookings
  add constraint equipment_bookings_print_title_check
  check (print_title is null or char_length(print_title) between 1 and 120);

grant select (print_title) on public.equipment_bookings to authenticated;

create function public.set_booking_print_title(p_booking_id uuid, p_title text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.equipment_bookings;
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
begin
  if not private.has_active_profile() then
    raise exception 'active_profile_required' using errcode = 'P0001';
  end if;

  select * into v_booking from public.equipment_bookings where id = p_booking_id for update;
  if not found then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;

  if not private.is_coordinator() and v_booking.profile_id is distinct from auth.uid() then
    raise exception 'booking_forbidden' using errcode = 'P0001';
  end if;

  if v_title is not null and char_length(v_title) > 120 then
    raise exception 'invalid_print_title' using errcode = 'P0001';
  end if;

  update public.equipment_bookings set print_title = v_title where id = v_booking.id;
end;
$$;
revoke all on function public.set_booking_print_title(uuid, text) from public, anon;
grant execute on function public.set_booking_print_title(uuid, text) to authenticated;
