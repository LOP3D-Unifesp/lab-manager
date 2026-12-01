-- A ordem manual dos cartões passa a ser de cada pessoa: arrumar o próprio quadro não mexe no dos outros.
-- Sem linha para uma coluna, e para as tarefas que não estão na lista, vale a ordem comum (`project_tasks.position`,
-- a de chegada na coluna). A lista é só preferência de exibição: ids de tarefas que não existem mais são ignorados.

create table public.task_board_orders (
    profile_id uuid not null,
    status public.task_status not null,
    task_ids uuid[] default '{}'::uuid[] not null,
    updated_at timestamp with time zone default now() not null,
    constraint task_board_orders_pkey primary key (profile_id, status),
    constraint task_board_orders_profile_id_fkey foreign key (profile_id) references public.profiles (id) on delete cascade,
    constraint task_board_orders_size_check check (cardinality(task_ids) <= 5000)
);
alter table public.task_board_orders owner to postgres;
create trigger task_board_orders_touch_updated_at before update on public.task_board_orders
    for each row execute function public.touch_updated_at();

alter table public.task_board_orders enable row level security;
create policy "users read own task order" on public.task_board_orders
    for select to authenticated using (profile_id = auth.uid());
create policy "users add own task order" on public.task_board_orders
    for insert to authenticated with check (profile_id = auth.uid() and private.has_active_profile());
create policy "users change own task order" on public.task_board_orders
    for update to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());

revoke all on table public.task_board_orders from anon, authenticated;
grant select, insert on table public.task_board_orders to authenticated;
grant update (task_ids) on table public.task_board_orders to authenticated;
grant all on table public.task_board_orders to service_role;
