begin;

create extension if not exists pgtap with schema extensions;
select plan(22);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
) values
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000901', 'authenticated', 'authenticated', 'apr-coord@example.com', '', now(), '{}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000902', 'authenticated', 'authenticated', 'apr-livre@example.com', '', now(), '{}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000903', 'authenticated', 'authenticated', 'apr-novo@example.com', '', now(), '{}', '{}', now(), now(), '', '', '', '');

insert into public.profiles (id, full_name, email, role, requires_booking_approval) values
  ('00000000-0000-0000-0000-000000000901', 'Coord', 'apr-coord@example.com', 'coordinator', true),
  ('00000000-0000-0000-0000-000000000902', 'Livre', 'apr-livre@example.com', 'researcher', false),
  ('00000000-0000-0000-0000-000000000903', 'Novo', 'apr-novo@example.com', 'researcher', true);

insert into public.projects (id, name, created_by) values
  ('00000000-0000-0000-0000-0000000009a1', 'pgtap aprovacao', '00000000-0000-0000-0000-000000000901');
insert into public.project_members (project_id, profile_id) values
  ('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-000000000902'),
  ('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-000000000903');

insert into public.equipment_types (id, name, uses_material) values
  ('00000000-0000-0000-0000-0000000009b1', 'pgtap scanner', false),
  ('00000000-0000-0000-0000-0000000009b2', 'pgtap impressora', true);
insert into public.equipment (id, name, type_id) values
  ('00000000-0000-0000-0000-0000000009c1', 'pgtap scanner', '00000000-0000-0000-0000-0000000009b1'),
  ('00000000-0000-0000-0000-0000000009c2', 'pgtap impressora', '00000000-0000-0000-0000-0000000009b2');
insert into public.materials (id, name) values ('00000000-0000-0000-0000-0000000009d1', 'pgtap filamento');
insert into public.equipment_materials (equipment_id, material_id) values
  ('00000000-0000-0000-0000-0000000009c2', '00000000-0000-0000-0000-0000000009d1');

-- Cada chamada usa um dia próprio, para não haver conflito de horário.
create function pg_temp.reservar(p_dia integer, p_minutos integer, p_imprime boolean default false)
returns public.equipment_bookings language sql as $$
  select * from public.create_booking(
    case when p_imprime then '00000000-0000-0000-0000-0000000009c2'::uuid else '00000000-0000-0000-0000-0000000009c1'::uuid end,
    '00000000-0000-0000-0000-0000000009a1', date_trunc('day', now()) + make_interval(days => p_dia), p_minutos,
    case when p_imprime then '00000000-0000-0000-0000-0000000009d1'::uuid end
  );
$$;

set local role authenticated;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000903","role":"authenticated"}', true);
select is((pg_temp.reservar(10, 1440)).status::text, 'approved', 'up to 24h outside printers is approved even with the toggle on');
select is((pg_temp.reservar(20, 1470)).status::text, 'pending', 'over 24h outside printers waits');
select is((pg_temp.reservar(30, 60, true)).status::text, 'pending', 'a short print waits when the toggle is on');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000902","role":"authenticated"}', true);
select is((pg_temp.reservar(40, 2880, true)).status::text, 'approved', 'a long print is direct when the toggle is off');
select is((pg_temp.reservar(50, 2880)).status::text, 'pending', 'a long loan waits even with the toggle off');
create temp table minha on commit drop as select * from pg_temp.reservar(60, 60);
select is((select status::text from minha), 'approved', 'a short use is direct');

select is(
  (select (public.update_booking(id, equipment_id, project_id, starts_at, 60, null, 'nota')).status::text from minha),
  'approved', 'editing only the notes keeps the approval');
select is(
  (select (public.update_booking(id, equipment_id, project_id, starts_at, 2880)).status::text from minha),
  'pending', 'stretching past 24h goes back to pending');

reset role;
select is((select approved_at from public.equipment_bookings where id = (select id from minha)), null, 'the previous approval is cleared');
set local role authenticated;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000901","role":"authenticated"}', true);
select is((pg_temp.reservar(70, 2880)).status::text, 'approved', 'the coordinator never waits');

-- Extensão de uma reserva em andamento.
reset role;
insert into public.equipment_bookings (id, equipment_id, profile_id, project_id, project_name, starts_at, ends_at, estimated_duration_minutes, status)
values
  ('00000000-0000-0000-0000-0000000009e1', '00000000-0000-0000-0000-0000000009c1', '00000000-0000-0000-0000-000000000903', '00000000-0000-0000-0000-0000000009a1', 'pgtap aprovacao', now() - interval '1 hour', now() + interval '1 hour', 120, 'in_progress'),
  ('00000000-0000-0000-0000-0000000009e2', '00000000-0000-0000-0000-0000000009c2', '00000000-0000-0000-0000-000000000903', '00000000-0000-0000-0000-0000000009a1', 'pgtap aprovacao', now() - interval '1 hour', now() + interval '1 hour', 120, 'in_progress');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000903","role":"authenticated"}', true);
select lives_ok($$ select public.extend_booking('00000000-0000-0000-0000-0000000009e1', 60) $$, 'extending within 24h is allowed');
select throws_ok($$ select public.extend_booking('00000000-0000-0000-0000-0000000009e1', 1440) $$, 'P0001', 'coordinator_required', 'extending past 24h needs the coordinator');
select throws_ok($$ select public.extend_booking('00000000-0000-0000-0000-0000000009e2', 30) $$, 'P0001', 'coordinator_required', 'with the toggle on, prints are extended by the coordinator');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000901","role":"authenticated"}', true);
select lives_ok($$ select public.extend_booking('00000000-0000-0000-0000-0000000009e1', 1440) $$, 'the coordinator extends past 24h');
select is((select count(*)::int from public.equipment_bookings where id = '00000000-0000-0000-0000-0000000009e1' and status = 'in_progress'), 1, 'extending does not change the status');

-- Equipamento reservado para um projeto.
reset role;
insert into public.projects (id, name, created_by) values ('00000000-0000-0000-0000-0000000009a2', 'pgtap outro', '00000000-0000-0000-0000-000000000901');
insert into public.project_members (project_id, profile_id) values ('00000000-0000-0000-0000-0000000009a2', '00000000-0000-0000-0000-000000000902');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000902","role":"authenticated"}', true);
select throws_ok($$ insert into public.equipment_dedications (equipment_id, project_id, starts_on, ends_on) values ('00000000-0000-0000-0000-0000000009c1', '00000000-0000-0000-0000-0000000009a2', current_date + 100, current_date + 110) $$, '42501', null, 'a researcher cannot dedicate equipment');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000901","role":"authenticated"}', true);
select lives_ok($$ insert into public.equipment_dedications (equipment_id, project_id, starts_on, ends_on) values ('00000000-0000-0000-0000-0000000009c1', '00000000-0000-0000-0000-0000000009a2', current_date + 100, current_date + 110) $$, 'the coordinator dedicates equipment');
select throws_ok($$ insert into public.equipment_dedications (equipment_id, project_id, starts_on, ends_on) values ('00000000-0000-0000-0000-0000000009c1', '00000000-0000-0000-0000-0000000009a1', current_date + 110, current_date + 120) $$, 'P0001', 'dedication_overlap', 'periods do not overlap');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000902","role":"authenticated"}', true);
select is((select project_name from public.equipment_dedications where equipment_id = '00000000-0000-0000-0000-0000000009c1'), 'pgtap outro', 'everyone sees which project holds it');
select throws_ok($$ select pg_temp.reservar(105, 60) $$, 'P0001', 'equipment_dedicated', 'another project cannot book it');
select lives_ok($$ select public.create_booking('00000000-0000-0000-0000-0000000009c1', '00000000-0000-0000-0000-0000000009a2', date_trunc('day', now()) + interval '105 days 12 hours', 60) $$, 'the dedicated project books it');
select lives_ok($$ select pg_temp.reservar(130, 60) $$, 'after the period anyone books again');

select * from finish();
rollback;
