begin;

create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, email) values
  ('d0000000-0000-0000-0000-000000000001', 'account-leaving@example.com'),
  ('d0000000-0000-0000-0000-000000000002', 'account-viewer@example.com'),
  ('d0000000-0000-0000-0000-000000000003', 'account-coordinator@example.com');
insert into auth.sessions (id, user_id) values
  ('d1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001'),
  ('d1000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, email, role, phone) values
  ('d0000000-0000-0000-0000-000000000001', 'Pesquisadora', 'account-leaving@example.com', 'researcher', '11999999999'),
  ('d0000000-0000-0000-0000-000000000002', 'Pesquisador', 'account-viewer@example.com', 'researcher', null),
  ('d0000000-0000-0000-0000-000000000003', 'Coordenação', 'account-coordinator@example.com', 'coordinator', null);
update public.profiles set is_active = false
  where role = 'coordinator' and is_active and id <> 'd0000000-0000-0000-0000-000000000003';

insert into public.profile_private_data (profile_id) values ('d0000000-0000-0000-0000-000000000001');
insert into public.profile_funding_grants (profile_id, agency, grant_name, monthly_value)
  values ('d0000000-0000-0000-0000-000000000001', 'capes', 'Termo reservado', 1500);

insert into public.projects (id, name, created_by) values
  ('d2000000-0000-0000-0000-000000000001', 'Projeto com histórico', 'd0000000-0000-0000-0000-000000000001');
insert into public.project_members (project_id, profile_id) values
  ('d2000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001');
insert into public.project_tasks (id, project_id, title, created_by) values
  ('d3000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001', 'Tarefa original', 'd0000000-0000-0000-0000-000000000001');
insert into public.project_task_assignees (task_id, project_id, profile_id) values
  ('d3000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001');
insert into public.project_task_comments (task_id, project_id, author_id, body) values
  ('d3000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'Comentário preservado');
insert into public.project_task_time_entries (task_id, project_id, profile_id, phase, started_at) values
  ('d3000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001',
   'd0000000-0000-0000-0000-000000000001', 'work', now() - interval '5 minutes');

insert into public.equipment_types (id, name, uses_material) values
  ('d4000000-0000-0000-0000-000000000001', 'Tipo para teste de exclusão', false);
insert into public.equipment (id, name, status, type_id) values
  ('d5000000-0000-0000-0000-000000000001', 'Equipamento de teste', 'active', 'd4000000-0000-0000-0000-000000000001');
insert into public.equipment_bookings (id, equipment_id, profile_id, project_id, project_name, starts_at, ends_at, status, estimated_duration_minutes)
values
  ('d6000000-0000-0000-0000-000000000001', 'd5000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001',
   'd2000000-0000-0000-0000-000000000001', 'Projeto com histórico', now() + interval '1 day', now() + interval '1 day 1 hour', 'approved', 60),
  ('d6000000-0000-0000-0000-000000000002', 'd5000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001',
   'd2000000-0000-0000-0000-000000000001', 'Projeto com histórico', now() - interval '1 day 1 hour', now() - interval '1 day', 'approved', 60);

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d0000000-0000-0000-0000-000000000002"}',true);
select is((select count(monthly_value) from public.profile_funding_grants
  where profile_id = 'd0000000-0000-0000-0000-000000000001'), 0::bigint, 'other researchers cannot read funding details');
select throws_ok($$ select public.get_grant_contracts('d0000000-0000-0000-0000-000000000001') $$,
  'P0001', 'funding_grants_forbidden', 'other researchers cannot get contract paths');
select throws_ok($$ select public.begin_account_deletion('d0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'the Data API cannot bypass the Edge Function');
select set_config('request.jwt.claims','{"sub":"d0000000-0000-0000-0000-000000000003"}',true);
select is((select monthly_value from public.profile_funding_grants
  where profile_id = 'd0000000-0000-0000-0000-000000000001'), 1500::numeric, 'the coordinator can read funding details');
select set_config('request.jwt.claims','{"sub":"d0000000-0000-0000-0000-000000000001"}',true);
select is((select grant_name from public.profile_funding_grants
  where profile_id = 'd0000000-0000-0000-0000-000000000001'), 'Termo reservado', 'the owner can read their own grant');

reset role;
select throws_ok($$ select public.begin_account_deletion('d0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000003') $$,
  'P0001', 'not_authenticated', 'a session cannot target another profile');
select throws_ok($$ select public.begin_account_deletion('d0000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000003') $$,
  'P0001', 'last_active_coordinator', 'the last active coordinator cannot delete their account');
select lives_ok($$ select public.begin_account_deletion('d0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001') $$,
  'a verified account deletion closes the profile');
select results_eq($$ select full_name, is_active, auth_user_id, phone from public.profiles
  where id = 'd0000000-0000-0000-0000-000000000001' $$,
  $$ values ('Conta excluída'::text, false, null::uuid, null::text) $$, 'profile identity is removed');
select is((select count(*) from public.profile_private_data where profile_id = 'd0000000-0000-0000-0000-000000000001'),
  0::bigint, 'private profile data is removed');
select is((select count(*) from public.project_task_assignees where profile_id = 'd0000000-0000-0000-0000-000000000001'),
  0::bigint, 'task assignments are removed');
select is((select body from public.project_task_comments where task_id = 'd3000000-0000-0000-0000-000000000001'),
  'Comentário preservado', 'shared history stays attached to the task');
select ok((select ended_at is not null from public.project_task_time_entries where task_id = 'd3000000-0000-0000-0000-000000000001'),
  'the running timer is closed and retained');
select is((select status from public.equipment_bookings where id = 'd6000000-0000-0000-0000-000000000001'),
  'cancelled'::public.booking_status, 'the upcoming booking is cancelled');
select is((select status from public.equipment_bookings where id = 'd6000000-0000-0000-0000-000000000002'),
  'approved'::public.booking_status, 'the past booking remains in the history');
set local role authenticated;
select is((select count(*) from public.projects where id = 'd2000000-0000-0000-0000-000000000001'),
  0::bigint, 'a stale access token cannot read the shared project');
reset role;

select is(public.claim_account_deletion('d0000000-0000-0000-0000-000000000001'),
  'd0000000-0000-0000-0000-000000000001'::uuid, 'the worker claims the account');
select is(public.claim_account_deletion('d0000000-0000-0000-0000-000000000001'),
  null::uuid, 'a second worker cannot claim an active job');
update private.account_deletion_jobs set retry_at = now() - interval '1 second'
  where user_id = 'd0000000-0000-0000-0000-000000000001';
select is(public.claim_account_deletion('d0000000-0000-0000-0000-000000000001'),
  'd0000000-0000-0000-0000-000000000001'::uuid, 'an interrupted job can be retried');
select lives_ok($$ delete from auth.users where id = 'd0000000-0000-0000-0000-000000000001' $$,
  'the Auth identity can be deleted while history is retained');
select public.finish_account_deletion('d0000000-0000-0000-0000-000000000001');
select is((select count(*) from private.account_deletion_jobs where user_id = 'd0000000-0000-0000-0000-000000000001'),
  0::bigint, 'a finished job retains no personal data');

select * from finish();
rollback;
