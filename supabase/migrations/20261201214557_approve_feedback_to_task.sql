alter table public.feedback_reports
    add column task_id uuid references public.project_tasks (id) on delete set null;

create index feedback_reports_task_id_idx on public.feedback_reports (task_id);

-- Keep direct writes to the existing fields. Only the approval can set task_id through the API.
revoke insert, update on public.feedback_reports from authenticated;
grant insert (id, kind, message, page_path, photo_paths, user_agent, status, coordinator_note, created_by, created_at, updated_at),
      update (id, kind, message, page_path, photo_paths, user_agent, status, coordinator_note, created_by, created_at, updated_at)
    on public.feedback_reports to authenticated;

create function private.approve_feedback_to_task(p_feedback_id uuid, p_title text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_report public.feedback_reports%rowtype;
    v_project_id uuid;
    v_task_id uuid;
    v_title text;
begin
    if not private.is_coordinator() then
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
$$;

create function public.approve_feedback_to_task(p_feedback_id uuid, p_title text)
returns uuid
language sql
security invoker
set search_path = ''
as $$
    select private.approve_feedback_to_task(p_feedback_id, p_title);
$$;

revoke execute on function private.approve_feedback_to_task(uuid, text) from public, anon, authenticated, service_role;
revoke execute on function public.approve_feedback_to_task(uuid, text) from public, anon, authenticated, service_role;
grant execute on function private.approve_feedback_to_task(uuid, text) to authenticated;
grant execute on function public.approve_feedback_to_task(uuid, text) to authenticated;
