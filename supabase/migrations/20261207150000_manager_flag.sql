-- Marcação "Gestão": ajuda a coordenação sem ser coordenadora. Quem liga é só a coordenação (política já existente de
-- profiles). Papéis, configurações, bolsas, aprovação de reservas e de compras continuam só com a coordenação.
alter table public.profiles add column is_manager boolean not null default false;
comment on column public.profiles.is_manager is 'Ajuda na gestão: equipamentos, estoque, projetos, compras já aprovadas, convites de pesquisador, habilidades e relatórios.';

create function private.can_manage()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and is_active
      and (role = 'coordinator' or is_manager)
  );
$$;
alter function private.can_manage() owner to postgres;
revoke all on function private.can_manage() from public, anon;
grant execute on function private.can_manage() to authenticated;

create policy "managers manage equipment" on public.equipment for all to authenticated
  using (private.can_manage()) with check (private.can_manage());
create policy "managers manage equipment types" on public.equipment_types for all to authenticated
  using (private.can_manage()) with check (private.can_manage());
create policy "managers manage equipment materials" on public.equipment_materials for all to authenticated
  using (private.can_manage()) with check (private.can_manage());
create policy "managers manage materials" on public.materials for all to authenticated
  using (private.can_manage()) with check (private.can_manage());
create policy "managers manage spools" on public.material_spools for all to authenticated
  using (private.can_manage()) with check (private.can_manage());
create policy "managers manage funding agencies" on public.funding_agencies for all to authenticated
  using (private.can_manage()) with check (private.can_manage());
create policy "managers manage skills" on public.skills for all to authenticated
  using (private.can_manage()) with check (private.can_manage());
create policy "managers manage availability" on public.availability_slots for all to authenticated
  using (private.can_manage()) with check (private.can_manage());
create policy "managers insert projects" on public.projects for insert to authenticated with check (private.can_manage());
create policy "managers update projects" on public.projects for update to authenticated
  using (private.can_manage()) with check (private.can_manage());
create policy "managers delete tasks" on public.project_tasks for delete to authenticated using (private.can_manage());
create policy "managers delete task comments" on public.project_task_comments for delete to authenticated using (private.can_manage());
create policy "managers delete task attachments" on public.project_task_attachments for delete to authenticated using (private.can_manage());
create policy "managers read catalog suggestions" on public.catalog_suggestions for select to authenticated using (private.can_manage());
create policy "managers read feedback" on public.feedback_reports for select to authenticated using (private.can_manage());
create policy "managers handle feedback" on public.feedback_reports for update to authenticated
  using (private.can_manage()) with check (private.can_manage());
create policy "managers read invitations" on public.invitations for select to authenticated using (private.can_manage());
create policy "managers read feedback photos" on storage.objects for select to authenticated
  using (bucket_id = 'feedback-photos' and private.can_manage());
create policy "managers delete task attachment files" on storage.objects for delete to authenticated
  using (bucket_id = 'task-attachments' and private.can_manage());
create policy "managers manage equipment photos" on storage.objects for all to authenticated
  using (bucket_id = 'equipment-photos' and private.can_manage())
  with check (bucket_id = 'equipment-photos' and private.can_manage());

-- Funções: mesma versão em vigor, trocando só quem pode.

CREATE OR REPLACE FUNCTION private.can_read_project(p_project_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
  select private.can_manage() or private.is_project_member(p_project_id);
$function$;

CREATE OR REPLACE FUNCTION public.replace_equipment_materials(p_equipment_id uuid, p_material_ids uuid[])
 RETURNS SETOF equipment_materials
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_material_ids uuid[] := coalesce(p_material_ids, '{}'::uuid[]);
begin
  if not private.can_manage() then
    raise exception 'coordinator_required' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.equipment where id = p_equipment_id) then
    raise exception 'equipment_not_found' using errcode = 'P0001';
  end if;

  if cardinality(v_material_ids) <> (
    select count(distinct material_id)
    from unnest(v_material_ids) as material_id
  ) then
    raise exception 'duplicate_materials' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from unnest(v_material_ids) as requested(material_id)
    left join public.materials m on m.id = requested.material_id and m.is_active
    where m.id is null
  ) then
    raise exception 'invalid_material' using errcode = 'P0001';
  end if;

  delete from public.equipment_materials where equipment_id = p_equipment_id;

  insert into public.equipment_materials (equipment_id, material_id)
  select p_equipment_id, material_id from unnest(v_material_ids) as material_id;

  return query
  select * from public.equipment_materials where equipment_id = p_equipment_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.replace_project_funding(p_project_id uuid, p_funding jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_entry jsonb;
  v_funding_id uuid;
  v_item jsonb;
  v_starts date;
  v_ends date;
begin
  if not private.can_manage() then
    raise exception 'coordinator_required' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.projects where id = p_project_id) then
    raise exception 'project_not_found' using errcode = 'P0001';
  end if;

  if jsonb_typeof(coalesce(p_funding, '[]'::jsonb)) <> 'array' then
    raise exception 'invalid_funding' using errcode = 'P0001';
  end if;

  delete from public.project_funding where project_id = p_project_id;

  for v_entry in select * from jsonb_array_elements(coalesce(p_funding, '[]'::jsonb)) loop
    if jsonb_typeof(v_entry) <> 'object'
       or not exists (
         select 1 from public.funding_agencies a
         where a.id = nullif(v_entry ->> 'agency_id', '')::uuid and a.is_active
       ) then
      raise exception 'invalid_funding' using errcode = 'P0001';
    end if;

    v_starts := nullif(v_entry ->> 'starts_on', '')::date;
    v_ends := nullif(v_entry ->> 'ends_on', '')::date;

    insert into public.project_funding (project_id, agency_id, process_number, grant_name, starts_on, ends_on)
    values (
      p_project_id,
      (v_entry ->> 'agency_id')::uuid,
      nullif(btrim(coalesce(v_entry ->> 'process_number', '')), ''),
      nullif(btrim(coalesce(v_entry ->> 'grant_name', '')), ''),
      v_starts,
      v_ends
    ) returning id into v_funding_id;

    if jsonb_typeof(coalesce(v_entry -> 'items', '[]'::jsonb)) <> 'array' then
      raise exception 'invalid_funding' using errcode = 'P0001';
    end if;

    for v_item in select * from jsonb_array_elements(coalesce(v_entry -> 'items', '[]'::jsonb)) loop
      insert into public.project_funding_items (funding_id, category, description, amount)
      values (
        v_funding_id,
        (v_item ->> 'category')::public.project_funding_category,
        nullif(btrim(coalesce(v_item ->> 'description', '')), ''),
        (v_item ->> 'amount')::numeric
      );
    end loop;
  end loop;
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
       or check_violation or not_null_violation or invalid_parameter_value then
    raise exception 'invalid_funding' using errcode = 'P0001';
end;
$function$;

CREATE OR REPLACE FUNCTION public.replace_project_members(p_project_id uuid, p_profile_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
begin
  if not private.can_manage() then
    raise exception 'coordinator_required' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.projects where id = p_project_id) then
    raise exception 'project_not_found' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from unnest(coalesce(p_profile_ids, '{}'::uuid[])) as wanted(profile_id)
    where not exists (select 1 from public.profiles p where p.id = wanted.profile_id and p.is_active)
  ) then
    raise exception 'invalid_project_members' using errcode = 'P0001';
  end if;

  delete from public.project_members
  where project_id = p_project_id
    and not (profile_id = any (coalesce(p_profile_ids, '{}'::uuid[])));

  insert into public.project_members (project_id, profile_id, added_by)
  select p_project_id, wanted.profile_id, auth.uid()
  from (select distinct unnest(coalesce(p_profile_ids, '{}'::uuid[])) as profile_id) wanted
  on conflict (project_id, profile_id) do nothing;
end;
$function$;

CREATE OR REPLACE FUNCTION public.replace_profile_availability(p_profile_id uuid, p_slots jsonb)
 RETURNS SETOF availability_slots
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_capacity integer;
  v_weekdays integer[];
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if p_profile_id <> auth.uid() and not private.can_manage() then
    raise exception 'availability_forbidden' using errcode = 'P0001';
  end if;
  if jsonb_typeof(coalesce(p_slots, '[]'::jsonb)) <> 'array' then
    raise exception 'invalid_slots' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext('lab_availability_capacity'));
  select workspace_capacity, operating_weekdays into v_capacity, v_weekdays
  from public.lab_settings where id;

  if exists (
    select 1
    from jsonb_to_recordset(coalesce(p_slots, '[]'::jsonb))
      as slot(weekday integer, schedule_period_id uuid, work_mode text)
    left join public.lab_schedule_periods p on p.id = slot.schedule_period_id
    where slot.weekday is null or not (slot.weekday = any(v_weekdays))
      or slot.schedule_period_id is null or p.id is null or not p.is_active
      or slot.work_mode not in ('onsite', 'remote', 'aula')
  ) then raise exception 'invalid_slots' using errcode = 'P0001'; end if;

  if (select count(*) from jsonb_to_recordset(coalesce(p_slots, '[]'::jsonb))
      as slot(weekday integer, schedule_period_id uuid, work_mode text)) <>
     (select count(*) from (select distinct weekday, schedule_period_id
      from jsonb_to_recordset(coalesce(p_slots, '[]'::jsonb))
      as slot(weekday integer, schedule_period_id uuid, work_mode text)) s)
  then raise exception 'duplicate_slots' using errcode = 'P0001'; end if;

  if exists (
    select 1
    from jsonb_to_recordset(coalesce(p_slots, '[]'::jsonb))
      as slot(weekday integer, schedule_period_id uuid, work_mode text)
    where slot.work_mode = 'onsite' and (
      select count(distinct a.profile_id)
      from public.availability_slots a
      where a.profile_id <> p_profile_id and a.work_mode = 'onsite'
        and a.weekday = slot.weekday and a.schedule_period_id = slot.schedule_period_id
    ) >= v_capacity
  ) then raise exception 'workspace_capacity_reached' using errcode = 'P0001'; end if;

  delete from public.availability_slots a
  using public.lab_schedule_periods p
  where a.profile_id = p_profile_id and a.schedule_period_id = p.id
    and p.is_active and a.weekday = any(v_weekdays);
  insert into public.availability_slots
    (profile_id, weekday, schedule_period_id, starts_at, ends_at, work_mode)
  select p_profile_id, slot.weekday, slot.schedule_period_id, p.starts_at, p.ends_at, slot.work_mode
  from jsonb_to_recordset(coalesce(p_slots, '[]'::jsonb))
    as slot(weekday integer, schedule_period_id uuid, work_mode text)
  join public.lab_schedule_periods p on p.id = slot.schedule_period_id;

  return query select * from public.availability_slots
    where profile_id = p_profile_id order by weekday, starts_at;
end;
$function$;

CREATE OR REPLACE FUNCTION public.resolve_catalog_suggestion(p_id uuid, p_status catalog_suggestion_status, p_project_id uuid DEFAULT NULL::uuid, p_skill_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
    v_suggestion public.catalog_suggestions;
begin
    if auth.uid() is null or not private.can_manage() then
        raise exception 'catalog_suggestion_forbidden' using errcode = 'P0001';
    end if;
    if p_status not in ('approved', 'dismissed') then
        raise exception 'invalid_suggestion' using errcode = 'P0001';
    end if;

    select * into v_suggestion from public.catalog_suggestions where id = p_id for update;
    if not found or v_suggestion.status <> 'pending' then
        raise exception 'suggestion_not_pending' using errcode = 'P0001';
    end if;

    if p_status = 'approved' then
        if (v_suggestion.kind = 'project' and (p_project_id is null or not exists (select 1 from public.projects where id = p_project_id)))
            or (v_suggestion.kind = 'skill' and (p_skill_id is null or not exists (select 1 from public.skills where id = p_skill_id))) then
            raise exception 'invalid_suggestion' using errcode = 'P0001';
        end if;
    end if;

    update public.catalog_suggestions
    set status = p_status,
        resolved_by = auth.uid(),
        resolved_at = now(),
        project_id = case when p_status = 'approved' and kind = 'project' then p_project_id end,
        skill_id = case when p_status = 'approved' and kind = 'skill' then p_skill_id end
    where id = p_id;

    if p_status = 'approved' and v_suggestion.kind = 'project' and v_suggestion.created_by is not null then
        update public.profile_funding_grants
        set project_id = p_project_id, suggested_project_name = null
        where profile_id = v_suggestion.created_by
          and project_id is null
          and lower(btrim(suggested_project_name)) = lower(btrim(v_suggestion.name));

        insert into public.project_members (project_id, profile_id)
        select p_project_id, v_suggestion.created_by
        where exists (select 1 from public.profiles where id = v_suggestion.created_by and is_active)
        on conflict do nothing;
    end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_task_time_report(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS TABLE(profile_id uuid, full_name text, project_id uuid, project_name text, phase text, seconds bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
  select e.profile_id, p.full_name, e.project_id, pr.name, e.phase,
         sum(greatest(0, floor(extract(epoch from (least(coalesce(e.ended_at, now()), p_to) - greatest(e.started_at, p_from))))))::bigint
  from public.project_task_time_entries e
  join public.profiles p on p.id = e.profile_id
  join public.projects pr on pr.id = e.project_id
  where e.started_at < p_to
    and coalesce(e.ended_at, now()) > p_from
    and (private.can_manage() or e.profile_id = auth.uid())
  group by e.profile_id, p.full_name, e.project_id, pr.name, e.phase;
$function$;

CREATE OR REPLACE FUNCTION private.approve_feedback_to_task(p_feedback_id uuid, p_title text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    v_report public.feedback_reports%rowtype;
    v_project_id uuid;
    v_task_id uuid;
    v_title text;
begin
    if not private.can_manage() then
        raise exception 'feedback_approval_forbidden' using errcode = '42501';
    end if;

    select * into v_report
    from public.feedback_reports
    where id = p_feedback_id
    for no key update;

    if not found then
        raise exception 'feedback_approval_not_found';
    end if;

    if v_report.task_id is not null then
        return v_report.task_id;
    end if;

    if v_report.kind not in ('suggestion', 'bug') or v_report.status not in ('new', 'seen', 'planned') then
        raise exception 'feedback_approval_ineligible';
    end if;

    v_title := regexp_replace(p_title, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    if v_title is null or v_title = '' then
        raise exception 'feedback_approval_title_required' using errcode = '22023';
    end if;

    select id into v_project_id from public.projects
    where lower(btrim(name)) = 'lab manager';

    if not found then
        raise exception 'feedback_approval_project_missing';
    end if;

    insert into public.project_tasks (project_id, title, description, created_by)
    values (v_project_id, v_title, v_report.message, auth.uid())
    returning id into v_task_id;

    update public.feedback_reports set task_id = v_task_id, status = 'planned'
    where id = p_feedback_id;

    return v_task_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_purchase_status(p_request_id uuid, p_status purchase_status, p_reason text DEFAULT NULL::text, p_actual_amount numeric DEFAULT NULL::numeric)
 RETURNS purchase_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_request public.purchase_requests;
begin
  if not private.has_active_profile() then
    raise exception 'active_profile_required' using errcode = 'P0001';
  end if;

  select * into v_request from public.purchase_requests where id = p_request_id for update;

  if not found then
    raise exception 'purchase_not_found' using errcode = 'P0001';
  end if;

  if p_status = v_request.status then
    return v_request;
  end if;

  -- A gestão registra a compra e a entrega do que já foi aprovado (e desfaz essas duas etapas); não decide pedidos.
  if not private.is_coordinator()
     and not (v_request.requested_by = auth.uid() and v_request.status = 'requested' and p_status = 'cancelled')
     and not (private.can_manage() and (v_request.status, p_status) in (
       ('approved', 'purchased'), ('purchased', 'delivered'), ('purchased', 'approved'), ('delivered', 'purchased')
     )) then
    raise exception 'coordinator_required' using errcode = 'P0001';
  end if;

  if not (
    (v_request.status = 'requested' and p_status in ('approved', 'rejected', 'cancelled'))
    or (v_request.status = 'approved' and p_status in ('purchased', 'cancelled', 'requested'))
    or (v_request.status = 'purchased' and p_status in ('delivered', 'approved'))
    or (v_request.status = 'delivered' and p_status = 'purchased')
    or (v_request.status in ('rejected', 'cancelled') and p_status = 'requested')
  ) then
    raise exception 'invalid_purchase_transition' using errcode = 'P0001';
  end if;

  if p_status = 'requested' then
    update public.purchase_requests
    set status = 'requested', decided_by = null, decided_at = null, rejected_reason = null
    where id = p_request_id returning * into v_request;
  elsif p_status = 'approved' then
    -- From requested it records the decision; from purchased it only undoes the purchase.
    update public.purchase_requests
    set status = 'approved',
        decided_by = case when v_request.status = 'requested' then auth.uid() else decided_by end,
        decided_at = case when v_request.status = 'requested' then now() else decided_at end,
        purchased_at = null,
        actual_amount = null
    where id = p_request_id returning * into v_request;
  elsif p_status = 'rejected' then
    update public.purchase_requests
    set status = 'rejected', decided_by = auth.uid(), decided_at = now(),
        rejected_reason = nullif(btrim(coalesce(p_reason, '')), '')
    where id = p_request_id returning * into v_request;
  elsif p_status = 'purchased' then
    -- From approved it records the purchase; from delivered it only undoes the delivery.
    update public.purchase_requests
    set status = 'purchased',
        purchased_at = case when v_request.status = 'approved' then now() else purchased_at end,
        actual_amount = coalesce(p_actual_amount, actual_amount, estimated_amount),
        delivered_at = null
    where id = p_request_id returning * into v_request;
  elsif p_status = 'delivered' then
    update public.purchase_requests
    set status = 'delivered', delivered_at = now()
    where id = p_request_id returning * into v_request;
  else
    update public.purchase_requests
    set status = 'cancelled'
    where id = p_request_id returning * into v_request;
  end if;

  return v_request;
end;
$function$;

CREATE OR REPLACE FUNCTION public.begin_account_deletion(p_user_id uuid, p_session_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_profile public.profiles%rowtype;
begin
  perform pg_advisory_xact_lock(184232, 1);
  if not exists (select 1 from auth.sessions where id = p_session_id and user_id = p_user_id) then
    raise exception 'not_authenticated';
  end if;

  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found or not v_profile.is_active then
    raise exception 'active_profile_required';
  end if;

  update public.profiles
    set is_active = false, auth_user_id = null, is_maintainer = false, is_manager = false,
        full_name = 'Conta excluída', email = id::text || '@deleted.invalid',
        academic_affiliation = null, weekly_workload_hours = null, lattes_url = null,
        nationality_country_code = null, phone = null, bio = null, avatar_url = null
    where id = p_user_id;

  -- The existing deactivation trigger stops running task timers.
  update public.equipment_bookings
    set status = 'cancelled', cancelled_at = now(), cancelled_by = p_user_id
    where profile_id = p_user_id and starts_at > now() and status in ('pending', 'approved');
  update public.maintenance_requests set assigned_to = null where assigned_to = p_user_id;
  delete from public.project_task_assignees where profile_id = p_user_id;
  delete from public.project_members where profile_id = p_user_id;
  delete from public.project_join_requests where profile_id = p_user_id;
  delete from public.availability_slots where profile_id = p_user_id;
  delete from public.profile_skills where profile_id = p_user_id;
  delete from public.profile_private_data where profile_id = p_user_id;
  delete from public.profile_funding_grants where profile_id = p_user_id;
  delete from public.notification_preferences where profile_id = p_user_id;
  delete from public.notifications where recipient_id = p_user_id;
  delete from public.push_subscriptions where profile_id = p_user_id;
  delete from public.task_board_orders where profile_id = p_user_id;
  update public.feedback_reports set created_by = null, user_agent = null, page_path = null
    where created_by = p_user_id;
  update public.invitations set email = null
    where status = 'accepted' and (accepted_by = p_user_id or auth_user_id = p_user_id);

  insert into private.account_deletion_jobs(user_id) values (p_user_id);
end;
$function$;
