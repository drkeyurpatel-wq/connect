-- 0178: the command centre on the first day.
--   Before the first nightly count (crm.line_day is empty) or with nothing open, three parts of the command centre were null instead of empty, and the
--   whole page failed. The same after a night in which the count did not run for long enough.
-- Touches nothing in public.
-- Rollback: apply the function text of 0164 again (harmless either way).
select crm_private.put_in('crm_private.command(uuid)', '''prepared'', coalesce(', array[
'''prepared'', (select jsonb_object_agg(z.agent, z.n) from (select m.agent, count(*) as n from crm_private.ai_mine(p_centre) m group by 1) z),', '''prepared'', coalesce((select jsonb_object_agg(z.agent, z.n) from (select m.agent, count(*) as n from crm_private.ai_mine(p_centre) m group by 1) z), ''{}''::jsonb),',
'''stops'', (select jsonb_object_agg(z.stop, jsonb_build_object(''n'', z.n, ''late'', z.late)) from (select l.stop, count(*) as n, count(*) filter (where l.is_late) as late from l group by 1) z),', '''stops'', coalesce((select jsonb_object_agg(z.stop, jsonb_build_object(''n'', z.n, ''late'', z.late)) from (select l.stop, count(*) as n, count(*) filter (where l.is_late) as late from l group by 1) z), ''{}''::jsonb),',
'''lost'', (select jsonb_object_agg(z.stop, z.pc) from (select ld.stop,', '''lost'', coalesce((select jsonb_object_agg(z.stop, z.pc) from (select ld.stop,',
'as pc from ld where ld.day > d0 - 30 group by 1) z),', 'as pc from ld where ld.day > d0 - 30 group by 1) z), ''{}''::jsonb),']);
