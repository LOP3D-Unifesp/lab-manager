-- Sugestões estruturadas de projeto e de habilidade: qualquer pessoa ativa sugere; a coordenação revisa,
-- edita e cria (ou descarta).

create type public.catalog_suggestion_kind as enum ('project', 'skill');
create type public.catalog_suggestion_status as enum ('pending', 'approved', 'dismissed');

create table public.catalog_suggestions (
    id uuid default gen_random_uuid() not null,
    kind public.catalog_suggestion_kind not null,
    name text not null,
    description text,
    project_kind public.project_kind,
    starts_on date,
    ends_on date,
    status public.catalog_suggestion_status default 'pending' not null,
    created_by uuid default auth.uid(),
    resolved_by uuid,
    resolved_at timestamp with time zone,
    project_id uuid,
    skill_id uuid,
    created_at timestamp with time zone default now() not null,
    updated_at timestamp with time zone default now() not null,
    constraint catalog_suggestions_pkey primary key (id),
    constraint catalog_suggestions_created_by_fkey foreign key (created_by) references public.profiles (id) on delete set null,
    constraint catalog_suggestions_resolved_by_fkey foreign key (resolved_by) references public.profiles (id) on delete set null,
    constraint catalog_suggestions_project_id_fkey foreign key (project_id) references public.projects (id) on delete set null,
    constraint catalog_suggestions_skill_id_fkey foreign key (skill_id) references public.skills (id) on delete set null,
    constraint catalog_suggestions_name_check check (length(btrim(name)) between 1 and 200),
    constraint catalog_suggestions_description_check check (description is null or length(description) <= 2000),
    constraint catalog_suggestions_dates_check check (starts_on is null or ends_on is null or ends_on >= starts_on)
);
alter table public.catalog_suggestions owner to postgres;
create index catalog_suggestions_status_created_idx on public.catalog_suggestions (status, created_at desc);
create index catalog_suggestions_created_by_idx on public.catalog_suggestions (created_by);
create trigger catalog_suggestions_touch_updated_at before update on public.catalog_suggestions
    for each row execute function public.touch_updated_at();

alter table public.catalog_suggestions enable row level security;

-- Cada pessoa lê o que enviou; a coordenação lê tudo. Toda escrita passa pelas RPCs abaixo.
create policy "users read own catalog suggestions" on public.catalog_suggestions
    for select to authenticated using (created_by = auth.uid());
create policy "coordinators read catalog suggestions" on public.catalog_suggestions
    for select to authenticated using (private.is_coordinator());

revoke all on table public.catalog_suggestions from anon, authenticated;
grant select on table public.catalog_suggestions to authenticated;
grant all on table public.catalog_suggestions to service_role;

create function public.create_catalog_suggestion(
    p_kind public.catalog_suggestion_kind,
    p_name text,
    p_description text default null,
    p_project_kind public.project_kind default null,
    p_starts_on date default null,
    p_ends_on date default null
) returns uuid
language plpgsql
security definer
set search_path to 'public', 'private'
as $$
declare
    v_name text := btrim(coalesce(p_name, ''));
    v_id uuid;
begin
    if auth.uid() is null or not private.has_active_profile() then
        raise exception 'not_authenticated' using errcode = 'P0001';
    end if;
    if length(v_name) not between 1 and 200
        or (p_description is not null and length(p_description) > 2000)
        or (p_starts_on is not null and p_ends_on is not null and p_ends_on < p_starts_on) then
        raise exception 'invalid_suggestion' using errcode = 'P0001';
    end if;
    if p_kind = 'project' and exists (select 1 from public.projects where lower(btrim(name)) = lower(v_name)) then
        raise exception 'project_exists' using errcode = 'P0001';
    end if;
    if p_kind = 'skill' and exists (select 1 from public.skills where lower(btrim(name)) = lower(v_name)) then
        raise exception 'skill_exists' using errcode = 'P0001';
    end if;

    -- Enviar de novo a mesma sugestão pendente não cria duplicata.
    select id into v_id from public.catalog_suggestions
    where created_by = auth.uid() and kind = p_kind and status = 'pending' and lower(btrim(name)) = lower(v_name);
    if v_id is not null then
        return v_id;
    end if;

    insert into public.catalog_suggestions (kind, name, description, project_kind, starts_on, ends_on, created_by)
    values (
        p_kind, v_name, nullif(btrim(coalesce(p_description, '')), ''),
        case when p_kind = 'project' then p_project_kind end,
        case when p_kind = 'project' then p_starts_on end,
        case when p_kind = 'project' then p_ends_on end,
        auth.uid()
    )
    returning id into v_id;
    return v_id;
end;
$$;

-- A coordenação marca a sugestão como criada (com o projeto ou a habilidade resultante) ou a descarta.
-- Ao criar um projeto a partir de uma sugestão, a bolsa de quem sugeriu passa a apontar para ele e a pessoa entra no projeto.
create function public.resolve_catalog_suggestion(
    p_id uuid,
    p_status public.catalog_suggestion_status,
    p_project_id uuid default null,
    p_skill_id uuid default null
) returns void
language plpgsql
security definer
set search_path to 'public', 'private'
as $$
declare
    v_suggestion public.catalog_suggestions;
begin
    if auth.uid() is null or not private.is_coordinator() then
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
$$;

revoke all on function public.create_catalog_suggestion(public.catalog_suggestion_kind, text, text, public.project_kind, date, date) from public, anon;
grant execute on function public.create_catalog_suggestion(public.catalog_suggestion_kind, text, text, public.project_kind, date, date) to authenticated, service_role;
revoke all on function public.resolve_catalog_suggestion(uuid, public.catalog_suggestion_status, uuid, uuid) from public, anon;
grant execute on function public.resolve_catalog_suggestion(uuid, public.catalog_suggestion_status, uuid, uuid) to authenticated, service_role;
