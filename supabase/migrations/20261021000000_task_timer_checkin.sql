-- O timer das tarefas pausa sozinho depois de um tempo curto e a pessoa diz se quer retomar.
--   * lab_settings.timer_checkin_minutes (60) substitui o aviso (4 h) e o limite (8 h); a tolerância no fim do
--     expediente continua. As colunas antigas ficam, sem uso, até o app publicado deixar de lê-las.
--   * O limite vale a partir de quando é definido (timer_checkin_since): ao aplicar esta migration ou mudar o valor,
--     quem já estava com o timer ligado tem o tempo inteiro a contar dali, sem corte retroativo.
--   * O trecho é encerrado exatamente no limite, a pessoa é avisada e o registro espera resposta (ack_at).
--   * A rotina passa a rodar a cada minuto, e o app também pode encerrar os próprios timers vencidos.

alter table public.lab_settings
    add column timer_checkin_minutes smallint default 60 not null,
    add column timer_checkin_since timestamp with time zone default now() not null,
    add constraint lab_settings_timer_checkin_check check (timer_checkin_minutes between 1 and 1440);

-- Quando a pessoa respondeu a uma pausa automática. As pausas antigas não perguntam nada.
alter table public.project_task_time_entries add column ack_at timestamp with time zone;
update public.project_task_time_entries set ack_at = now() where auto_closed;
create index project_task_time_entries_check_idx on public.project_task_time_entries (profile_id) where auto_closed and ack_at is null;

-- Sessão: o que a pessoa já tinha contado, sem parar, antes deste trecho. Só serve para mostrar a sessão atual; não
-- entra nos totais. Zera quando ela pausa e continua quando ela segue trabalhando.
alter table public.project_task_time_entries
    add column carried_seconds integer default 0 not null,
    add constraint project_task_time_entries_carried_check check (carried_seconds >= 0);

-- Só o coordenador muda.
create function public.update_timer_checkin(p_minutes integer, p_grace_minutes integer)
    returns void
    language plpgsql security definer
    set search_path to 'public', 'private'
as $$
begin
  if not private.is_coordinator() then
    raise exception 'coordinator_required' using errcode = 'P0001';
  end if;

  if p_minutes is null or p_grace_minutes is null
     or p_minutes not between 1 and 1440 or p_grace_minutes not between 0 and 240 then
    raise exception 'invalid_timer_settings' using errcode = 'P0001';
  end if;

  update public.lab_settings
  set timer_checkin_since = case when timer_checkin_minutes <> p_minutes then now() else timer_checkin_since end,
      timer_checkin_minutes = p_minutes,
      timer_grace_minutes = p_grace_minutes
  where id = true;
end;
$$;
alter function public.update_timer_checkin(integer, integer) owner to postgres;
revoke all on function public.update_timer_checkin(integer, integer) from public, anon;
grant execute on function public.update_timer_checkin(integer, integer) to authenticated;

-- Encerra os trechos vencidos (de todos, ou só de uma pessoa). Devolve quantos encerrou.
create function private.close_expired_timers(p_profile_id uuid) returns integer
    language plpgsql security definer
    set search_path to 'public', 'private'
as $$
declare
  v_settings public.lab_settings%rowtype;
  v_entry record;
  v_count integer := 0;
  v_cutoff timestamp with time zone;
  v_last_end time;
  v_day_end timestamp with time zone;
begin
  select * into v_settings from public.lab_settings where id = true;
  if v_settings.id is null then
    return 0;
  end if;

  for v_entry in
    select e.id, e.task_id, e.project_id, e.profile_id, e.started_at, t.title as task_title, p.name as project_name
    from public.project_task_time_entries e
    join public.project_tasks t on t.id = e.task_id
    join public.projects p on p.id = e.project_id
    where e.ended_at is null and (p_profile_id is null or e.profile_id = p_profile_id)
    for update of e skip locked
  loop
    v_cutoff := greatest(v_entry.started_at, v_settings.timer_checkin_since)
                + make_interval(mins => v_settings.timer_checkin_minutes);

    -- Fim do expediente: último turno da disponibilidade da pessoa no dia (no fuso do laboratório) + tolerância.
    select max(s.ends_at) into v_last_end
    from public.availability_slots s
    where s.profile_id = v_entry.profile_id
      and s.weekday = extract(dow from (v_entry.started_at at time zone v_settings.timezone))::integer;
    if v_last_end is not null then
      v_day_end := (((v_entry.started_at at time zone v_settings.timezone)::date + v_last_end) at time zone v_settings.timezone)
                   + make_interval(mins => v_settings.timer_grace_minutes);
      -- Trabalho fora do horário (começou depois do fim do expediente) fica só com o limite.
      if v_entry.started_at < v_day_end and v_day_end < v_cutoff then
        v_cutoff := v_day_end;
      end if;
    end if;

    if v_cutoff <= now() then
      perform private.close_time_entry(v_entry.id, v_cutoff, true);
      -- Direto na tabela: private.notify não avisa quem fez a ação, e aqui o próprio app da pessoa pode encerrar.
      if private.wants_notification(v_entry.profile_id, 'task_timer_reminder', 'in_app') then
        insert into public.notifications (recipient_id, type, params, link, entity_id)
        values (
          v_entry.profile_id, 'task_timer_reminder',
          jsonb_build_object(
            'task', v_entry.task_title, 'project', v_entry.project_name,
            'minutes', v_settings.timer_checkin_minutes
          ),
          '/projetos/' || v_entry.project_id || '?tarefa=' || v_entry.task_id, v_entry.task_id
        );
      end if;
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;
alter function private.close_expired_timers(uuid) owner to postgres;
revoke all on function private.close_expired_timers(uuid) from public;

create or replace function private.pause_stale_timers() returns integer
    language plpgsql security definer
    set search_path to 'public', 'private'
as $$
begin
  return private.close_expired_timers(null);
end;
$$;

select cron.schedule('pause-stale-task-timers', '* * * * *', 'select private.pause_stale_timers()');

-- O app chama enquanto há timer ligado: a pergunta não depende só da rotina agendada.
create function public.close_my_expired_timers() returns integer
    language plpgsql security definer
    set search_path to 'public', 'private'
as $$
begin
  if auth.uid() is null or not private.has_active_profile() then
    raise exception 'active_profile_required' using errcode = 'P0001';
  end if;
  return private.close_expired_timers(auth.uid());
end;
$$;
alter function public.close_my_expired_timers() owner to postgres;
revoke all on function public.close_my_expired_timers() from public, anon;
grant execute on function public.close_my_expired_timers() to authenticated;

-- Resposta à pergunta: retomar abre um trecho novo (o tempo entre a pausa e a resposta não conta). Quem continua em
-- até 10 minutos segue na mesma sessão; depois disso houve uma pausa, e a sessão recomeça.
create function public.answer_timer_check(p_entry_id uuid, p_resume boolean) returns void
    language plpgsql security definer
    set search_path to 'public', 'private'
as $$
declare
  v_entry public.project_task_time_entries%rowtype;
begin
  update public.project_task_time_entries
  set ack_at = now()
  where id = p_entry_id and profile_id = auth.uid() and auto_closed and ack_at is null
  returning * into v_entry;

  if v_entry.id is null then
    raise exception 'entry_not_found' using errcode = 'P0001';
  end if;

  update public.notifications set read_at = now()
  where recipient_id = auth.uid() and type = 'task_timer_reminder' and entity_id = v_entry.task_id and read_at is null;

  if p_resume then
    perform public.set_task_timer(v_entry.task_id, true);
    if now() - v_entry.ended_at <= interval '10 minutes' then
      -- Só o trecho aberto agora (começa no instante desta transação).
      update public.project_task_time_entries
      set carried_seconds = v_entry.carried_seconds + coalesce(v_entry.seconds, 0)
      where task_id = v_entry.task_id and profile_id = auth.uid() and ended_at is null and started_at = now();
    end if;
  end if;
end;
$$;
alter function public.answer_timer_check(uuid, boolean) owner to postgres;
revoke all on function public.answer_timer_check(uuid, boolean) from public, anon;
grant execute on function public.answer_timer_check(uuid, boolean) to authenticated;

-- Ligar o timer da mesma tarefa de qualquer jeito (cartão, mudança de coluna) também responde a pergunta.
create function private.answer_checks_on_start() returns trigger
    language plpgsql security definer
    set search_path to 'public', 'private'
as $$
begin
  update public.project_task_time_entries
  set ack_at = now()
  where task_id = new.task_id and profile_id = new.profile_id and auto_closed and ack_at is null;

  if found then
    update public.notifications set read_at = now()
    where recipient_id = new.profile_id and type = 'task_timer_reminder' and entity_id = new.task_id and read_at is null;
  end if;
  return new;
end;
$$;
alter function private.answer_checks_on_start() owner to postgres;
revoke all on function private.answer_checks_on_start() from public;
create trigger project_task_time_entries_answer_checks after insert on public.project_task_time_entries
    for each row when (new.ended_at is null)
    execute function private.answer_checks_on_start();

-- Igual à anterior, mas encerra antes os próprios timers vencidos: pausar tarde não conta além do limite.
create or replace function public.set_task_timer(p_task_id uuid, p_running boolean) returns void
    language plpgsql security definer
    set search_path to 'public', 'private'
as $$
declare
  v_task public.project_tasks%rowtype;
  v_entry_id uuid;
begin
  select * into v_task from public.project_tasks where id = p_task_id for update;

  if v_task.id is null then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;

  if auth.uid() is null or not private.can_read_project(v_task.project_id) then
    raise exception 'project_access_required' using errcode = 'P0001';
  end if;

  if v_task.status = 'done' or v_task.archived_at is not null then
    raise exception 'timer_not_available' using errcode = 'P0001';
  end if;

  perform private.close_expired_timers(auth.uid());

  if p_running then
    if v_task.status = 'todo' then
      update public.project_tasks set status = 'in_progress' where id = p_task_id;
      v_task.status := 'in_progress';
    end if;
    perform private.open_time_entry(p_task_id, v_task.project_id, auth.uid(), case when v_task.status = 'review' then 'review' else 'work' end);
  else
    select id into v_entry_id from public.project_task_time_entries
    where task_id = p_task_id and profile_id = auth.uid() and ended_at is null;
    if v_entry_id is not null then
      perform private.close_time_entry(v_entry_id, now());
    end if;
  end if;
end;
$$;

-- Igual à anterior: ao passar entre Em andamento e Em revisão, quem está trabalhando segue na mesma sessão.
create or replace function private.sync_task_timers() returns trigger
    language plpgsql security definer
    set search_path to 'public'
as $$
declare
  v_entry record;
  v_phase text;
begin
  if new.status not in ('in_progress', 'review') or new.archived_at is not null then
    for v_entry in select id from public.project_task_time_entries where task_id = new.id and ended_at is null loop
      perform private.close_time_entry(v_entry.id, now());
    end loop;
    return new;
  end if;

  v_phase := case when new.status = 'review' then 'review' else 'work' end;
  if old.status in ('in_progress', 'review') then
    -- Em andamento <-> Em revisão: quem está trabalhando continua, na fase nova.
    for v_entry in
      select id, profile_id, started_at, carried_seconds from public.project_task_time_entries where task_id = new.id and ended_at is null
    loop
      perform private.close_time_entry(v_entry.id, now());
      perform private.open_time_entry(new.id, new.project_id, v_entry.profile_id, v_phase);
      update public.project_task_time_entries
      set carried_seconds = v_entry.carried_seconds + greatest(0, floor(extract(epoch from (now() - v_entry.started_at)))::integer)
      where task_id = new.id and profile_id = v_entry.profile_id and ended_at is null;
    end loop;
  elsif auth.uid() is not null and exists (
    select 1 from public.project_task_assignees a where a.task_id = new.id and a.profile_id = auth.uid()
  ) then
    perform private.open_time_entry(new.id, new.project_id, auth.uid(), v_phase);
  end if;
  return new;
end;
$$;
