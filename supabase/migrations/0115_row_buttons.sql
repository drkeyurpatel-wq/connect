-- The patient page and the list of surgery patients know which record a task is about, so their button opens the right screen.
-- Touches nothing in public.
-- Rollback: put back patient_page and surgery_board from 0111 and 0112 (create or replace).
do $$ declare v text; r record; begin
  for r in select * from (values
    ('crm_private.patient_page(uuid)', '''task_code'', i.task_code, ''due_at''', '''task_code'', i.task_code, ''task_subject'', (select t.subject_id from crm.task t where t.id = i.task_id), ''due_at'''),
    ('crm_private.surgery_board(uuid, text)', '''code'', h.code, ''desk''', '''code'', h.code, ''subject_id'', h.subject_id, ''desk'''),
    ('crm_private.surgery_board(uuid, text)', 'select t.id, tt.code, r.name as desk', 'select t.id, t.subject_id, tt.code, r.name as desk')) as x(f, a, b) loop
    v := pg_get_functiondef(r.f::regprocedure);
    if position(r.a in v) = 0 then raise exception '% has changed: %', r.f, r.a; end if;
    execute replace(v, r.a, r.b);
  end loop;
end $$;
