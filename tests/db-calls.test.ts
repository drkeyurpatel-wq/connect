/**
 * Call records and the call team (0184): who reads which call, who may score, which call comes next, and what the team's numbers say.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { pointsOf } from '../src/lib/call-page';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const as = (n: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where mobile = '+9190000000${n}'), 'role', 'authenticated')::text, true) is null; set local role authenticated;`;
const tx = (...sql: string[]) => { try { return execFileSync('psql', [DB, '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', `begin; ${sql.join(' ')} rollback;`], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n').filter((l) => l !== 'f' && l !== ''); } catch (e) { return ['ERROR ' + ((e as { stderr: Buffer }).stderr.toString().split('\n').find((l) => l.includes('ERROR')) ?? '').replace(/^.*ERROR:\s*/, '')]; } };
/** One answered call of the call-centre login, and one of a colleague, both without a score. */
const TWO = `create temporary table t_c as select (select c.id from crm.call c join crm.staff s on s.id = c.staff_id and s.mobile = '+919000000095' where c.status = 'answered' and c.deleted_at is null and c.centre_id = '${SHILAJ}' and not exists (select 1 from crm.call_score x where x.call_id = c.id) order by c.started_at desc limit 1) as mine,
  (select c.id from crm.call c join crm.staff s on s.id = c.staff_id and s.mobile <> '+919000000095' where c.status = 'answered' and c.deleted_at is null and c.centre_id = '${SHILAJ}' and c.lead_id is null and not exists (select 1 from crm.call_score x where x.call_id = c.id) order by c.started_at desc limit 1) as other; grant select on t_c to authenticated;`;
const all = (level: string) => `(select jsonb_object_agg(i.code, jsonb_build_object('level', '${level}')) from crm.call_scorecard_item i join crm.call_scorecard s on s.id = i.scorecard_id and s.status = 'active' where i.kind = 'criterion' and i.deleted_at is null)`;
const page = (which: string) => `select coalesce((select (j ->> 'own') || '|' || (j ->> 'can_score') || '|' || (j ->> 'can_upload') || '|' || (j ->> 'next' is not null) from (select crm.call_page((select ${which} from t_c)) j) x where j is not null), 'nothing');`;

describe.skipIf(!DB)('one call', () => {
  it('its own caller reads it and cannot score it; a colleague gets nothing; the head may score', () => {
    expect(tx(TWO, as('95'), page('mine'), page('other'), as('62'), page('mine'), page('other'))).toEqual(['true|false|false|false', 'nothing', 'false|true|true|true', 'false|true|true|true']);
    for (const n of ['74', '91', '65']) expect(tx(TWO, as(n), page('other')), n).toEqual(['nothing']);
  });
  it('reading is written down', () => {
    expect(tx(TWO, `create temporary table t_n as select count(*) as n from crm.audit_log where table_name = 'call'; grant select on t_n to authenticated;`, as('62'), page('mine'), `reset role; select count(*) - (select n from t_n) from crm.audit_log where table_name = 'call';`)[1]).toBe('1');
  });
  it('a score: all lines are needed, half marks are rounded the same way on the screen, a critical mistake makes it 0', () => {
    const save = (scores: string, critical = '{}') => `select crm.call_score_save((select mine from t_c), ${scores}, '${critical}', 'Offer a day') is not null;`; const total = `select total || '|' || points || '|' || critical_fail from crm.call_score where call_id = (select mine from t_c) and is_current and deleted_at is null;`;
    expect(tx(TWO, as('62'), save(`'{}'::jsonb`))[0]).toContain('Mark every line'); expect(tx(TWO, as('62'), save(all('yes')), total)[1]).toBe('100|100|false');
    const weights = tx(`select string_agg(i.weight::text, ',') from crm.call_scorecard_item i join crm.call_scorecard s on s.id = i.scorecard_id and s.status = 'active' where i.kind = 'criterion' and i.deleted_at is null;`)[0].split(',').map(Number); const half = weights.reduce((n, w) => n + pointsOf('partly', w), 0);
    expect(tx(TWO, as('62'), save(all('partly')), total)[1]).toBe(`${half}|${half}|false`); expect(tx(TWO, as('62'), save(all('yes'), '{rude}'), total)[1]).toBe('0|100|true');
    expect(tx(TWO, as('95'), save(all('yes')))[0]).toMatch(/not allowed/);
  });
  it('the next call to hear is of whoever was heard least, never your own, and never the one on the screen', () => {
    const out = tx(as('62'), `create temporary table t_x as select crm.call_page(c.id) -> 'next' as j, c.id from crm.call c where c.centre_id = '${SHILAJ}' and c.status = 'answered' and c.deleted_at is null and c.duration_seconds > 30 order by c.started_at desc limit 1; reset role;
      select (j ->> 'id' <> id::text) || '|' || ((j ->> 'heard')::int = (select min(n) from (select count(s.id) as n from crm.call c left join crm.call_score s on s.call_id = c.id and s.is_current and s.deleted_at is null where c.centre_id = '${SHILAJ}' and c.status = 'answered' and c.deleted_at is null and c.duration_seconds >= 30 and c.started_at > now() - interval '30 days' and c.staff_id is not null and c.staff_id <> (select id from crm.staff where mobile = '+919000000062') group by c.staff_id having count(*) > count(s.id)) z)) from t_x;`);
    expect(out).toEqual(['true|true']);
  });
});

describe.skipIf(!DB)('the call team', () => {
  const team = (n: string) => `${as(n)} create temporary table t_t${n} as select crm.call_team((current_date - 27), current_date, null) as j; reset role;`; const today = `(now() at time zone 'Asia/Kolkata')::date`;
  it('the head sees everybody of the hospital by name, an agent only herself, the gate nothing', () => {
    expect(tx(team('62'), `select (j ->> 'all') || '|' || (jsonb_array_length(j -> 'people') > 3) || '|' || (select count(*) from jsonb_array_elements(j -> 'people') x where x ->> 'name' is null) from t_t62;`)).toEqual(['true|true|0']);
    expect(tx(team('95'), `select (j ->> 'all') || '|' || jsonb_array_length(j -> 'people') || '|' || (j -> 'people' -> 0 ->> 'id' = (select id::text from crm.staff where mobile = '+919000000095')) || '|' || coalesce(j ->> 'next', '-') from t_t95;`)).toEqual(['false|1|true|-']); expect(tx(team('74'), `select coalesce(j::text, 'nothing') from t_t74;`)).toEqual(['nothing']);
  });
  it('counts what the call log holds, and the days add up to the same', () => {
    const out = tx(as('62'), `create temporary table t_z as select crm.call_team(${today} - 6, ${today}, '${SHILAJ}') as j; reset role; select (select sum((x ->> 'spoke')::int) from jsonb_array_elements(j -> 'people') x) = (select count(*) from crm.call c where c.centre_id = '${SHILAJ}' and c.status = 'answered' and c.staff_id is not null and c.deleted_at is null and (c.started_at at time zone 'Asia/Kolkata')::date between ${today} - 6 and ${today} and not exists (select 1 from crm.lead l where l.id = c.lead_id and l.is_training)),
      (select sum((x ->> 1)::int) from jsonb_array_elements(j -> 'days') x) = (select sum((x ->> 'spoke')::int) from jsonb_array_elements(j -> 'people') x), jsonb_array_length(j -> 'days') from t_z;`);
    expect(out).toEqual(['t|t|7']);
  });
  it('the head of the call centre reads the names on the old cards too', () => { expect(tx(as('62'), `select count(*) > 3, count(*) filter (where staff_name is null) from crm.call_agent_cards(current_date - 27, current_date, null);`)).toEqual(['t|0']); });
});
