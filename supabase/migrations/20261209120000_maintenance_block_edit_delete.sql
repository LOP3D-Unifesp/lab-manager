-- Manutenção agendada: a coordenação pode alterar o período e o motivo (excluir já existe em delete_maintenance_block).
create function public.update_maintenance_block(
  p_block_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_reason text,
  p_notes text default null
) returns public.maintenance_blocks
language plpgsql
security definer
set search_path = 'public', 'private'
as $$
declare
  v_block public.maintenance_blocks;
begin
  if not private.is_coordinator() then
    raise exception 'coordinator_required' using errcode = 'P0001';
  end if;

  if p_starts_at is null or p_ends_at is null or p_starts_at >= p_ends_at then
    raise exception 'invalid_interval' using errcode = 'P0001';
  end if;

  if length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;

  select * into v_block from public.maintenance_blocks where id = p_block_id for update;
  if not found then
    raise exception 'maintenance_block_not_found' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_block.equipment_id::text));

  if exists (
    select 1 from public.equipment_bookings
    where equipment_id = v_block.equipment_id
      and status in ('pending', 'approved', 'in_progress')
      and p_starts_at < ends_at
      and p_ends_at > starts_at
  ) then
    raise exception 'booking_conflict' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.maintenance_blocks
    where equipment_id = v_block.equipment_id
      and id <> p_block_id
      and p_starts_at < ends_at
      and p_ends_at > starts_at
  ) then
    raise exception 'maintenance_conflict' using errcode = 'P0001';
  end if;

  update public.maintenance_blocks
  set starts_at = p_starts_at,
      ends_at = p_ends_at,
      reason = btrim(p_reason),
      notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_block_id
  returning * into v_block;

  return v_block;
end;
$$;
alter function public.update_maintenance_block(uuid, timestamptz, timestamptz, text, text) owner to postgres;
revoke all on function public.update_maintenance_block(uuid, timestamptz, timestamptz, text, text) from public;
grant execute on function public.update_maintenance_block(uuid, timestamptz, timestamptz, text, text) to authenticated;
