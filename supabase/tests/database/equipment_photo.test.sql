begin;

create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values
    ('a1000000-0000-0000-0000-000000000001', 'foto-coord@example.com'),
    ('a1000000-0000-0000-0000-000000000002', 'foto-pesq@example.com');
insert into public.profiles (id, full_name, email, role, is_active) values
    ('a1000000-0000-0000-0000-000000000001', 'Coord', 'foto-coord@example.com', 'coordinator', true),
    ('a1000000-0000-0000-0000-000000000002', 'Pesq', 'foto-pesq@example.com', 'researcher', true);

select ok(exists (select 1 from storage.buckets where id = 'equipment-photos' and public), 'equipment-photos is a public bucket');
select has_column('public', 'equipment', 'photo_url', 'equipment has photo_url');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000002"}', true);
select throws_ok(
    $$ insert into storage.objects (bucket_id, name, owner) values ('equipment-photos', 'x/y.jpg', 'a1000000-0000-0000-0000-000000000002') $$,
    '42501', null, 'a researcher cannot upload equipment photos'
);

select set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000001"}', true);
select lives_ok(
    $$ insert into storage.objects (bucket_id, name, owner) values ('equipment-photos', 'x/y.jpg', 'a1000000-0000-0000-0000-000000000001') $$,
    'a coordinator can upload equipment photos'
);
select lives_ok(
    $$ update public.equipment set photo_url = 'https://example.com/equipment-photos/x/y.jpg' where id = (select id from public.equipment limit 1) $$,
    'a coordinator can set the equipment photo'
);
select lives_ok($$ select photo_url from public.equipment $$, 'active users can read photo_url');

select * from finish();
rollback;
