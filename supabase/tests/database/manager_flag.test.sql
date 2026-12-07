begin;

create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
) values
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000801', 'authenticated', 'authenticated', 'mgr-coord@example.com', '', now(), '{}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000802', 'authenticated', 'authenticated', 'mgr@example.com', '', now(), '{}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000803', 'authenticated', 'authenticated', 'mgr-researcher@example.com', '', now(), '{}', '{}', now(), now(), '', '', '', '');

insert into public.profiles (id, full_name, email, role, is_manager, requires_booking_approval) values
  ('00000000-0000-0000-0000-000000000801', 'Coord', 'mgr-coord@example.com', 'coordinator', false, false),
  ('00000000-0000-0000-0000-000000000802', 'Gestao', 'mgr@example.com', 'researcher', true, false),
  ('00000000-0000-0000-0000-000000000803', 'Pesquisa', 'mgr-researcher@example.com', 'researcher', false, false);

insert into public.projects (id, name, created_by) values
  ('00000000-0000-0000-0000-0000000008a1', 'pgtap gestao alheio', '00000000-0000-0000-0000-000000000801');

insert into public.purchase_requests (id, requested_by, item, estimated_amount, funding_category) values
  ('00000000-0000-0000-0000-0000000008b1', '00000000-0000-0000-0000-000000000803', 'pgtap peça', 10, 'custeio');

set local role authenticated;

-- Pesquisador sem a marcação: nada muda.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000803","role":"authenticated"}', true);
select throws_ok($$ insert into public.materials (name) values ('pgtap material negado') $$, '42501', null, 'a researcher cannot add stock materials');
select is((select count(*) from public.projects where id = '00000000-0000-0000-0000-0000000008a1'), 0::bigint, 'a researcher does not see other projects');
select throws_ok($$ select public.replace_project_members('00000000-0000-0000-0000-0000000008a1', '{}') $$, 'P0001', 'coordinator_required', 'a researcher cannot edit members');
update public.profiles set is_manager = true where id = '00000000-0000-0000-0000-000000000803';
select is((select is_manager from public.profiles where id = '00000000-0000-0000-0000-000000000803'), false, 'nobody marks themselves as manager');

-- Coordenação decide a compra.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000802","role":"authenticated"}', true);
select throws_ok($$ select public.set_purchase_status('00000000-0000-0000-0000-0000000008b1', 'approved') $$, 'P0001', 'coordinator_required', 'a manager cannot approve a purchase');
select throws_ok($$ select public.set_purchase_status('00000000-0000-0000-0000-0000000008b1', 'rejected') $$, 'P0001', 'coordinator_required', 'a manager cannot reject a purchase');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000801","role":"authenticated"}', true);
select lives_ok($$ select public.set_purchase_status('00000000-0000-0000-0000-0000000008b1', 'approved') $$, 'the coordinator approves');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000802","role":"authenticated"}', true);
select throws_ok($$ select public.set_purchase_status('00000000-0000-0000-0000-0000000008b1', 'requested') $$, 'P0001', 'coordinator_required', 'a manager cannot undo the approval');
select lives_ok($$ select public.set_purchase_status('00000000-0000-0000-0000-0000000008b1', 'purchased', null, 9) $$, 'a manager marks it purchased');
select lives_ok($$ select public.set_purchase_status('00000000-0000-0000-0000-0000000008b1', 'delivered') $$, 'a manager marks it delivered');
select lives_ok($$ select public.set_purchase_status('00000000-0000-0000-0000-0000000008b1', 'purchased') $$, 'a manager undoes the delivery');

select lives_ok($$ insert into public.materials (name) values ('pgtap material gestao') $$, 'a manager adds stock materials');
select lives_ok($$ insert into public.projects (id, name, created_by) values ('00000000-0000-0000-0000-0000000008a2', 'pgtap gestao novo', auth.uid()) $$, 'a manager creates a project');
select is((select count(*) from public.projects where id = '00000000-0000-0000-0000-0000000008a1'), 1::bigint, 'a manager sees every project');
select lives_ok($$ select public.replace_project_members('00000000-0000-0000-0000-0000000008a1', array['00000000-0000-0000-0000-000000000803'::uuid]) $$, 'a manager edits members');
select lives_ok($$ select public.replace_project_funding('00000000-0000-0000-0000-0000000008a1', '[]') $$, 'a manager edits funding');
select throws_ok($$ delete from public.projects where id = '00000000-0000-0000-0000-0000000008a2' $$, '42501', null, 'a manager cannot delete a project');

update public.profiles set role = 'coordinator' where id = '00000000-0000-0000-0000-000000000802';
select is((select role::text from public.profiles where id = '00000000-0000-0000-0000-000000000802'), 'researcher', 'a manager cannot become coordinator');
update public.profiles set is_maintainer = true where id = '00000000-0000-0000-0000-000000000802';
select is((select is_maintainer from public.profiles where id = '00000000-0000-0000-0000-000000000802'), false, 'a manager cannot grant flags');
select throws_ok($$ select public.update_lab_settings('x', 'x', 'America/Sao_Paulo', 'x@example.com') $$, null, null, 'a manager cannot change lab settings');

-- Perfil inativo com a marcação não vale.
reset role;
update public.profiles set is_active = false where id = '00000000-0000-0000-0000-000000000802';
set local role authenticated;
select throws_ok($$ insert into public.materials (name) values ('pgtap inativo') $$, '42501', null, 'an inactive manager can do nothing');

select * from finish();
rollback;
