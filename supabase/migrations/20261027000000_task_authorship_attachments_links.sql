-- Etapa 5 das tarefas: quem atribuiu cada responsável, anexos (imagem ou link) e vínculo de reservas e compras com a tarefa.
-- Tudo acrescenta: o site antigo continua funcionando enquanto a migration está aplicada e o site novo ainda não.

-- 1. Quem atribuiu. Atribuições feitas antes desta migration ficam sem registro (null = "não registrado").
alter table public.project_task_assignees
    add column assigned_by uuid,
    add constraint project_task_assignees_assigned_by_fkey foreign key (assigned_by)
        references public.profiles (id) on delete set null;
alter table public.project_task_assignees alter column assigned_by set default auth.uid();

-- Trocar a tarefa de projeto recoloca os responsáveis: mantém quem atribuiu.
create or replace function public.move_task_to_project(p_task_id uuid, p_project_id uuid)
    returns void
    language plpgsql security definer
    set search_path to 'public', 'private'
    as $$
declare
  v_old_project uuid;
  v_assignees jsonb;
  v_items jsonb;
begin
  select project_id into v_old_project from public.project_tasks where id = p_task_id;

  if v_old_project is null then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;

  if not private.can_read_project(v_old_project) or not private.can_read_project(p_project_id) then
    raise exception 'project_access_required' using errcode = 'P0001';
  end if;

  if v_old_project = p_project_id then
    return;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('profile_id', a.profile_id, 'assigned_by', a.assigned_by)), '[]'::jsonb) into v_assignees
  from public.project_task_assignees a
  join public.project_members m on m.project_id = p_project_id and m.profile_id = a.profile_id
  where a.task_id = p_task_id;

  select coalesce(jsonb_agg(to_jsonb(i) order by i.position), '[]'::jsonb) into v_items
  from public.project_task_checklist_items i
  where i.task_id = p_task_id;

  delete from public.project_task_assignees where task_id = p_task_id;
  delete from public.project_task_checklist_items where task_id = p_task_id;

  update public.project_tasks set project_id = p_project_id where id = p_task_id;

  perform set_config('app.moving_task', 'on', true);
  insert into public.project_task_assignees (task_id, project_id, profile_id, assigned_by)
  select p_task_id, p_project_id, (item ->> 'profile_id')::uuid, (item ->> 'assigned_by')::uuid
  from jsonb_array_elements(v_assignees) item;
  perform set_config('app.moving_task', 'off', true);

  insert into public.project_task_checklist_items (id, task_id, project_id, title, done, position)
  select (item ->> 'id')::uuid, p_task_id, p_project_id, item ->> 'title', (item ->> 'done')::boolean, (item ->> 'position')::integer
  from jsonb_array_elements(v_items) item;
end;
$$;

-- 2. Quem criou a tarefa não muda mais (antes qualquer membro podia trocar pela API).
create function private.keep_task_creator() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.created_by is distinct from old.created_by then
    raise exception 'task_creator_locked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
alter function private.keep_task_creator() owner to postgres;
revoke all on function private.keep_task_creator() from public, anon;

create trigger project_tasks_keep_creator before update of created_by on public.project_tasks
    for each row execute function private.keep_task_creator();

-- 3. Anexos: imagem ou PDF (arquivo no bucket privado) ou link.
create table public.project_task_attachments (
    id uuid default gen_random_uuid() not null,
    task_id uuid not null,
    project_id uuid not null,
    kind text not null,
    title text,
    url text,
    storage_path text,
    created_by uuid default auth.uid() not null,
    created_at timestamp with time zone default now() not null,
    constraint project_task_attachments_pkey primary key (id),
    -- Trocar a tarefa de projeto leva os anexos junto (on update cascade).
    constraint project_task_attachments_task_fkey foreign key (task_id, project_id)
        references public.project_tasks (id, project_id) on delete cascade on update cascade,
    constraint project_task_attachments_created_by_fkey foreign key (created_by)
        references public.profiles (id) on delete cascade,
    constraint project_task_attachments_kind_check check (kind in ('image', 'link', 'pdf')),
    constraint project_task_attachments_title_check check (title is null or length(title) <= 120),
    constraint project_task_attachments_content_check check (
        (kind = 'link' and url ~* '^https?://[^\s]+$' and length(url) <= 2000 and storage_path is null)
        or (kind = 'image' and storage_path is not null and length(storage_path) <= 300 and url is null)
        or (kind = 'pdf' and storage_path like '%.pdf' and length(storage_path) <= 300 and url is null)
    )
);
alter table public.project_task_attachments owner to postgres;
create index project_task_attachments_task_idx on public.project_task_attachments (task_id, created_at);

alter table public.project_task_attachments enable row level security;
create policy "members and coordinators read task attachments" on public.project_task_attachments
    for select to authenticated using (private.can_read_project(project_id));
create policy "members and coordinators attach as themselves" on public.project_task_attachments
    for insert to authenticated with check (created_by = auth.uid() and private.can_read_project(project_id));
-- Remove quem anexou, quem criou a tarefa ou a coordenação.
create policy "authors creators and coordinators delete task attachments" on public.project_task_attachments
    for delete to authenticated
    using (
        private.is_coordinator()
        or (
            private.can_read_project(project_id)
            and (
                created_by = auth.uid()
                or exists (select 1 from public.project_tasks t where t.id = task_id and t.created_by = auth.uid())
            )
        )
    );

revoke all on table public.project_task_attachments from anon, authenticated;
grant select, delete on table public.project_task_attachments to authenticated;
grant insert (task_id, project_id, kind, title, url, storage_path) on table public.project_task_attachments to authenticated;
grant all on table public.project_task_attachments to service_role;

-- Bucket privado: a pasta é o id da tarefa ("<tarefa>/<arquivo>"), então o arquivo continua valendo se a tarefa
-- mudar de projeto. Quem enxerga o projeto da tarefa lê e envia.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-attachments', 'task-attachments', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create function private.can_use_task_folder(p_folder text) returns boolean
language sql stable security definer
set search_path = 'public', 'private'
as $$
  select case
    when p_folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      exists (
        select 1 from public.project_tasks t
        where t.id = p_folder::uuid and private.can_read_project(t.project_id)
      )
    else false
  end;
$$;
alter function private.can_use_task_folder(text) owner to postgres;
revoke all on function private.can_use_task_folder(text) from public, anon;
grant execute on function private.can_use_task_folder(text) to authenticated;

create policy "members upload task attachments" on storage.objects
    for insert to authenticated
    with check (
        bucket_id = 'task-attachments'
        and private.has_active_profile()
        and private.can_use_task_folder((storage.foldername(name))[1])
    );

create policy "members read task attachments" on storage.objects
    for select to authenticated
    using (bucket_id = 'task-attachments' and private.can_use_task_folder((storage.foldername(name))[1]));

-- Apagar o arquivo: quem enviou ou a coordenação.
create policy "uploaders and coordinators delete task attachments" on storage.objects
    for delete to authenticated
    using (bucket_id = 'task-attachments' and (owner_id = auth.uid()::text or private.is_coordinator()));

-- 4. Reservas e compras ligadas à tarefa. A tarefa precisa ser do mesmo projeto da reserva ou compra; apagar a tarefa
-- só desfaz o vínculo.
alter table public.equipment_bookings
    add column task_id uuid references public.project_tasks (id) on delete set null;
alter table public.purchase_requests
    add column task_id uuid references public.project_tasks (id) on delete set null;
create index equipment_bookings_task_idx on public.equipment_bookings (task_id) where task_id is not null;
create index purchase_requests_task_idx on public.purchase_requests (task_id) where task_id is not null;

grant select (task_id) on public.equipment_bookings to authenticated;

create function private.check_task_link() returns trigger
language plpgsql
security definer
set search_path = 'public', 'private'
as $$
begin
  if new.task_id is null then
    return new;
  end if;

  if new.project_id is null
     or not exists (select 1 from public.project_tasks t where t.id = new.task_id and t.project_id = new.project_id) then
    raise exception 'task_link_invalid' using errcode = 'P0001';
  end if;

  if not private.can_read_project(new.project_id) then
    raise exception 'project_access_required' using errcode = 'P0001';
  end if;

  return new;
end;
$$;
alter function private.check_task_link() owner to postgres;
revoke all on function private.check_task_link() from public, anon;

create trigger equipment_bookings_check_task_link before insert or update of task_id on public.equipment_bookings
    for each row execute function private.check_task_link();
create trigger purchase_requests_check_task_link before insert or update of task_id on public.purchase_requests
    for each row execute function private.check_task_link();

-- Liga (ou desliga, com null) uma reserva a uma tarefa: quem reservou ou a coordenação.
create function public.set_booking_task(p_booking_id uuid, p_task_id uuid)
returns void
language plpgsql
security definer
set search_path = 'public', 'private'
as $$
declare
  v_owner uuid;
begin
  if not private.has_active_profile() then
    raise exception 'active_profile_required' using errcode = 'P0001';
  end if;

  select profile_id into v_owner from public.equipment_bookings where id = p_booking_id;
  if not found then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;

  if not (v_owner = auth.uid() or private.is_coordinator()) then
    raise exception 'booking_forbidden' using errcode = 'P0001';
  end if;

  update public.equipment_bookings set task_id = p_task_id where id = p_booking_id;
end;
$$;
alter function public.set_booking_task(uuid, uuid) owner to postgres;
revoke all on function public.set_booking_task(uuid, uuid) from public, anon;
grant all on function public.set_booking_task(uuid, uuid) to authenticated;

-- 5. Os avisos de tarefa (atribuição, andamento, lembrete do timer) levavam só ao projeto. Passam a abrir a própria
-- tarefa, na aba de detalhes ("aba=details"; os avisos de comentário, que já traziam "?tarefa=", abrem nos comentários).
create function private.link_task_notification() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.type like 'task\_%' and new.entity_id is not null
     and new.link ~ '^/projetos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    new.link := new.link || '?tarefa=' || new.entity_id || '&aba=details';
  end if;
  return new;
end;
$$;
alter function private.link_task_notification() owner to postgres;
revoke all on function private.link_task_notification() from public, anon;

create trigger notifications_link_task before insert on public.notifications
    for each row execute function private.link_task_notification();

update public.notifications
set link = link || '?tarefa=' || entity_id || '&aba=details'
where type like 'task\_%' and entity_id is not null
  and link ~ '^/projetos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
