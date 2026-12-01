-- Keep a de-identified profile for historical references after removing the Auth identity.
alter table public.profiles add column auth_user_id uuid references auth.users(id) on delete restrict;
update public.profiles set auth_user_id = id;
alter table public.profiles
  drop constraint profiles_id_fkey,
  add constraint profiles_auth_identity check (
    (auth_user_id is not null and auth_user_id = id)
    or (auth_user_id is null and not is_active)
  ),
  add constraint profiles_auth_user_id_key unique (auth_user_id);

create function private.attach_profile_identity() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.auth_user_id := new.id;
  return new;
end;
$$;
create trigger profiles_attach_identity before insert on public.profiles
for each row execute function private.attach_profile_identity();

create function private.lock_coordinator_changes() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(184232, 1);
  return null;
end;
$$;
create trigger profiles_lock_coordinator_changes before update of is_active, role, auth_user_id on public.profiles
for each statement execute function private.lock_coordinator_changes();

create function private.protect_closed_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.auth_user_id is null then
    raise exception 'account_closed';
  end if;
  if new.auth_user_id is distinct from old.auth_user_id and current_user <> 'postgres' then
    raise exception 'profile_auth_identity_forbidden';
  end if;
  if old.is_active and old.role = 'coordinator'
      and (not new.is_active or new.role <> 'coordinator')
      and not exists (
        select 1 from public.profiles p where p.id <> old.id and p.is_active and p.role = 'coordinator'
      ) then
    raise exception 'last_active_coordinator';
  end if;
  return new;
end;
$$;
create trigger profiles_protect_closed before update on public.profiles
for each row execute function private.protect_closed_profile();

create table private.account_deletion_jobs (
  user_id uuid primary key references public.profiles(id),
  retry_at timestamptz not null default now()
);
alter table private.account_deletion_jobs enable row level security;
revoke all on private.account_deletion_jobs from public, anon, authenticated;

create function public.begin_account_deletion(p_user_id uuid, p_session_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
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
    set is_active = false, auth_user_id = null, is_maintainer = false,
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
$$;

-- Lease each job briefly so the request and periodic worker can share the same cleanup.
create function public.claim_account_deletion(p_user_id uuid default null) returns uuid
language sql security definer set search_path = '' as $$
  update private.account_deletion_jobs set retry_at = now() + interval '5 minutes'
    where user_id = (
      select user_id from private.account_deletion_jobs
      where (p_user_id is null or user_id = p_user_id) and retry_at <= now()
      order by retry_at, user_id for update skip locked limit 1
    )
    returning user_id;
$$;

create function public.finish_account_deletion(p_user_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from private.account_deletion_jobs
    where user_id = p_user_id and not exists (select 1 from auth.users where id = p_user_id);
$$;

-- Read only metadata from Storage. File copies and removals use its API.
create function public.list_account_deletion_files(p_user_id uuid)
returns table(bucket text, path text, shared boolean)
language sql security definer set search_path = '' as $$
  select o.bucket_id, o.name,
    case o.bucket_id
      when 'task-attachments' then exists (select 1 from public.project_task_attachments a where a.storage_path = o.name)
      when 'maintenance-photos' then exists (select 1 from public.maintenance_requests m where o.name = any(m.photo_paths))
      when 'feedback-photos' then exists (select 1 from public.feedback_reports f where o.name = any(f.photo_paths))
      when 'lab-logo' then exists (
        select 1 from public.lab_settings s
        cross join lateral unnest(array[s.logo_light_url, s.logo_dark_url, s.favicon_url]) url
        where split_part(split_part(url, '?', 1), '/storage/v1/object/public/lab-logo/', 2) = o.name
      )
      else false
    end
  from storage.objects o
  where exists (select 1 from private.account_deletion_jobs where user_id = p_user_id)
    and (
      o.owner_id = p_user_id::text or o.owner = p_user_id
      or (o.bucket_id in ('avatars', 'grant-contracts') and split_part(o.name, '/', 1) = p_user_id::text)
    )
  order by o.bucket_id, o.name
  limit 20;
$$;

create function public.relink_account_deletion_file(p_user_id uuid, p_bucket text, p_path text, p_copy text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.account_deletion_jobs where user_id = p_user_id) then
    raise exception 'account_deletion_not_pending';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = p_bucket and name = p_copy and owner_id is null) then
    raise exception 'shared_file_copy_missing';
  end if;
  case p_bucket
    when 'task-attachments' then
      update public.project_task_attachments set storage_path = p_copy where storage_path = p_path;
    when 'maintenance-photos' then
      update public.maintenance_requests set photo_paths = array_replace(photo_paths, p_path, p_copy)
        where p_path = any(photo_paths);
    when 'feedback-photos' then
      update public.feedback_reports set photo_paths = array_replace(photo_paths, p_path, p_copy)
        where p_path = any(photo_paths);
    when 'lab-logo' then
      update public.lab_settings set
        logo_light_url = replace(logo_light_url, '/public/lab-logo/' || p_path, '/public/lab-logo/' || p_copy),
        logo_dark_url = replace(logo_dark_url, '/public/lab-logo/' || p_path, '/public/lab-logo/' || p_copy),
        favicon_url = replace(favicon_url, '/public/lab-logo/' || p_path, '/public/lab-logo/' || p_copy)
      where p_path in (
        split_part(split_part(logo_light_url, '?', 1), '/storage/v1/object/public/lab-logo/', 2),
        split_part(split_part(logo_dark_url, '?', 1), '/storage/v1/object/public/lab-logo/', 2),
        split_part(split_part(favicon_url, '?', 1), '/storage/v1/object/public/lab-logo/', 2)
      );
    else raise exception 'unsupported_shared_bucket';
  end case;
end;
$$;

revoke all on function public.begin_account_deletion(uuid, uuid),
  public.claim_account_deletion(uuid), public.finish_account_deletion(uuid),
  public.list_account_deletion_files(uuid), public.relink_account_deletion_file(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.begin_account_deletion(uuid, uuid),
  public.claim_account_deletion(uuid), public.finish_account_deletion(uuid),
  public.list_account_deletion_files(uuid), public.relink_account_deletion_file(uuid, text, text, text)
  to service_role;

drop policy "active users read funding grants" on public.profile_funding_grants;
alter policy "users manage own funding grants" on public.profile_funding_grants
  using (profile_id = (select auth.uid()) and (select private.has_active_profile()))
  with check (profile_id = (select auth.uid()) and (select private.has_active_profile()));

-- A stale JWT cannot upload new files while the account is being cleaned. Incomplete
-- invitations never need Storage; every existing authenticated upload comes from a profile.
create policy "active profiles write files" on storage.objects as restrictive
  for insert to authenticated with check ((select private.has_active_profile()));
create policy "active profiles replace files" on storage.objects as restrictive
  for update to authenticated using ((select private.has_active_profile()))
  with check ((select private.has_active_profile()));
create policy "active profiles remove files" on storage.objects as restrictive
  for delete to authenticated using ((select private.has_active_profile()));
create policy "active profiles read protected files" on storage.objects as restrictive
  for select to authenticated using ((select private.has_active_profile()));

alter policy "users manage own availability" on public.availability_slots
  using (profile_id = (select auth.uid()) and (select private.has_active_profile()))
  with check (profile_id = (select auth.uid()) and (select private.has_active_profile()));
alter policy "users manage own profile skills" on public.profile_skills
  using (profile_id = (select auth.uid()) and (select private.has_active_profile()))
  with check (profile_id = (select auth.uid()) and (select private.has_active_profile()));

alter policy "users change own notification preferences" on public.notification_preferences
  using (profile_id = (select auth.uid()) and (select private.has_active_profile()))
  with check (profile_id = (select auth.uid()) and (select private.has_active_profile()));
alter policy "users add own notification preferences" on public.notification_preferences
  with check (profile_id = (select auth.uid()) and (select private.has_active_profile()));

-- These tables also receive writes through existing privileged RPCs.
create function private.reject_closed_profile_data() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.profiles where id = new.profile_id and auth_user_id is not null for key share;
  if not found then
    raise exception 'account_closed';
  end if;
  return new;
end;
$$;
create trigger availability_slots_reject_closed_profile before insert or update on public.availability_slots
for each row execute function private.reject_closed_profile_data();
create trigger profile_funding_grants_reject_closed_profile before insert or update on public.profile_funding_grants
for each row execute function private.reject_closed_profile_data();

create or replace function public.get_grant_contracts(p_profile_id uuid)
returns table(grant_id uuid, contract_path text)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not private.has_active_profile()
     or (p_profile_id <> auth.uid() and not private.is_coordinator()) then
    raise exception 'funding_grants_forbidden';
  end if;
  return query select g.id, g.contract_path from public.profile_funding_grants g
    where g.profile_id = p_profile_id and g.contract_path is not null;
end;
$$;
