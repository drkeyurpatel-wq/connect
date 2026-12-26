/**
 * The managers' screens count the same patients: cockpit, reports, doctors' table, huddle and command centre. And nobody sees more than the role allows.
 * Needs the test copy (docs/LOCAL_TEST_COPY.md); skipped without it.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string) => execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where mobile = '+9190000000${last2}'), 'role', 'authenticated')::text, true) is null; set local role authenticated;`;
const lines = (last2: string, ...sql: string[]) => run(`begin isolation level repeatable read; ${as(last2)} ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const refused = (last2: string, sql: string): string => { try { lines(last2, sql); return ''; } catch (e) { return String((e as { stderr?: Buffer }).stderr); } };
const D = 'crm_private.today_ist()'; const P = `jsonb_build_object('from', ${D} - 29, 'to', ${D})`; const args = (c = 'null') => `${D} - 29, ${D}, ${c}`;

describe.skipIf(!DB)('the cockpit', () => {
  for (const [who, where] of [['94', 'all hospitals'], ['93', 'one hospital']] as const) {
    it(`counts what the reports count: ${where}`, () => {
      const wrong = lines(who, `with c as (select crm.cockpit(${P}) -> 'all' -> 'now' as v), x(name, a, b) as (select k.name, (c.v ->> k.key)::numeric, k.n from c, lateral (values
        ('leads', 'enquiries', (select sum(leads) from crm.report_calls_summary(${args()}))), ('opd', 'OPD visits', (select sum(visits) from crm.report_opd(${args()}))), ('advised', 'advised', (select sum(advised) from crm.report_conversion(${args()}))),
        ('home', 'went home', (select sum(went_home) from crm.report_stays(${args()}))), ('home', 'went home, follow-up report', (select sum(went_home) from crm.report_followup(${args()}))), ('operated', 'operations', (select sum(cases) from crm.report_theatre(${args()}))),
        ('home', 'went home, doctors', (select sum(discharges) from crm.consultant_grid(${args()}, null, null))), ('opd', 'OPD visits, doctors', (select sum(opd_visits) from crm.consultant_grid(${args()}, null, null)))) k(key, name, n)) select name || ': ' || a || ' and ' || b from x where a is distinct from b;`);
      expect(wrong).toEqual([]);
    });
  }
  it('adds up: the hospitals make the total, and so do the days', () => {
    const wrong = lines('94', `with c as (select crm.cockpit(${P}) as v), k(key, at) as (values ('leads', 1), ('opd', 2), ('advised', 3), ('admitted', 4), ('operated', 5), ('home', 6)),
      x as (select k.key, (c.v -> 'all' -> 'now' ->> k.key)::int as n, (select sum((h -> 'now' ->> k.key)::int) from jsonb_array_elements(c.v -> 'hospitals') h) as hospitals, (select sum((d ->> k.at)::int) from jsonb_array_elements(c.v -> 'days') d) as days from c, k) select key || ': ' || n || ', ' || hospitals || ', ' || days from x where n <> hospitals or n <> days;`);
    expect(wrong).toEqual([]);
  });
  it('shows today what the command centre shows today', () => {
    const wrong = lines('93', `with c as (select crm.cockpit(jsonb_build_object('from', ${D}, 'to', ${D})) -> 'all' -> 'now' as v), h as (select crm.huddle(null) -> 'hospitals' -> 0 -> 'today' as v) select k || ': ' || (c.v ->> k) || ' and ' || (h.v ->> k) from c, h, unnest(array['leads', 'opd', 'advised', 'admitted', 'operated', 'home']) k where (c.v ->> k) is distinct from (h.v ->> k);`);
    expect(wrong).toEqual([]);
  });
  it('gives a unit head one hospital and the head of all hospitals six', () => {
    expect(lines('93', `select jsonb_array_length(crm.cockpit(${P}) -> 'hospitals');`)).toEqual(['1']); expect(lines('94', `select jsonb_array_length(crm.cockpit(${P}) -> 'hospitals');`)).toEqual(['6']);
    expect(lines('94', `select jsonb_array_length(crm.cockpit(${P} || jsonb_build_object('centre', '${SHILAJ}')) -> 'hospitals');`)).toEqual(['1']);
  });
  it('has no amounts for a role that may not see money', () => {
    expect(lines('68', `select (crm.cockpit(${P}) ->> 'money') || coalesce(crm.cockpit(${P}) -> 'all' -> 'now' ->> 'value', '-') || (select count(*) from jsonb_path_query(crm.cockpit(${P}), '$.**.value ? (@ != null)'));`)).toEqual(['false-0']);
    expect(lines('93', `select (crm.cockpit(${P}) ->> 'money') || ' ' || ((crm.cockpit(${P}) -> 'all' -> 'now' ->> 'value')::numeric > 0);`)).toEqual(['true true']);
  });
  it('is closed to a desk, and a doctor reads the own numbers only', () => {
    expect(refused('91', `select crm.cockpit(${P});`)).toMatch(/not allowed/); expect(refused('92', `select crm.cockpit(${P});`)).toMatch(/not allowed/);
    const [mine, other] = run(`select (select id from crm.consultant where staff_id = (select id from crm.staff where mobile = '+919000000092') limit 1) || '|' || (select id from crm.consultant where staff_id is distinct from (select id from crm.staff where mobile = '+919000000092') and active limit 1)`).split('|');
    expect(Number(lines('92', `select crm.cockpit(${P} || jsonb_build_object('doctor', '${mine}')) -> 'all' -> 'now' ->> 'opd';`)[0])).toBeGreaterThan(0); expect(refused('92', `select crm.cockpit(${P} || jsonb_build_object('doctor', '${other}'));`)).toMatch(/not allowed/);
  });
});

describe.skipIf(!DB)('the huddle', () => {
  it('is for managers', () => { expect(refused('91', 'select crm.huddle(null);')).toMatch(/not allowed/); expect(lines('93', `select jsonb_array_length(crm.huddle(null) -> 'hospitals');`)).toEqual(['1']); });
  it('an agreed action answers its warning on the huddle and on the command centre, and is a task of the person', () => {
    const who = run(`select sr.staff_id from crm.staff_role sr join crm.role r on r.id = sr.role_id join crm.staff s on s.id = sr.staff_id where s.mobile = '+919000000070' and sr.active limit 1`);
    const got = lines('93', `do $$ declare w text := (select x ->> 'code' from jsonb_array_elements(crm.huddle(null) -> 'watch') x limit 1); begin perform set_config('t.code', coalesce(w, ''), true); perform crm.action_give('${SHILAJ}', 'Look at this now', '${who}', now() + interval '3 hours', nullif(w, '')); end $$;`,
      `select (select count(*) from jsonb_array_elements(crm.huddle(null) -> 'actions') a where a ->> 'title' = 'Look at this now') || '|' || (current_setting('t.code') = '' or exists (select 1 from jsonb_array_elements(crm.huddle(null) -> 'watch') x where x ->> 'code' = current_setting('t.code') and x -> 'given' ->> 'who' is not null)) || '|' || (current_setting('t.code') = '' or exists (select 1 from jsonb_array_elements(crm.command(null) -> 'watch') x where x ->> 'code' = current_setting('t.code') and x -> 'given' ->> 'who' is not null));`);
    expect(got).toEqual(['1|true|true']);
  });
  it('refuses an action for a person of another hospital, in the past, or without words', () => {
    const other = run(`select sr.staff_id from crm.staff_role sr where sr.active and sr.centre_id is not null and sr.centre_id <> '${SHILAJ}' and not exists (select 1 from crm.staff_role z where z.staff_id = sr.staff_id and (z.centre_id = '${SHILAJ}' or z.centre_id is null)) limit 1`); const here = run(`select sr.staff_id from crm.staff_role sr where sr.active and sr.centre_id = '${SHILAJ}' limit 1`);
    expect(refused('93', `select crm.action_give('${SHILAJ}', 'Do this', '${other}', now() + interval '1 hour', null);`)).not.toBe(''); expect(refused('93', `select crm.action_give('${SHILAJ}', 'Do this', '${here}', now() - interval '1 day', null);`)).not.toBe(''); expect(refused('93', `select crm.action_give('${SHILAJ}', '  ', '${here}', now() + interval '1 hour', null);`)).not.toBe('');
    expect(refused('91', `select crm.action_give('${SHILAJ}', 'Do this', '${here}', now() + interval '1 hour', null);`)).not.toBe('');
  });
});

describe.skipIf(!DB)('the reports', () => {
  it('a patient who died is never counted among those who went home', () => {
    const DIED = `reset role; update crm.discharge_case set discharge_type = 'death' where id = (select id from crm.discharge_case where left_at >= now() - interval '20 days' and discharge_type = 'routine' and deleted_at is null and not is_training order by left_at desc limit 1); set local role authenticated;`;
    expect(lines('94', DIED, `with c as (select crm.cockpit(${P}) -> 'all' -> 'now' as v) select case when (c.v ->> 'home')::int + (c.v ->> 'died')::int = (select count(*) from crm.discharge_case x where x.left_at >= (${D} - 29)::timestamp at time zone 'Asia/Kolkata' and x.deleted_at is null and not x.is_training) and (c.v ->> 'died')::int > 0 then 'yes' else 'no' end from c;`)).toEqual(['yes']);
  });
  it('every report opens for a unit head and is refused or empty for a desk', () => {
    const fns = ['report_beds', 'report_calls', 'report_calls_summary', 'report_conversion', 'report_discharge_steps', 'report_experience', 'report_followup', 'report_lost_reasons', 'report_opd', 'report_opd_outcomes', 'report_outcomes', 'report_referrers', 'report_stays', 'report_tasks', 'report_theatre', 'report_theatre_reasons'];
    const count = (who: string) => lines(who, ...fns.map((f) => `select '${f} ' || count(*) from crm.${f}(${args()});`));
    expect(count('93').filter((x) => x.endsWith(' 0'))).toEqual(['report_outcomes 0']);
    // The summary of the calls is always one line; for a desk every number of it is empty.
    expect(count('91').filter((x) => !x.endsWith(' 0'))).toEqual(['report_calls_summary 1']); expect(lines('91', `select coalesce(leads, 0) + coalesce(missed_calls, 0) + coalesce(answered_in_5_minutes, 0) from crm.report_calls_summary(${args()});`)).toEqual(['0']);
  });
});

/** Every number that opens a list: its code, and the number itself as the cockpit or a report shows it. */
const LISTS: [string, string][] = [
  ['leads', `(c.v ->> 'leads')::int`], ['opd', `(c.v ->> 'opd')::int`], ['advised', `(c.v ->> 'advised')::int`], ['admitted', `(c.v ->> 'admitted')::int`], ['operated', `(c.v ->> 'operated')::int`], ['home', `(c.v ->> 'home')::int`], ['died', `(c.v ->> 'died')::int`], ['feedback', `(c.v ->> 'feedback_n')::int`], ['complaints', `(c.v ->> 'complaints')::int`],
  ['new_patients', `(select sum(new_patients) from crm.report_opd(#))`], ['walk_ins', `(select sum(walk_ins) from crm.report_opd(#))`], ['no_outcome', `(select sum(no_outcome) from crm.report_opd(#))`], ['appointments', `(select sum(appointments) from crm.report_opd(#))`], ['missed', `(select sum(no_shows) from crm.report_opd(#))`],
  ['converted', `(select sum(converted) from crm.report_conversion(#))`], ['deciding', `(select sum(deciding) from crm.report_conversion(#))`], ['lost', `(select sum(lost) from crm.report_conversion(#))`], ['open', `(select sum(open_cases) from crm.consultant_grid(#, null, null))`], ['old', `(select sum(open_over_7_days) from crm.consultant_grid(#, null, null))`],
  ['inside', `(select sum(inpatients_now) from crm.report_stays(#))`], ['long', `(select sum(long_stay_now) from crm.report_stays(#))`], ['longer', `(select sum(stayed_longer) from crm.report_stays(#))`], ['emergencies', `(select sum(emergencies) from crm.report_theatre(#))`], ['cancelled', `(select sum(cancelled) from crm.report_theatre(#))`],
  ['low', `(select sum(low_scores) from crm.report_experience(#))`], ['complaints_open', `(select sum(complaints_open_now) from crm.report_experience(#))`], ['unreached', `(select sum(missed) from crm.report_followup(#))`], ['concerns', `(select sum(concerns) from crm.report_followup(#))`], ['day1_open', `(select sum(day1_due - day1_done) from crm.report_followup(#))`], ['came_back', `(select sum(came_back_in_30_days) from crm.report_followup(#))`],
];
describe.skipIf(!DB)('the list behind a number', () => {
  it('there is one for every code the screens use', async () => { const { BEHIND } = await import('@/lib/behind'); expect([...LISTS.map(([k]) => k), 'voices' /* tested in db-topics */].sort()).toEqual(Object.keys(BEHIND).sort()); });
  for (const [who, where, c] of [['94', 'all hospitals', 'null'], ['94', 'one hospital chosen', `'${SHILAJ}'`], ['93', 'the head of one hospital', 'null']] as const) {
    it(`has as many patients as the number says: ${where}`, () => {
      const q = `${P} || jsonb_build_object('centre', ${c}::text)`;
      expect(lines(who, `with c as (select crm.cockpit(${q}) -> 'all' -> 'now' as v) select x.code || ': ' || coalesce(x.n, 0) || ' but the list has ' || (crm.behind(${q} || jsonb_build_object('of', x.code)) ->> 'found') from c, lateral (values ${LISTS.map(([k, n]) => `('${k}', ${n.replaceAll('#', args(c))})`).join(', ')}) x(code, n) where coalesce(x.n, 0) <> (crm.behind(${q} || jsonb_build_object('of', x.code)) ->> 'found')::int;`)).toEqual([]);
    });
  }
  it('is exact for each doctor and each theatre too', () => {
    const one = (codes: [string, string][], from: string, key: string, id: string) => lines('94', `with r as (select * from ${from} limit 12) select x.code || ' of ' || r.${id} || ': ' || x.n || ' but ' || (crm.behind(${P} || jsonb_build_object('of', x.code, '${key}', r.${id})) ->> 'found') from r, lateral (values ${codes.map(([k, col]) => `('${k}', r.${col})`).join(', ')}) x(code, n) where x.n <> (crm.behind(${P} || jsonb_build_object('of', x.code, '${key}', r.${id})) ->> 'found')::int;`);
    expect(one([['opd', 'opd_visits'], ['advised', 'advised'], ['converted', 'advised_converted'], ['open', 'open_cases'], ['old', 'open_over_7_days'], ['inside', 'inpatients'], ['home', 'discharges'], ['unreached', 'followups_missed'], ['feedback', 'feedback_count'], ['appointments', 'appointments']], `crm.consultant_grid(${args()}, null, null)`, 'doctor', 'consultant_id')).toEqual([]);
    expect(one([['operated', 'cases'], ['emergencies', 'emergencies'], ['cancelled', 'cancelled']], `crm.report_theatre(${args()})`, 'theatre', 'theatre_id')).toEqual([]);
  });
  it('gives the pages one after the other, and finds by name', () => {
    expect(lines('93', `with a as (select crm.behind(${P} || '{"of":"opd"}') as v), b as (select crm.behind(${P} || '{"of":"opd","page":1}') as v), one as (select a.v -> 'rows' -> 3 as r from a) select jsonb_array_length(a.v -> 'rows') || ' ' || jsonb_array_length(b.v -> 'rows') || ' ' || (select count(*) from jsonb_array_elements(a.v -> 'rows') x join jsonb_array_elements(b.v -> 'rows') y on x ->> 'id' = y ->> 'id') || ' ' || ((crm.behind(${P} || jsonb_build_object('of', 'opd', 'q', one.r ->> 'h1')) ->> 'found')::int > 0) from a, b, one;`)).toEqual(['50 50 0 true']);
  });
  it('is closed to a desk, open to a doctor for the own patients only, and shows money only where it may be seen', () => {
    const [mine, other] = run(`select (select id from crm.consultant where staff_id = (select id from crm.staff where mobile = '+919000000092') limit 1) || '|' || (select id from crm.consultant where staff_id is distinct from (select id from crm.staff where mobile = '+919000000092') and active limit 1)`).split('|');
    expect(refused('91', `select crm.behind('{"of":"opd"}');`)).toMatch(/not allowed/); expect(refused('92', `select crm.behind('{"of":"opd"}');`)).toMatch(/not allowed/); expect(refused('92', `select crm.behind('{"of":"opd","doctor":"${other}"}');`)).toMatch(/not allowed/);
    expect(Number(lines('92', `select crm.behind('{"of":"advised","doctor":"${mine}"}') ->> 'found';`)[0])).toBeGreaterThan(0);
    const money = (who: string, more = '') => lines(who, `select count(*) from jsonb_path_query(crm.behind('{"of":"advised"${more}}'), '$.rows[*].money ? (@ != null)');`)[0]; expect(money('92', `,"doctor":"${mine}"`)).toBe('0'); expect(money('68')).toBe('0'); expect(Number(money('93'))).toBeGreaterThan(0);
    expect(refused('68', `select crm.behind('{"of":"opd","export":true}');`)).toMatch(/downloads/);
  });
  it('writes down who looked at which patients', () => {
    expect(lines('93', `select set_config('t.n', jsonb_array_length(crm.behind(${P} || '{"of":"home"}') -> 'rows')::text, true) is null; reset role; select case when (select count(distinct person_id) from crm.audit_log where table_name = 'behind_a_number' and occurred_at > now() - interval '16 minutes' and actor_staff_id = (select id from crm.staff where mobile = '+919000000093')) >= current_setting('t.n')::int - 2 then 'yes' else 'no' end;`)).toEqual(['yes']);
  });
});

describe.skipIf(!DB)('the morning brief', () => {
  it('names as many patients as its numbers say, for one hospital', () => {
    const wrong = lines('93', `with b as (select crm.brief(null) as v), h as (select v -> 'hospitals' -> 0 as h, v from b), x(name, a, b) as (select k.* from h, lateral (values
      ('since yesterday', (h ->> 'events')::int, (select count(*)::int from jsonb_array_elements(v -> 'events') e where e ->> 'code' <> 'emergency')), ('emergencies', (h ->> 'emergencies')::int, (select count(*)::int from jsonb_array_elements(v -> 'events') e where e ->> 'code' = 'emergency')),
      ('theatre', (h ->> 'theatre')::int, jsonb_array_length(v -> 'theatre')), ('coming', (h ->> 'coming')::int, jsonb_array_length(v -> 'coming')), ('going', (h ->> 'going')::int, (select count(*)::int from jsonb_array_elements(v -> 'stays') e where (e ->> 'home')::boolean)),
      ('long', (h ->> 'long')::int, (select count(*)::int from jsonb_array_elements(v -> 'stays') e where not (e ->> 'home')::boolean)), ('complaints', least((h ->> 'complaints')::int, 12), jsonb_array_length(v -> 'complaints')), ('late work', (h ->> 'work')::int, (select coalesce(sum((e ->> 'n')::int), 0)::int from jsonb_array_elements(v -> 'work') e))) k(name, a, b)) select name || ': ' || a || ' and ' || b from x where a is distinct from b;`);
    expect(wrong).toEqual([]);
  });
  it('gives numbers and no names for all hospitals together', () => {
    expect(lines('94', `with b as (select crm.brief(null) as v) select jsonb_array_length(v -> 'hospitals') || ' ' || coalesce(v ->> 'events', '-') || coalesce(v ->> 'theatre', '-') || coalesce(v ->> 'coming', '-') || coalesce(v ->> 'stays', '-') || coalesce(v ->> 'complaints', '-') || ' ' || (select count(*) from jsonb_path_query(v, '$.**.pid')) from b;`)).toEqual(['6 ----- 0']);
  });
  it('counts long stays and complaints as the huddle does', () => {
    expect(lines('93', `with b as (select crm.brief(null) -> 'hospitals' -> 0 as v), h as (select crm.huddle(null) -> 'hospitals' -> 0 -> 'decide' as v) select k.a from b, h, lateral (values (case when (b.v ->> 'complaints') = (h.v ->> 'complaints') then 'complaints agree' else 'complaints differ' end), (case when (b.v ->> 'work') = (h.v ->> 'late') then 'work agrees' else 'work differs' end)) k(a);`)).toEqual(['complaints agree', 'work agrees']);
  });
  it('has no amounts, is closed to desks and doctors, and writes down who was named', () => {
    expect(lines('93', `select count(*) from jsonb_path_query(crm.brief(null), '$.**.money');`)).toEqual(['0']); expect(refused('91', `select crm.brief(null);`)).toMatch(/not allowed/); expect(refused('92', `select crm.brief(null);`)).toMatch(/not allowed/);
    expect(lines('93', `select set_config('t.n', (select count(distinct x ->> 'pid') from (select jsonb_array_elements(v -> k) x from (select crm.brief(null) as v) b, unnest(array['events', 'theatre', 'coming', 'stays', 'complaints']) k) y where x ->> 'pid' is not null)::text, true) is null; reset role; select case when count(distinct person_id) >= current_setting('t.n')::int and count(*) > 0 then 'all written down' else 'missing' end from crm.audit_log where table_name = 'morning_brief' and occurred_at > now() - interval '16 minutes';`)).toEqual(['all written down']);
  });
});
