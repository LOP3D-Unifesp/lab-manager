begin;

create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
    ('e0000000-0000-0000-0000-000000000001', 'cat-coordinator@example.com'),
    ('e0000000-0000-0000-0000-000000000002', 'cat-researcher@example.com'),
    ('e0000000-0000-0000-0000-000000000003', 'cat-other@example.com');

insert into public.profiles (id, full_name, email, role, is_active) values
    ('e0000000-0000-0000-0000-000000000001', 'Coordenador', 'cat-coordinator@example.com', 'coordinator', true),
    ('e0000000-0000-0000-0000-000000000002', 'Pesquisador', 'cat-researcher@example.com', 'researcher', true),
    ('e0000000-0000-0000-0000-000000000003', 'Outra pessoa', 'cat-other@example.com', 'researcher', true);

insert into public.projects (id, name, status, created_by) values
    ('f0000000-0000-0000-0000-000000000001', 'Projeto que já existe', 'active', 'e0000000-0000-0000-0000-000000000001');
insert into public.skills (id, name) values ('f0000000-0000-0000-0000-000000000002', 'Soldagem existente');

set local role anon;
select throws_ok(
    $$ select public.create_catalog_suggestion('project', 'Anônimo') $$,
    '42501', null, 'anonymous users cannot suggest'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e0000000-0000-0000-0000-000000000002"}', true);

select throws_ok(
    $$ select public.create_catalog_suggestion('project', 'projeto QUE já existe') $$,
    'P0001', 'project_exists', 'a project that already exists cannot be suggested'
);
select throws_ok(
    $$ select public.create_catalog_suggestion('skill', 'Soldagem Existente') $$,
    'P0001', 'skill_exists', 'a skill that already exists cannot be suggested'
);
select throws_ok(
    $$ select public.create_catalog_suggestion('project', '   ') $$,
    'P0001', 'invalid_suggestion', 'a blank name is rejected'
);
select lives_ok(
    $$ select public.create_catalog_suggestion('project', 'Robô seguidor', 'Disciplina de eletrônica', 'teaching', '2027-02-01', '2027-06-30') $$,
    'a researcher suggests a project'
);
select is(
    (select count(*)::int from (
        select public.create_catalog_suggestion('project', 'robô SEGUIDOR') as id
        union select id from public.catalog_suggestions) s),
    1, 'suggesting the same pending name again does not duplicate'
);
select throws_ok(
    $$ select public.resolve_catalog_suggestion((select id from public.catalog_suggestions limit 1), 'dismissed') $$,
    'P0001', 'catalog_suggestion_forbidden', 'a researcher cannot resolve suggestions'
);
select throws_ok(
    $$ insert into public.catalog_suggestions (kind, name) values ('project', 'Direto') $$,
    '42501', null, 'suggestions can only be written through the RPC'
);

-- Uma bolsa com o projeto digitado em "Outro".
reset role;
insert into public.profile_funding_grants (profile_id, agency, weekly_hours, monthly_value, suggested_project_name)
values ('e0000000-0000-0000-0000-000000000002', 'cnpq', 10, 700, 'Robô seguidor');
insert into public.projects (id, name, status, kind, created_by)
values ('f0000000-0000-0000-0000-000000000003', 'Robô seguidor', 'active', 'teaching', 'e0000000-0000-0000-0000-000000000001');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e0000000-0000-0000-0000-000000000003"}', true);
select is((select count(*)::int from public.catalog_suggestions), 0, 'other people do not see someone else''s suggestion');

select set_config('request.jwt.claims', '{"sub":"e0000000-0000-0000-0000-000000000001"}', true);
select is((select count(*)::int from public.catalog_suggestions), 1, 'coordinators see all suggestions');
select lives_ok(
    $$ select public.resolve_catalog_suggestion((select id from public.catalog_suggestions limit 1), 'approved', 'f0000000-0000-0000-0000-000000000003') $$,
    'a coordinator approves with the created project'
);
select throws_ok(
    $$ select public.resolve_catalog_suggestion((select id from public.catalog_suggestions limit 1), 'dismissed') $$,
    'P0001', 'suggestion_not_pending', 'a resolved suggestion cannot be resolved again'
);

reset role;
select is(
    (select project_id::text from public.profile_funding_grants where profile_id = 'e0000000-0000-0000-0000-000000000002'),
    'f0000000-0000-0000-0000-000000000003', 'the author''s grant now points to the created project'
);
select ok(
    exists (select 1 from public.project_members where project_id = 'f0000000-0000-0000-0000-000000000003' and profile_id = 'e0000000-0000-0000-0000-000000000002'),
    'the author joins the created project'
);

select * from finish();
rollback;
