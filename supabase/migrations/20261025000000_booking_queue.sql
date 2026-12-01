-- Fila sem clique: a reserva aprovada vira "em andamento" sozinha na hora, desde que a anterior tenha sido liberada.
-- Se a anterior não foi liberada, quem espera escolhe: "Está livre" (a anterior fecha com resultado não informado),
-- "Retirei a peça" (fica registrado quem retirou e o dono é avisado) ou "Ainda ocupada" (remarcar, esperar ou cancelar).
-- Reserva pendente (quem depende de aprovação) nunca começa sozinha: se chega a hora sem decisão, é cancelada.
-- Só acrescenta: o site anterior continua funcionando.

alter table public.equipment_bookings
  add column release_kind text,
  add column released_by uuid references public.profiles (id) on delete set null,
  add column released_at timestamptz,
  add column result_confirmed_at timestamptz,
  add column expected_free_at timestamptz,
  add column busy_notified_at timestamptz,
  add column pending_warned_at timestamptz,
  add column cancel_reason text;

alter table public.equipment_bookings
  add constraint equipment_bookings_release_kind_check check (release_kind in ('unreported', 'picked_up')),
  add constraint equipment_bookings_cancel_reason_check check (cancel_reason in ('not_approved'));

grant select (release_kind, released_by, released_at, result_confirmed_at, expected_free_at, cancel_reason)
  on public.equipment_bookings to authenticated;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'booking_pending', 'booking_approved', 'booking_rejected', 'booking_cancelled', 'booking_failed',
  'booking_reminder', 'booking_return',
  'booking_machine_busy', 'booking_machine_free', 'booking_finish_due', 'booking_released', 'booking_delay',
  'booking_expired', 'booking_pending_due',
  'request_new', 'request_resolved', 'request_status', 'feedback_new', 'purchase_new', 'purchase_status',
  'project_join_request', 'project_join_decision', 'task_assigned', 'task_timer_reminder', 'task_status', 'task_comment', 'task_mention'
]));

-- Próxima reserva aprovada do equipamento depois de um instante (até 12 horas à frente).
create function private.next_in_line(p_equipment_id uuid, p_after timestamptz, p_exclude_id uuid)
returns public.equipment_bookings
language sql
stable
security definer
set search_path = ''
as $$
  select b.*
  from public.equipment_bookings b
  where b.equipment_id = p_equipment_id
    and b.id <> p_exclude_id
    and b.status = 'approved'
    and b.starts_at >= p_after
    and b.starts_at <= p_after + interval '12 hours'
  order by b.starts_at
  limit 1;
$$;
alter function private.next_in_line(uuid, timestamptz, uuid) owner to postgres;
revoke all on function private.next_in_line(uuid, timestamptz, uuid) from public, anon, authenticated;

-- Avisos de reserva: cancelamento por falta de aprovação, e máquina livre antes do fim previsto (ou depois, se a
-- pessoa seguinte já estava esperando).
create or replace function private.notify_booking_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

  if new.status = 'approved' and old.status = 'pending' then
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
$$;

-- "Está livre" / "Retirei a peça": quem espera libera a máquina e começa a sua reserva. A anterior fecha como
-- concluída, com o resultado por informar; o dono é avisado e pode completar depois.
create function public.release_machine(p_booking_id uuid, p_kind text)
returns public.equipment_bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next public.equipment_bookings;
  v_prev public.equipment_bookings;
  v_equipment text;
  v_name text;
begin
  if not private.has_active_profile() then
    raise exception 'active_profile_required' using errcode = 'P0001';
  end if;

  if p_kind is null or p_kind not in ('free', 'picked_up') then
    raise exception 'invalid_release_kind' using errcode = 'P0001';
  end if;

  select * into v_next from public.equipment_bookings where id = p_booking_id;
  if not found then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_next.equipment_id::text));

  select * into v_next from public.equipment_bookings where id = p_booking_id for update;

  if not private.is_coordinator() and v_next.profile_id is distinct from auth.uid() then
    raise exception 'booking_forbidden' using errcode = 'P0001';
  end if;

  if v_next.status <> 'approved' or now() >= v_next.ends_at then
    raise exception 'invalid_booking_status_transition' using errcode = 'P0001';
  end if;

  if now() < v_next.starts_at - interval '1 hour' then
    raise exception 'booking_not_started' using errcode = 'P0001';
  end if;

  select * into v_prev
  from public.equipment_bookings
  where equipment_id = v_next.equipment_id and status = 'in_progress' and id <> v_next.id
  order by starts_at
  limit 1
  for update;

  if found then
    if p_kind = 'picked_up' and not private.equipment_uses_material(v_next.equipment_id) then
      raise exception 'pickup_not_allowed' using errcode = 'P0001';
    end if;

    update public.equipment_bookings
    set status = 'completed',
        release_kind = case p_kind when 'picked_up' then 'picked_up' else 'unreported' end,
        released_by = auth.uid(),
        released_at = now()
    where id = v_prev.id;

    select name into v_equipment from public.equipment where id = v_prev.equipment_id;
    select full_name into v_name from public.profiles where id = auth.uid();
    perform private.notify(
      v_prev.profile_id, 'booking_released',
      jsonb_strip_nulls(jsonb_build_object('project', v_prev.project_name, 'equipment', v_equipment, 'kind', p_kind, 'by', v_name)),
      '/reservas?reserva=' || v_prev.id, v_prev.id
    );
  end if;

  update public.equipment_bookings set status = 'in_progress' where id = v_next.id returning * into v_next;
  return v_next;
end;
$$;
revoke all on function public.release_machine(uuid, text) from public, anon;
grant execute on function public.release_machine(uuid, text) to authenticated;

-- Atraso: quem está usando informa quando a máquina fica livre. Só a próxima pessoa é avisada; ela decide.
create function public.report_booking_delay(p_booking_id uuid, p_expected_free_at timestamptz)
returns public.equipment_bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.equipment_bookings;
  v_next public.equipment_bookings;
  v_equipment text;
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

  if v_booking.status <> 'in_progress' then
    raise exception 'invalid_booking_status_transition' using errcode = 'P0001';
  end if;

  if p_expected_free_at is not null and (p_expected_free_at <= now() or p_expected_free_at > now() + interval '30 days') then
    raise exception 'invalid_interval' using errcode = 'P0001';
  end if;

  update public.equipment_bookings set expected_free_at = p_expected_free_at where id = v_booking.id returning * into v_booking;

  if p_expected_free_at is not null then
    v_next := private.next_in_line(v_booking.equipment_id, v_booking.ends_at, v_booking.id);
    if v_next.id is not null then
      select name into v_equipment from public.equipment where id = v_booking.equipment_id;
      perform private.notify(
        v_next.profile_id, 'booking_delay',
        jsonb_build_object('project', v_next.project_name, 'equipment', v_equipment, 'expected_free_at', p_expected_free_at),
        '/reservas?reserva=' || v_next.id, v_next.id
      );
    end if;
  end if;

  return v_booking;
end;
$$;
revoke all on function public.report_booking_delay(uuid, timestamptz) from public, anon;
grant execute on function public.report_booking_delay(uuid, timestamptz) to authenticated;

-- Quem teve a máquina liberada por outra pessoa informa o que aconteceu de fato e onde deixou a peça.
create function public.update_released_booking(
  p_booking_id uuid,
  p_status public.booking_status,
  p_failure_reason text default null,
  p_failure_notes text default null,
  p_pickup_location text default null
)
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

  select * into v_booking from public.equipment_bookings where id = p_booking_id for update;
  if not found then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;

  if not private.is_coordinator() and v_booking.profile_id is distinct from auth.uid() then
    raise exception 'booking_forbidden' using errcode = 'P0001';
  end if;

  if v_booking.release_kind is null or v_booking.status not in ('completed', 'failed') or p_status not in ('completed', 'failed') then
    raise exception 'invalid_booking_status_transition' using errcode = 'P0001';
  end if;

  if p_status = 'failed' and (p_failure_reason is null or p_failure_reason not in ('print', 'machine', 'unknown')) then
    raise exception 'invalid_failure_reason' using errcode = 'P0001';
  end if;

  if length(btrim(coalesce(p_failure_notes, ''))) > 1000 then
    raise exception 'failure_notes_too_long' using errcode = 'P0001';
  end if;

  update public.equipment_bookings
  set status = p_status,
      failure_reason = case when p_status = 'failed' then p_failure_reason end,
      failure_notes = case when p_status = 'failed' then nullif(btrim(coalesce(p_failure_notes, '')), '') end,
      pickup_location = coalesce(nullif(left(btrim(coalesce(p_pickup_location, '')), 200), ''), pickup_location),
      result_confirmed_at = now()
  where id = v_booking.id
  returning * into v_booking;

  return v_booking;
end;
$$;
revoke all on function public.update_released_booking(uuid, public.booking_status, text, text, text) from public, anon;
grant execute on function public.update_released_booking(uuid, public.booking_status, text, text, text) to authenticated;

-- A cada minuto: avisa a coordenação das pendentes que vencem logo, cancela as pendentes que venceram, começa as
-- reservas aprovadas cuja anterior foi liberada e avisa quem espera uma máquina que ninguém liberou.
create function private.run_booking_queue() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_blocker public.equipment_bookings;
  v_prev_name text;
  v_next_name text;
begin
  for v_row in
    select b.id, b.project_name, e.name as equipment
    from public.equipment_bookings b
    join public.equipment e on e.id = b.equipment_id
    where b.status = 'pending'
      and b.pending_warned_at is null
      and b.starts_at > now()
      and b.starts_at <= now() + interval '30 minutes'
    for update of b skip locked
  loop
    update public.equipment_bookings set pending_warned_at = now() where id = v_row.id;
    perform private.notify_staff(
      false, 'booking_pending_due',
      jsonb_build_object('project', v_row.project_name, 'equipment', v_row.equipment),
      '/reservas?reserva=' || v_row.id, v_row.id
    );
  end loop;

  update public.equipment_bookings
  set status = 'cancelled', cancelled_at = now(), cancelled_by = null, cancel_reason = 'not_approved'
  where status = 'pending' and starts_at <= now();

  for v_row in
    select b.id, b.equipment_id, b.profile_id, b.project_name, b.busy_notified_at, e.name as equipment
    from public.equipment_bookings b
    join public.equipment e on e.id = b.equipment_id
    where b.status = 'approved'
      and b.starts_at <= now()
      and b.ends_at > now()
    order by b.starts_at
    for update of b skip locked
  loop
    perform pg_advisory_xact_lock(hashtext(v_row.equipment_id::text));

    select * into v_blocker
    from public.equipment_bookings
    where equipment_id = v_row.equipment_id and status = 'in_progress' and id <> v_row.id
    order by starts_at
    limit 1;

    if not found then
      update public.equipment_bookings set status = 'in_progress' where id = v_row.id;
    elsif v_row.busy_notified_at is null then
      update public.equipment_bookings set busy_notified_at = now() where id = v_row.id;
      select full_name into v_prev_name from public.profiles where id = v_blocker.profile_id;
      select full_name into v_next_name from public.profiles where id = v_row.profile_id;
      perform private.notify(
        v_row.profile_id, 'booking_machine_busy',
        jsonb_strip_nulls(jsonb_build_object(
          'project', v_row.project_name, 'equipment', v_row.equipment, 'previous', v_prev_name,
          'expected_free_at', v_blocker.expected_free_at
        )),
        '/reservas?reserva=' || v_row.id, v_row.id
      );
      perform private.notify(
        v_blocker.profile_id, 'booking_finish_due',
        jsonb_strip_nulls(jsonb_build_object('project', v_blocker.project_name, 'equipment', v_row.equipment, 'next', v_next_name)),
        '/reservas?reserva=' || v_blocker.id, v_blocker.id
      );
    end if;
  end loop;
end;
$$;
alter function private.run_booking_queue() owner to postgres;
revoke all on function private.run_booking_queue() from public, anon, authenticated;

select cron.schedule('booking-queue', '* * * * *', 'select private.run_booking_queue()');
