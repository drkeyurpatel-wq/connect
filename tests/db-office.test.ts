/**
 * Who is on a list already, whose page a doctor may open, and how full the hospitals will be: the numbers and the rows behind them.
 * Needs the test copy (docs/LOCAL_TEST_COPY.md); skipped without it.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string) => execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).toString().trim();
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where mobile = '+9190000000${last2}'), 'role', 'authenticated')::text, true) is null; set local role authenticated;`;
const lines = (last2: string, ...sql: string[]) => run(`begin; ${as(last2)} ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const json = <T>(last2: string, sql: string) => JSON.parse(lines(last2, `select (${sql})::text;`)[0]) as T;

describe.skipIf(!DB)('somebody who is on the list already', () => {
  const pick = (where: string) => run(`select r.id || '|' || right(r.mobile, 10) || '|' || r.full_name from crm.referrer r where r.deleted_at is null and r.mobile is not null and ${where} and (select count(*) from crm.referrer o where o.mobile = r.mobile and o.deleted_at is null) = 1 order by r.id limit 1`).split('|');
  type Known = { id: string; same_number: boolean; same_name: boolean; centre_id: string }[];
  it('is found by number and by name, only at the hospitals of the reader', () => {
    const [id, mobile, name] = pick(`r.centre_id = '${SHILAJ}'`); const [far, farMobile] = pick(`r.centre_id <> '${SHILAJ}'`);
    const byNumber = json<Known>('93', `crm.network_like('referrer', null, '${mobile}')`); expect(byNumber.map((x) => [x.id, x.same_number])).toEqual([[id, true]]);
    expect(json<Known>('93', `crm.network_like('referrer', '${name.replace(/'/g, "''").replace(/^Dr /, '')}', null)`).find((x) => x.id === id)?.same_name).toBe(true);
    expect(json<Known>('93', `crm.network_like('referrer', null, '${farMobile}')`)).toEqual([]); expect(json<Known>('94', `crm.network_like('referrer', null, '${farMobile}')`).map((x) => x.id)).toEqual([far]);
    // The entry that is being changed is not compared with itself.
    expect(json<Known>('93', `crm.network_like('referrer', null, '${mobile}', '${id}')`)).toEqual([]);
  });
  it('tells nothing to a desk without the list', () => {
    const [, mobile] = pick(`r.centre_id = '${SHILAJ}'`); for (const desk of ['74', '61', '72']) expect(json<Known>(desk, `crm.network_like('referrer', null, '${mobile}')`)).toEqual([]);
  });
});

describe.skipIf(!DB)('what else is open for a patient', () => {
  it('leads a doctor to a page only where the page opens', () => {
    const doc = run(`select id from crm.consultant where staff_id = (select id from crm.staff where mobile = '+919000000092')`);
    const KINDS: Record<string, string> = { followup: 'followup_live', appointment: 'appointment', case: 'admission_case', stay: 'admission', theatre: 'ot_booking', opinion: 'second_opinion', opd: 'opd_visit' };
    // Patients of other doctors with something open. Each gets one old appointment with this doctor, so that they are patients of both (rolled back).
    const got = run(`begin;
      with p as (select l.person_id, min(a.id::text)::uuid as a from crm.line_row l join crm.appointment a on a.person_id = l.person_id and a.deleted_at is null and a.status in ('completed', 'cancelled', 'no_show')
          where l.open and l.centre_id = '${SHILAJ}' and l.consultant_id <> '${doc}' and l.kind in (${Object.keys(KINDS).map((k) => `'${k}'`).join(', ')}) group by 1 order by 1 limit 40),
        u as (update crm.appointment x set consultant_id = '${doc}' from p where x.id = p.a returning x.person_id)
      select set_config('t.people', string_agg(person_id::text, ','), true) is null from u; ${as('92')}
      select (o ->> 'kind') || '|' || (o ->> 'page') || '|' || case o ->> 'kind' ${Object.entries(KINDS).map(([k, t]) => `when '${k}' then exists (select 1 from crm.${t} r where r.id = (o ->> 'sid')::uuid)`).join(' ')} end
        from unnest(string_to_array(current_setting('t.people'), ',')) x(id), jsonb_array_elements(crm.patient_aside(x.id::uuid, '${SHILAJ}') -> 'open') o where o ->> 'kind' in (${Object.keys(KINDS).map((k) => `'${k}'`).join(', ')});
      rollback;`).split('\n').filter((l) => l.includes('|')).map((l) => l.split('|'));
    expect(got.length).toBeGreaterThan(20); expect(got.filter((r) => r[1] === 'false').length).toBeGreaterThan(5);
    expect(got.filter((r) => r[1] !== r[2])).toEqual([]);
  });
});

describe.skipIf(!DB)('beds in the next seven days', () => {
  type Day = { day: string; cap: number; stays: number; planned: number; usual: number; in: number; out: number }; type Week = { today: string; found: number; none: number; past: number; own: boolean; size: number; hospitals: { id: string; name: string; days: Day[] }[]; rows: { id: string; pid: string }[] };
  const week = (who: string, p: Record<string, string | number>) => json<Week>(who, `crm.bed_week('${JSON.stringify(p)}'::jsonb)`);
  it('opens exactly the patients of each number', () => {
    const w = week('94', {}); expect(w.hospitals).toHaveLength(6); expect(w.hospitals.every((h) => h.days.length === 7)).toBe(true);
    for (const h of w.hospitals.slice(0, 2)) for (const d of h.days.slice(0, 4)) { expect([h.name, d.day, 'in', week('94', { way: 'in', day: d.day, at: h.id }).found]).toEqual([h.name, d.day, 'in', d.in]); expect([h.name, d.day, 'out', week('94', { way: 'out', day: d.day, at: h.id }).found]).toEqual([h.name, d.day, 'out', d.out]); }
    const all = w.hospitals.reduce((n, h) => n + h.days[1].out, 0); expect(week('94', { way: 'out', day: w.hospitals[0].days[1].day }).found).toBe(all); expect(week('94', { way: 'none' }).found).toBe(w.none); expect(week('94', { way: 'past' }).found).toBe(w.past);
  });
  it('says the same as the command centre', () => {
    const w = week('93', {}); const c = json<{ beds: Day[] }>('93', 'crm.command(null)').beds; expect(w.hospitals).toHaveLength(1);
    expect(w.hospitals[0].days.map((d) => [d.day, d.cap, d.stays, d.planned, d.usual])).toEqual(c.map((d) => [d.day, d.cap, d.stays, d.planned, d.usual]));
  });
  it('shows a doctor the numbers of the hospital and only the own patients', () => {
    const doc = run(`select id from crm.consultant where staff_id = (select id from crm.staff where mobile = '+919000000092')`); const mine = week('92', { way: 'out' }); const all = week('93', { way: 'out' });
    expect(mine.own).toBe(true); expect(mine.hospitals[0].days).toEqual(all.hospitals[0].days); expect(mine.found).toBeLessThan(all.found);
    if (mine.rows.length > 0) expect(run(`select count(*) from crm.admission where id in (${mine.rows.map((r) => `'${r.id}'`).join(',')}) and consultant_id <> '${doc}'`)).toBe('0');
  });
  it('is closed to a desk that does not work with beds', () => { for (const desk of ['95', '66', '74']) expect(() => week(desk, {})).toThrow(/does not include beds/); });
});

describe.skipIf(!DB)('the command centre', () => {
  it('answers on the first day, before any day was counted', () => {
    const [n] = run(`begin; delete from crm.line_day; ${as('94')} select jsonb_array_length(crm.command(null) -> 'hospitals'); rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f'); expect(n).toBe('6');
  });
});

describe.skipIf(!DB)('the scoreboard', () => {
  type Board = { people: { id: string }[] }; const P = `jsonb_build_object('from', crm_private.today_ist() - 6, 'to', crm_private.today_ist())`;
  it('shows a desk its own work and the head of a hospital everybody there', () => {
    const me = run(`select id from crm.staff where mobile = '+919000000091'`); expect(json<Board>('91', `crm.scoreboard(${P})`).people.map((p) => p.id)).toEqual([me]);
    const all = json<Board>('93', `crm.scoreboard(${P})`).people; expect(all.length).toBeGreaterThan(10);
    expect(run(`select count(*) from crm.staff s where s.id in (${all.map((p) => `'${p.id}'`).join(',')}) and s.centre_id <> '${SHILAJ}' and not exists (select 1 from crm.staff_role r where r.staff_id = s.id and r.deleted_at is null and (r.centre_id is null or r.centre_id = '${SHILAJ}'))`)).toBe('0');
  });
});
