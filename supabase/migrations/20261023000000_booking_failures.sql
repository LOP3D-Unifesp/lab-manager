-- Tratamento de falhas de impressão: quem reservou conduz a própria reserva, a falha guarda o motivo, a nova
-- tentativa fica ligada à que falhou e a impressão que demora pode ganhar mais tempo.
-- Só acrescenta: o site anterior continua funcionando.

alter table public.equipment_bookings
  add column failure_reason text,
  add column failure_notes text,
  add column retry_of uuid references public.equipment_bookings (id) on delete set null;

alter table public.equipment_bookings
  add constraint equipment_bookings_failure_reason_check check (failure_reason in ('print', 'machine', 'unknown')),
  add constraint equipment_bookings_failure_notes_check check (length(failure_notes) <= 1000),
  add constraint equipment_bookings_retry_of_check check (retry_of <> id);

create index equipment_bookings_retry_of_idx on public.equipment_bookings (retry_of) where retry_of is not null;

grant select (failure_reason, failure_notes, retry_of) on public.equipment_bookings to authenticated;

-- Quem reservou inicia e encerra a própria reserva; aprovar e negar continuam só da coordenação.
create or replace function public.set_booking_status(p_booking_id uuid, p_status public.booking_status)
returns public.equipment_bookings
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
    if p_status <> v_booking.status and p_status not in ('in_progress', 'completed', 'failed', 'cancelled') then
      raise exception 'coordinator_required' using errcode = 'P0001';
    end if;
  end if;

  if p_status = v_booking.status then
    return v_booking;
  end if;

  if p_status = 'cancelled' then
    return private.cancel_booking_internal(p_booking_id);
  end if;

  if p_status = 'rejected' then
    return private.reject_booking_internal(p_booking_id, null);
  end if;

  if not (
    (v_booking.status = 'pending' and p_status = 'approved')
    or (v_booking.status = 'approved' and p_status = 'in_progress')
    or (v_booking.status = 'in_progress' and p_status in ('completed', 'failed'))
  ) then
    raise exception 'invalid_booking_status_transition' using errcode = 'P0001';
  end if;

  -- Operational states only make sense close to (or after) the booking window.
  -- A small grace window keeps people from finishing work that only starts days
  -- from now while allowing same-day operational flexibility.
  if p_status in ('in_progress', 'completed', 'failed')
     and now() < v_booking.starts_at - interval '1 hour' then
    raise exception 'booking_not_started' using errcode = 'P0001';
  end if;

  update public.equipment_bookings
  set status = p_status,
      approved_at = case
        when v_booking.status = 'pending' and p_status = 'approved' then now()
        else v_booking.approved_at
      end,
      approved_by = case
        when v_booking.status = 'pending' and p_status = 'approved' then auth.uid()
        else v_booking.approved_by
      end
  where id = p_booking_id
  returning * into v_booking;

  return v_booking;
end;
$$;

-- Marca a falha com o motivo (ou completa o motivo de uma que já falhou). As permissões e a transição são as de
-- set_booking_status; se ela recusar, o motivo gravado antes é desfeito junto. O motivo vai antes para o aviso
-- já sair com ele.
create function public.report_booking_failure(p_booking_id uuid, p_reason text, p_notes text default null)
returns public.equipment_bookings
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_reason is null or p_reason not in ('print', 'machine', 'unknown') then
    raise exception 'invalid_failure_reason' using errcode = 'P0001';
  end if;

  if length(btrim(coalesce(p_notes, ''))) > 1000 then
    raise exception 'failure_notes_too_long' using errcode = 'P0001';
  end if;

  update public.equipment_bookings
  set failure_reason = p_reason,
      failure_notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_booking_id;

  return public.set_booking_status(p_booking_id, 'failed');
end;
$$;

-- Liga a nova tentativa à reserva que falhou.
create function public.link_booking_retry(p_booking_id uuid, p_failed_booking_id uuid)
returns public.equipment_bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.equipment_bookings;
  v_failed public.equipment_bookings;
begin
  if not private.has_active_profile() then
    raise exception 'active_profile_required' using errcode = 'P0001';
  end if;

  select * into v_booking from public.equipment_bookings where id = p_booking_id for update;
  select * into v_failed from public.equipment_bookings where id = p_failed_booking_id;

  if v_booking.id is null or v_failed.id is null then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;

  if not private.is_coordinator()
     and (v_booking.profile_id is distinct from auth.uid() or v_failed.profile_id is distinct from auth.uid()) then
    raise exception 'booking_forbidden' using errcode = 'P0001';
  end if;

  if v_failed.status <> 'failed' or v_booking.id = v_failed.id then
    raise exception 'retry_not_allowed' using errcode = 'P0001';
  end if;

  update public.equipment_bookings
  set retry_of = v_failed.id
  where id = v_booking.id
  returning * into v_booking;

  return v_booking;
end;
$$;

-- Mais tempo para a impressão em andamento, sem passar por cima de outra reserva ou manutenção.
create function public.extend_booking(p_booking_id uuid, p_extra_minutes integer)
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

  v_duration := v_booking.estimated_duration_minutes + p_extra_minutes;
  if p_extra_minutes is null or p_extra_minutes < 30 or p_extra_minutes % 30 <> 0 or v_duration > 1440 then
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
      estimated_duration_minutes = v_duration
  where id = v_booking.id
  returning * into v_booking;

  return v_booking;
end;
$$;

alter function public.report_booking_failure(uuid, text, text) owner to postgres;
alter function public.link_booking_retry(uuid, uuid) owner to postgres;
alter function public.extend_booking(uuid, integer) owner to postgres;
revoke all on function public.report_booking_failure(uuid, text, text) from public, anon;
revoke all on function public.link_booking_retry(uuid, uuid) from public, anon;
revoke all on function public.extend_booking(uuid, integer) from public, anon;
grant execute on function public.report_booking_failure(uuid, text, text) to authenticated, service_role;
grant execute on function public.link_booking_retry(uuid, uuid) to authenticated, service_role;
grant execute on function public.extend_booking(uuid, integer) to authenticated, service_role;

-- Aviso de falha: a coordenação fica sabendo e, se não foi a própria pessoa que registrou, ela também.
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'booking_pending', 'booking_approved', 'booking_rejected', 'booking_cancelled', 'booking_failed',
  'request_new', 'request_resolved', 'request_status', 'feedback_new', 'purchase_new', 'purchase_status',
  'project_join_request', 'project_join_decision', 'task_assigned', 'task_timer_reminder', 'task_status',
  'task_comment', 'task_mention'
]));

create or replace function private.notify_booking_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_equipment text;
  v_params jsonb;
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

  if new.status = 'approved' and old.status = 'pending' then
    perform private.notify(new.profile_id, 'booking_approved', v_params, '/reservas/minhas', new.id);
  elsif new.status = 'rejected' then
    perform private.notify(
      new.profile_id, 'booking_rejected',
      v_params || jsonb_build_object('reason', new.rejected_reason), '/reservas/minhas', new.id
    );
  elsif new.status = 'cancelled' then
    if coalesce(new.cancelled_by, auth.uid()) is distinct from new.profile_id then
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

  return new;
end;
$$;
