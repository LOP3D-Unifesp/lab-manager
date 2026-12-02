create or replace function private.check_booking_duration(
  p_total integer, p_prints boolean, p_print integer, p_setup integer, p_buffer integer, p_cooldown integer
) returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_total is null or p_total not between 15 and 43200 or p_total % 15 <> 0 then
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

  if p_total <> ceil((p_print + coalesce(p_setup, 0) + coalesce(p_buffer, 0) + coalesce(p_cooldown, 0)) / 30.0)::integer * 30 and p_total <> ceil((p_print + coalesce(p_setup, 0) + coalesce(p_buffer, 0) + coalesce(p_cooldown, 0)) / 15.0)::integer * 15 then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;
end;
$$;
