begin;

create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
    ('c0000000-0000-0000-0000-000000000001', 'kind-coordinator@example.com'),
    ('c0000000-0000-0000-0000-000000000002', 'kind-researcher@example.com');

insert into public.profiles (id, full_name, email, role, is_active) values
    ('c0000000-0000-0000-0000-000000000001', 'Coordenador', 'kind-coordinator@example.com', 'coordinator', true),
    ('c0000000-0000-0000-0000-000000000002', 'Pesquisador', 'kind-researcher@example.com', 'researcher', true);

insert into public.projects (id, name, status, kind, created_by) values
    ('d0000000-0000-0000-0000-000000000001', 'Projeto de ensino do teste', 'active', 'teaching', 'c0000000-0000-0000-0000-000000000001'),
    ('d0000000-0000-0000-0000-000000000002', 'Projeto sem tipo do teste', 'archived', null, 'c0000000-0000-0000-0000-000000000001');

select throws_ok(
    $$ insert into public.projects (name, kind, created_by) values ('Tipo inválido', 'invalido', 'c0000000-0000-0000-0000-000000000001') $$,
    '22P02', null, 'project kind only accepts research, teaching or extension'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000002"}', true);

select is(
    (select kind::text from public.list_project_directory('d0000000-0000-0000-0000-000000000001')),
    'teaching', 'the project directory returns the kind'
);
select is(
    (select kind::text from public.list_project_directory('d0000000-0000-0000-0000-000000000002')),
    null, 'projects without a kind stay null'
);

select lives_ok(
    $$ select * from public.replace_profile_funding_grants('c0000000-0000-0000-0000-000000000002', '[{"agency":"cnpq","weekly_hours":10,"monthly_value":700,"suggested_project_name":"  Robô seguidor  "}]'::jsonb) $$,
    'a grant can be saved with a suggested project and no project id'
);
reset role;
select is(
    (select suggested_project_name from public.profile_funding_grants where profile_id = 'c0000000-0000-0000-0000-000000000002'),
    'Robô seguidor', 'the suggested project name is trimmed and stored'
);
set local role authenticated;
select lives_ok(
    $$ select * from public.replace_profile_funding_grants('c0000000-0000-0000-0000-000000000002', '[{"agency":"cnpq","project_id":"d0000000-0000-0000-0000-000000000001","suggested_project_name":"Ignorado"}]'::jsonb) $$,
    'a grant with a registered project can be saved'
);
reset role;
select is(
    (select suggested_project_name from public.profile_funding_grants where profile_id = 'c0000000-0000-0000-0000-000000000002'),
    null, 'the suggestion is dropped when a registered project is chosen'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000002"}', true);
select lives_ok(
    $$ select suggested_project_name from public.profile_funding_grants $$,
    'authenticated users can read the suggested project name column'
);

select * from finish();
rollback;
