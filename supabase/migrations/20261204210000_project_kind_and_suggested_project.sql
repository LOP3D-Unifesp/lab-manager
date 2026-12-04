-- Tipo de projeto (pesquisa, ensino ou extensão) e nome de projeto sugerido na bolsa ("Outro").

create type public.project_kind as enum ('research', 'teaching', 'extension');

alter table public.projects add column kind public.project_kind;

alter table public.profile_funding_grants
  add column suggested_project_name text
    check (suggested_project_name is null or length(btrim(suggested_project_name)) between 1 and 200);

-- A leitura das bolsas é liberada coluna a coluna (o caminho do contrato fica de fora): a coluna nova precisa do próprio grant.
grant select (suggested_project_name) on table public.profile_funding_grants to authenticated;

comment on column public.profile_funding_grants.suggested_project_name is
  'Projeto ainda não cadastrado, informado pela pessoa ao escolher "Outro"; a coordenação cria o projeto e vincula.';

-- O diretório passa a devolver o tipo do projeto.
drop function public.list_project_directory(uuid);

create function public.list_project_directory(p_project_id uuid default null)
returns table (
  id uuid, name text, description text, status public.project_status, starts_on date, ends_on date,
  members jsonb, is_member boolean, my_request_id uuid, my_request_status public.project_join_status,
  pending_count integer, kind public.project_kind
)
language sql
stable
security definer
set search_path to 'public', 'private'
as $$
  select
    p.id,
    p.name,
    p.description,
    p.status,
    p.starts_on,
    p.ends_on,
    coalesce((
      select jsonb_agg(jsonb_build_object('profile_id', m.profile_id, 'full_name', pr.full_name, 'avatar_url', pr.avatar_url) order by pr.full_name)
      from public.project_members m
      join public.profiles pr on pr.id = m.profile_id and pr.is_active
      where m.project_id = p.id
    ), '[]'::jsonb) as members,
    private.is_project_member(p.id) as is_member,
    (select r.id from public.project_join_requests r where r.project_id = p.id and r.profile_id = auth.uid() and r.status = 'pending') as my_request_id,
    (select r.status from public.project_join_requests r where r.project_id = p.id and r.profile_id = auth.uid() and r.status = 'pending') as my_request_status,
    case when private.can_read_project(p.id)
      then (select count(*)::int from public.project_join_requests r where r.project_id = p.id and r.status = 'pending')
      else 0
    end as pending_count,
    p.kind
  from public.projects p
  where private.has_active_profile()
    and (p_project_id is null or p.id = p_project_id)
  order by p.name;
$$;

revoke all on function public.list_project_directory(uuid) from public;
grant execute on function public.list_project_directory(uuid) to anon, authenticated, service_role;

-- A bolsa passa a guardar o projeto sugerido quando a pessoa não encontra o dela.
create or replace function public.replace_profile_funding_grants(p_profile_id uuid, p_grants jsonb)
returns setof public.profile_funding_grants
language plpgsql
security definer
set search_path to 'public', 'private'
as $$
declare
  v_hours integer;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  if p_profile_id <> auth.uid() and not private.is_coordinator() then
    raise exception 'funding_grants_forbidden' using errcode = 'P0001';
  end if;

  if jsonb_typeof(coalesce(p_grants, '[]'::jsonb)) <> 'array' then
    raise exception 'invalid_grants' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(coalesce(p_grants, '[]'::jsonb))
      as grant_row(
        agency public.funding_agency,
        agency_other text,
        project_id uuid,
        suggested_project_name text,
        start_date date,
        end_date date,
        contract_path text
      )
    where agency is null
      or agency = 'sus'
      or (agency = 'other' and (agency_other is null or length(btrim(agency_other)) = 0))
      or (agency <> 'other' and agency_other is not null)
      or (start_date is not null and end_date is not null and end_date < start_date)
      or (project_id is not null and not exists (select 1 from public.projects p where p.id = grant_row.project_id))
      or (suggested_project_name is not null and length(btrim(suggested_project_name)) > 200)
      or (contract_path is not null and (contract_path not like (p_profile_id::text || '/%') or contract_path not like '%.pdf'))
  ) then
    raise exception 'invalid_grants' using errcode = 'P0001';
  end if;

  delete from public.profile_funding_grants where profile_id = p_profile_id;

  insert into public.profile_funding_grants (
    profile_id, agency, agency_other, grant_name, weekly_hours, monthly_value,
    project_id, suggested_project_name, start_date, end_date, process_number, contract_path
  )
  select
    p_profile_id, agency, agency_other,
    nullif(btrim(coalesce(grant_name, '')), ''), weekly_hours, monthly_value,
    project_id,
    case when project_id is null then nullif(btrim(coalesce(suggested_project_name, '')), '') end,
    start_date, end_date, nullif(btrim(coalesce(process_number, '')), ''), contract_path
  from jsonb_to_recordset(coalesce(p_grants, '[]'::jsonb))
    as grant_row(
      agency public.funding_agency,
      agency_other text,
      grant_name text,
      weekly_hours integer,
      monthly_value numeric,
      project_id uuid,
      suggested_project_name text,
      start_date date,
      end_date date,
      process_number text,
      contract_path text
    );

  select coalesce(sum(weekly_hours), 0) into v_hours
  from public.profile_funding_grants
  where profile_id = p_profile_id
    and (start_date is null or start_date <= current_date)
    and (end_date is null or end_date >= current_date);

  if v_hours > 0 then
    update public.profiles set weekly_workload_hours = least(v_hours, 60) where id = p_profile_id;
  end if;

  return query
  select * from public.profile_funding_grants
  where profile_id = p_profile_id
  order by created_at;
end;
$$;

revoke all on function public.replace_profile_funding_grants(uuid, jsonb) from public, anon;
grant execute on function public.replace_profile_funding_grants(uuid, jsonb) to authenticated, service_role;
