-- Entrada em projetos:
--   * projetos concluídos ou arquivados também aceitam participantes (os antigos são cadastrados para rastreio de quem
--     trabalhou neles); reservas e compras continuam só em projetos abertos;
--   * o coordenador entra direto, sem pedido; as demais pessoas pedem e um coordenador ou membro aprova.

create or replace function public.request_project_join(p_project_id uuid, p_message text default null) returns uuid
language plpgsql
security definer
set search_path = 'public', 'private'
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not private.has_active_profile() then
    raise exception 'active_profile_required' using errcode = 'P0001';
  end if;

  perform 1 from public.projects where id = p_project_id;
  if not found then
    raise exception 'project_not_found' using errcode = 'P0001';
  end if;
  if private.is_project_member(p_project_id) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;

  -- Coordenador: entra na hora (devolve nulo, porque não há pedido). Um pedido antigo que ainda esperava é encerrado.
  if private.is_coordinator() then
    insert into public.project_members (project_id, profile_id, added_by)
    values (p_project_id, auth.uid(), auth.uid())
    on conflict (project_id, profile_id) do nothing;

    update public.project_join_requests
    set status = 'cancelled', decided_at = now()
    where project_id = p_project_id and profile_id = auth.uid() and status = 'pending';

    return null;
  end if;

  begin
    insert into public.project_join_requests (project_id, profile_id, message)
    values (p_project_id, auth.uid(), nullif(btrim(coalesce(p_message, '')), ''))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'request_already_pending' using errcode = 'P0001';
  end;

  return v_id;
end;
$$;
