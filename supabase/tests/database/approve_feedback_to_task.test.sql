begin;

create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values
    ('a0000000-0000-0000-0000-000000000001', 'feedback-coordinator@example.com'),
    ('a0000000-0000-0000-0000-000000000002', 'feedback-researcher@example.com'),
    ('a0000000-0000-0000-0000-000000000003', 'feedback-inactive@example.com');

insert into public.profiles (id, full_name, email, role, is_active) values
    ('a0000000-0000-0000-0000-000000000001', 'Coordenador', 'feedback-coordinator@example.com', 'coordinator', true),
    ('a0000000-0000-0000-0000-000000000002', 'Pesquisador', 'feedback-researcher@example.com', 'researcher', true),
    ('a0000000-0000-0000-0000-000000000003', 'Inativo', 'feedback-inactive@example.com', 'coordinator', false);

update public.projects set name = name || ' ' || id where lower(btrim(name)) = 'lab manager';

insert into public.feedback_reports (id, kind, message, status, page_path, photo_paths, user_agent, coordinator_note, created_by) values
    ('b0000000-0000-0000-0000-000000000001', 'suggestion', E'Melhorar reservas\ncom filtros', 'planned', '/reservas', array['privada.jpg'], 'navegador', 'nota privada', 'a0000000-0000-0000-0000-000000000002'),
    ('b0000000-0000-0000-0000-000000000002', 'bug', 'Falha no filtro', 'new', null, '{}', null, null, 'a0000000-0000-0000-0000-000000000002'),
    ('b0000000-0000-0000-0000-000000000003', 'other', 'Uma pergunta', 'new', null, '{}', null, null, 'a0000000-0000-0000-0000-000000000002'),
    ('b0000000-0000-0000-0000-000000000004', 'bug', 'Erro encerrado', 'done', null, '{}', null, null, 'a0000000-0000-0000-0000-000000000002');

set local role anon;
select throws_ok(
    $$ select public.approve_feedback_to_task('b0000000-0000-0000-0000-000000000002', 'Erro') $$,
    '42501', null, 'an anonymous user cannot execute approval'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000002"}', true);
select throws_ok(
    $$ select public.approve_feedback_to_task('b0000000-0000-0000-0000-000000000002', 'Erro') $$,
    '42501', 'feedback_approval_forbidden', 'a researcher cannot approve their own feedback'
);
select throws_ok(
    $$ insert into public.feedback_reports (kind, message, task_id) values ('bug', 'Vínculo forjado', null) $$,
    '42501', null, 'an author cannot write task_id when sending feedback'
);

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000003"}', true);
select throws_ok(
    $$ select public.approve_feedback_to_task('b0000000-0000-0000-0000-000000000002', 'Erro') $$,
    '42501', 'feedback_approval_forbidden', 'an inactive coordinator cannot approve feedback'
);

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000001"}', true);
select throws_ok(
    $$ update public.feedback_reports set task_id = null where id = 'b0000000-0000-0000-0000-000000000002' $$,
    '42501', null, 'a coordinator cannot update task_id directly'
);
select throws_ok(
    $$ select public.approve_feedback_to_task('b0000000-0000-0000-0000-000000000002', 'Erro', 'Nota que não deve ser gravada') $$,
    'P0001', 'feedback_approval_project_missing', 'approval requires the Lab Manager project'
);
select results_eq(
    $$ select status, task_id, coordinator_note from public.feedback_reports where id = 'b0000000-0000-0000-0000-000000000002' $$,
    $$ values ('new'::public.feedback_status, null::uuid, null::text) $$,
    'an unsuccessful approval leaves status, link and note intact'
);

insert into public.projects (id, name) values ('c0000000-0000-0000-0000-000000000001', 'Lab Manager');

select throws_ok(
    $$ select public.approve_feedback_to_task('b0000000-0000-0000-0000-000000000003', 'Pergunta') $$,
    'P0001', 'feedback_approval_ineligible', 'other feedback cannot be promoted'
);
select throws_ok(
    $$ select public.approve_feedback_to_task('b0000000-0000-0000-0000-000000000004', 'Encerrado') $$,
    'P0001', 'feedback_approval_ineligible', 'completed feedback cannot be promoted'
);
select throws_ok(
    $$ select public.approve_feedback_to_task('b0000000-0000-0000-0000-000000000002', E' \t\n') $$,
    '22023', 'feedback_approval_title_required', 'feedback approval needs a nonblank title'
);
select ok(
    public.approve_feedback_to_task('b0000000-0000-0000-0000-000000000001', '  Filtrar reservas  ') is not null,
    'a coordinator can approve suggestions already marked planned'
);
select results_eq(
    $$ select t.title, t.description, t.status, t.created_by, f.coordinator_note, f.photo_paths
       from public.feedback_reports f join public.project_tasks t on t.id = f.task_id
       where f.id = 'b0000000-0000-0000-0000-000000000001' $$,
    $$ values ('Filtrar reservas'::text, E'Melhorar reservas\ncom filtros'::text, 'todo'::public.task_status,
         'a0000000-0000-0000-0000-000000000001'::uuid, 'nota privada'::text, array['privada.jpg']::text[]) $$,
    'the task gets the edited title and original message and the feedback retains its private fields'
);
select ok(
    public.approve_feedback_to_task('b0000000-0000-0000-0000-000000000002', 'Corrigir filtro', '  Nota atualizada  ') is not null,
    'a coordinator can approve a bug'
);
select is(
    (select coordinator_note from public.feedback_reports where id = 'b0000000-0000-0000-0000-000000000002'),
    'Nota atualizada', 'approval saves the note edited in the same form'
);
select is(
    public.approve_feedback_to_task('b0000000-0000-0000-0000-000000000002', 'Título ignorado'),
    (select task_id from public.feedback_reports where id = 'b0000000-0000-0000-0000-000000000002'),
    'a retry returns the existing task'
);
select results_eq(
    $$ select f.status, t.title, t.project_id, (select count(*) from public.project_tasks where project_id = t.project_id)
       from public.feedback_reports f join public.project_tasks t on t.id = f.task_id
       where f.id = 'b0000000-0000-0000-0000-000000000002' $$,
    $$ values ('planned'::public.feedback_status, 'Corrigir filtro'::text, 'c0000000-0000-0000-0000-000000000001'::uuid, 2::bigint) $$,
    'the bug is planned with its single task in Lab Manager'
);
select is(
    public.approve_feedback_to_task('b0000000-0000-0000-0000-000000000002', 'Título ignorado', ''),
    (select task_id from public.feedback_reports where id = 'b0000000-0000-0000-0000-000000000002'),
    'retrying the approval form with a cleared note keeps the same task'
);

delete from public.project_tasks where title = 'Corrigir filtro' and project_id = 'c0000000-0000-0000-0000-000000000001';
select results_eq(
    $$ select status, task_id, coordinator_note from public.feedback_reports where id = 'b0000000-0000-0000-0000-000000000002' $$,
    $$ values ('planned'::public.feedback_status, null::uuid, null::text) $$,
    'a cleared note stays null and deleting the task preserves feedback status'
);

select * from finish();
rollback;
