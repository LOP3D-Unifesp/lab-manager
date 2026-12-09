begin;

create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values
    ('b1000000-0000-0000-0000-000000000001', 'man-coord@example.com'),
    ('b1000000-0000-0000-0000-000000000002', 'man-pesq@example.com');
insert into public.profiles (id, full_name, email, role, is_active) values
    ('b1000000-0000-0000-0000-000000000001', 'Coord', 'man-coord@example.com', 'coordinator', true),
    ('b1000000-0000-0000-0000-000000000002', 'Pesq', 'man-pesq@example.com', 'researcher', true);
insert into public.maintenance_blocks (id, equipment_id, created_by, starts_at, ends_at, reason)
select 'b2000000-0000-0000-0000-000000000001', e.id, 'b1000000-0000-0000-0000-000000000001', now() + interval '2 days', now() + interval '3 days', 'Troca de bico'
from public.equipment e limit 1;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-0000-0000-000000000002"}', true);
select throws_ok(
    $$ select public.delete_maintenance_block('b2000000-0000-0000-0000-000000000001') $$,
    'P0001', 'coordinator_required', 'a researcher cannot delete a maintenance block'
);
select throws_ok(
    $$ select public.update_maintenance_block('b2000000-0000-0000-0000-000000000001', now() + interval '2 days', now() + interval '4 days', 'Outro') $$,
    'P0001', 'coordinator_required', 'a researcher cannot edit a maintenance block'
);

select set_config('request.jwt.claims', '{"sub":"b1000000-0000-0000-0000-000000000001"}', true);
select lives_ok(
    $$ select public.update_maintenance_block('b2000000-0000-0000-0000-000000000001', now() + interval '2 days', now() + interval '4 days', 'Calibração') $$,
    'a coordinator can edit a maintenance block'
);
select lives_ok(
    $$ select public.delete_maintenance_block('b2000000-0000-0000-0000-000000000001') $$,
    'a coordinator can delete a maintenance block'
);
select is((select count(*) from public.maintenance_blocks where id = 'b2000000-0000-0000-0000-000000000001'), 0::bigint, 'the block is gone');

select * from finish();
rollback;
