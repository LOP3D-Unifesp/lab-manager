-- Equipamento reservado para um projeto por um período (dias inteiros, no fuso do laboratório). Nesses dias só
-- entram reservas daquele projeto. Reservas que já existiam continuam valendo. Coordenação e gestão definem.
create table public.equipment_dedications (
    id uuid default gen_random_uuid() primary key,
    equipment_id uuid not null references public.equipment (id) on delete cascade,
    project_id uuid not null references public.projects (id) on delete cascade,
    -- Cópia do nome: quem não participa do projeto precisa ver para quem o equipamento está reservado.
    project_name text not null default '',
    starts_on date not null,
    ends_on date not null,
    created_by uuid default auth.uid() references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    constraint equipment_dedications_period_check check (ends_on >= starts_on)
);
create index equipment_dedications_equipment_idx on public.equipment_dedications (equipment_id, ends_on);

alter table public.equipment_dedications enable row level security;
create policy "active users read dedications" on public.equipment_dedications
    for select to authenticated using (private.has_active_profile());
create policy "managers manage dedications" on public.equipment_dedications
    for all to authenticated using (private.can_manage()) with check (private.can_manage());
grant select, insert, update, delete on public.equipment_dedications to authenticated;
grant all on public.equipment_dedications to service_role;

create function private.check_equipment_dedication() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A mesma trava das reservas, para não entrar reserva enquanto o período é gravado.
  perform pg_advisory_xact_lock(hashtext(new.equipment_id::text));
  if exists (
    select 1 from public.equipment_dedications d
    where d.equipment_id = new.equipment_id and d.id <> new.id
      and d.starts_on <= new.ends_on and d.ends_on >= new.starts_on
  ) then
    raise exception 'dedication_overlap' using errcode = 'P0001';
  end if;
  select name into new.project_name from public.projects where id = new.project_id;
  return new;
end;
$$;
create trigger equipment_dedications_check before insert or update on public.equipment_dedications
    for each row execute function private.check_equipment_dedication();

create function private.enforce_equipment_dedication() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timezone text;
begin
  -- Mudanças de situação (iniciar, concluir, cancelar) passam sempre.
  if tg_op = 'UPDATE'
     and (new.equipment_id, new.project_id, new.starts_at, new.ends_at)
         is not distinct from (old.equipment_id, old.project_id, old.starts_at, old.ends_at) then
    return new;
  end if;

  select coalesce((select timezone from public.lab_settings where id), 'America/Sao_Paulo') into v_timezone;

  if exists (
    select 1 from public.equipment_dedications d
    where d.equipment_id = new.equipment_id
      and d.project_id is distinct from new.project_id
      and new.starts_at < ((d.ends_on + 1)::timestamp at time zone v_timezone)
      and new.ends_at > (d.starts_on::timestamp at time zone v_timezone)
  ) then
    raise exception 'equipment_dedicated' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger equipment_bookings_dedication before insert or update of equipment_id, project_id, starts_at, ends_at
    on public.equipment_bookings for each row execute function private.enforce_equipment_dedication();
