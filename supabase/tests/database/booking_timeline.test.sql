begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values
  ('91000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'timeline1@example.com', crypt('password', gen_salt('bf')), now(), '{}', '{}', now(), now(), '', '', '', ''),
  ('91000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'timeline2@example.com', crypt('password', gen_salt('bf')), now(), '{}', '{}', now(), now(), '', '', '', '');
insert into public.profiles (id, full_name, email, role, is_active, requires_booking_approval) values
  ('91000000-0000-0000-0000-000000000001', 'Timeline One', 'timeline1@example.com', 'researcher', true, false),
  ('91000000-0000-0000-0000-000000000002', 'Timeline Two', 'timeline2@example.com', 'coordinator', true, false);
insert into public.projects (id, name, created_by) values
  ('92000000-0000-0000-0000-000000000001', 'Timeline project', '91000000-0000-0000-0000-000000000001');
insert into public.project_members (project_id, profile_id) values
  ('92000000-0000-0000-0000-000000000001', '91000000-0000-0000-0000-000000000001');
insert into public.equipment (id, name, status, type_id) values
  ('93000000-0000-0000-0000-000000000001', 'Timeline printer', 'active', (select id from public.equipment_types where name = 'Impressora 3D'));
insert into public.materials (id, name) values ('94000000-0000-0000-0000-000000000001', 'Timeline PLA');
insert into public.equipment_materials (equipment_id, material_id) values
  ('93000000-0000-0000-0000-000000000001', '94000000-0000-0000-0000-000000000001');
insert into public.equipment_bookings (id, equipment_id, profile_id, project_id, project_name, material_id,
  starts_at, ends_at, estimated_duration_minutes, print_minutes, setup_minutes, buffer_minutes, cooldown_minutes, status)
values
  ('95000000-0000-0000-0000-000000000001', '93000000-0000-0000-0000-000000000001', '91000000-0000-0000-0000-000000000001', '92000000-0000-0000-0000-000000000001', 'Timeline project', '94000000-0000-0000-0000-000000000001',
    now() + interval '1 day', now() + interval '1 day 1 hour', 60, 45, 15, 0, 0, 'approved'),
  ('95000000-0000-0000-0000-000000000002', '93000000-0000-0000-0000-000000000001', '91000000-0000-0000-0000-000000000002', '92000000-0000-0000-0000-000000000001', 'Timeline project', '94000000-0000-0000-0000-000000000001',
    now() + interval '1 day 3 hours', now() + interval '1 day 4 hours', 60, 45, 15, 0, 0, 'approved');

select lives_ok($$ select private.check_booking_duration(15, true, 10, 0, 0, 0) $$, 'new print booking accepts 15 minutes');
select lives_ok($$ select private.check_booking_duration(15, false, null, null, null, null) $$, 'new equipment booking accepts 15 minutes');
set local role authenticated;
select set_config('request.jwt.claim.sub', '91000000-0000-0000-0000-000000000001', true);
select lives_ok($$ select public.move_booking_on_timeline(id, equipment_id, starts_at, 90, updated_at) from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001' $$, 'owner can extend');
select is((select duration_adjustment_minutes from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001'), 30, 'adjustment recorded');
select is((select print_minutes from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001'), 45, 'print duration retained');
select lives_ok($$ select public.move_booking_on_timeline(id, equipment_id, starts_at, 75, updated_at) from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001' $$, 'quarter-hour adjustment accepted');
select is((select duration_adjustment_minutes from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001'), 15, 'quarter-hour recorded');
select lives_ok($$ select public.move_booking_on_timeline(id, equipment_id, starts_at, 15, updated_at) from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001' $$, '15-minute booking accepted');
select throws_ok($$ select public.move_booking_on_timeline(id, equipment_id, starts_at, 0, updated_at) from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001' $$, 'P0001', 'invalid_duration', 'duration below 15 minutes rejected');
select lives_ok($$ select public.move_booking_on_timeline(id, equipment_id, starts_at, 30, updated_at) from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001' $$, 'owner can shorten');
select is((select duration_adjustment_minutes from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001'), -30, 'negative adjustment recorded');
select throws_ok($$ select public.move_booking_on_timeline(id, equipment_id, starts_at, 240, updated_at) from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001' $$, 'P0001', 'booking_conflict', 'conflict rejected');
select is((select duration_adjustment_minutes from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001'), -30, 'failed move rolled back');
select throws_ok($$ select public.move_booking_on_timeline(id, equipment_id, starts_at, 60, updated_at - interval '1 second') from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001' $$, 'P0001', 'booking_changed', 'stale edits rejected');
select throws_ok($$ select public.move_booking_on_timeline(id, equipment_id, starts_at, 60, updated_at) from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000002' $$, 'P0001', 'booking_forbidden', 'other user cannot edit');
select lives_ok($$ select public.update_booking(id, equipment_id, project_id, starts_at, 60, material_id, notes, spool_id, 75, 15, 0, 0, pickup_location) from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001' $$, 'editing planned times preserves adjustment');
select is((select duration_adjustment_minutes from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001'), -30, 'adjustment survives form edit');
reset role;
update public.equipment_bookings set status = 'in_progress', starts_at = now() - interval '30 minutes', ends_at = now() + interval '30 minutes' where id = '95000000-0000-0000-0000-000000000001';
set local role authenticated;
select lives_ok($$ select public.move_booking_on_timeline(id, equipment_id, starts_at, 90, updated_at) from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001' $$, 'in-progress booking can be extended');
select is((select print_minutes from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001'), 75, 'in-progress extension retains print duration');
reset role;
update public.profiles set requires_booking_approval = true where id = '91000000-0000-0000-0000-000000000001';
set local role authenticated;
select throws_ok($$ select public.move_booking_on_timeline(id, equipment_id, starts_at, 120, updated_at) from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001' $$, 'P0001', 'coordinator_required', 'approval required for extension');
select set_config('request.jwt.claim.sub', '91000000-0000-0000-0000-000000000002', true);
select lives_ok($$ select public.move_booking_on_timeline(id, equipment_id, starts_at, 120, updated_at) from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001' $$, 'coordinator can extend another user booking');
select is((select duration_adjustment_minutes from public.equipment_bookings where id = '95000000-0000-0000-0000-000000000001'), 30, 'extensions accumulate separately');
select * from finish();
rollback;
