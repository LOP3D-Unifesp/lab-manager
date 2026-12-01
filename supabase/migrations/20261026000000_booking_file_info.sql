-- Dados do arquivo fatiado (.gcode.3mf) lidos no navegador: peso, material, modelo da impressora e afins, para
-- entender falhas depois. Só os campos são guardados; o arquivo, o nome dele e a miniatura não saem do navegador.
-- Só acrescenta: o site anterior continua funcionando.

alter table public.equipment_bookings
  add column file_info jsonb;

alter table public.equipment_bookings
  add constraint equipment_bookings_file_info_check
  check (file_info is null or (jsonb_typeof(file_info) = 'object' and pg_column_size(file_info) <= 2000));

grant select (file_info) on public.equipment_bookings to authenticated;

create function public.set_booking_file_info(p_booking_id uuid, p_file_info jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.equipment_bookings;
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

  if p_file_info is not null and (
    jsonb_typeof(p_file_info) <> 'object'
    or pg_column_size(p_file_info) > 2000
    or exists (
      select 1 from jsonb_object_keys(p_file_info) k
      where k not in ('plate', 'weight_g', 'filament', 'color', 'printer_model', 'nozzle_mm', 'layer_mm', 'bed_type', 'support')
    )
  ) then
    raise exception 'invalid_file_info' using errcode = 'P0001';
  end if;

  update public.equipment_bookings set file_info = p_file_info where id = v_booking.id;
end;
$$;
revoke all on function public.set_booking_file_info(uuid, jsonb) from public, anon;
grant execute on function public.set_booking_file_info(uuid, jsonb) to authenticated;
