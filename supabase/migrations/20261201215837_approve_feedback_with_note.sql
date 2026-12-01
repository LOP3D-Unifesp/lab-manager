-- The Feedback form saves its note together with the approval.
create function public.approve_feedback_to_task(p_feedback_id uuid, p_title text, p_coordinator_note text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_task_id uuid;
    v_note text := nullif(btrim(p_coordinator_note), '');
begin
    v_task_id := private.approve_feedback_to_task(p_feedback_id, p_title);

    update public.feedback_reports
    set coordinator_note = v_note
    where id = p_feedback_id and coordinator_note is distinct from v_note;

    return v_task_id;
end;
$$;

revoke execute on function public.approve_feedback_to_task(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.approve_feedback_to_task(uuid, text, text) to authenticated;
