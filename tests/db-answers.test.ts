/**
 * Every kind of call and every answer the page offers for it: can the database save it? Each try is taken back.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it:
 *   TEST_DB="postgresql://postgres@127.0.0.1:5433/h1" npx vitest run tests/db-answers.test.ts
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { AGAIN, answersFor, EMERGENCY, NO_ANSWER, type Card } from '../src/lib/answers';
import { CALLS } from '../src/lib/work';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
type Out = { out: string; err?: string };
const run = (sql: string): Out => {
  try { return { out: execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim() }; }
  catch (e) { const t = (e as { stderr: Buffer }).stderr.toString(); return { out: '', err: t.split('\n').find((l) => l.includes('ERROR')) ?? t }; }
};
const line = (r: Out, mark: string) => r.out.split('\n').find((l) => l.startsWith(mark))?.slice(mark.length);
const made = (body: string) => `do $x$ declare t uuid; p uuid; x uuid; c uuid; begin select v.person_id into p from crm.opd_visit v where v.centre_id = '${SHILAJ}' and not exists (select 1 from crm.lead l where l.person_id = v.person_id) order by v.created_at desc limit 1; ${body} perform set_config('test.task', t::text, true); end $x$;`;
const task = (code: string, subject: string) => `t := crm_private.new_task('${code}', '${SHILAJ}', p, '${subject}', x);`;
const CHAIR = `insert into crm.daycare_chair (centre_id, code, name) values ('${SHILAJ}', 'TT1', 'Test chair') returning id into c; insert into crm.daycare_session (centre_id, chair_id, person_id, series_id, purpose, starts_at, ends_at) values ('${SHILAJ}', c, p, gen_random_uuid(), 'infusion', now() + interval '20 hours', now() + interval '22 hours') returning id into x;`;
const CHECK = `insert into crm.health_check (centre_id, person_id, plan_id, plan_name, price_paise, booked_for) select '${SHILAJ}', p, id, name, price_paise, crm_private.today_ist() + 1 from crm.health_plan where deleted_at is null limit 1 returning id into x;`;
const pick = (from: string) => `select z.id, z.person_id into x, p from (${from}) z limit 1;`;
const LEAD = pick(`select id, person_id from crm.lead where centre_id = '${SHILAJ}' and closed_at is null and deleted_at is null and person_id is not null`);
const CASE = pick(`select id, person_id from crm.admission_case where centre_id = '${SHILAJ}' and closed_at is null and deleted_at is null and planned_admission_on > crm_private.today_ist()`);
/** Kinds of call that may be missing at this hour of the practice day: the test makes one of its own, so that it never depends on the day. */
const MAKE: Record<string, string[]> = {
  MISSED_CALLBACK: [`x := p; ${task('MISSED_CALLBACK', 'person')}`, `${pick(`select id, person_id from crm.lead where centre_id = '${SHILAJ}' and closed_at is null and deleted_at is null`)} ${task('MISSED_CALLBACK', 'lead')}`],
  LEAD_FIRST_CONTACT: [`${LEAD} ${task('LEAD_FIRST_CONTACT', 'lead')}`], LEAD_RETRY: [`${LEAD} ${task('LEAD_RETRY', 'lead')}`], LEAD_CALLBACK: [`${LEAD} ${task('LEAD_CALLBACK', 'lead')}`],
  APPT_CONFIRM: [`${pick(`select id, person_id from crm.appointment where centre_id = '${SHILAJ}' and status = 'booked' and slot_start > now() and deleted_at is null`)} ${task('APPT_CONFIRM', 'appointment')}`],
  NO_SHOW_CALLBACK: [`${pick(`select id, person_id from crm.appointment where centre_id = '${SHILAJ}' and status = 'no_show' and deleted_at is null`)} ${task('NO_SHOW_CALLBACK', 'appointment')}`],
  PREOP_CALL: [`${CASE} ${task('PREOP_CALL', 'admission_case')}`], ADMIT_MISSED: [`${CASE} ${task('ADMIT_MISSED', 'admission_case')}`], CASE_FOLLOW_UP: [`${CASE} ${task('CASE_FOLLOW_UP', 'admission_case')}`],
  VISIT_BOOK: [`${pick(`select id, person_id from crm.followup_task where kind = 'visit' and status = 'due' and deleted_at is null and centre_id = '${SHILAJ}' and consultant_id is not null`)} ${task('VISIT_BOOK', 'followup')}`],
  SURGERY_REDATE: [`${pick(`select b.id, b.person_id from crm.ot_booking b join crm.admission_case a on a.id = b.admission_case_id where b.status = 'booked' and b.centre_id = '${SHILAJ}' and a.closed_at is null`)} ${task('SURGERY_REDATE', 'ot_booking')}`,
    `${pick(`select id, person_id from crm.admission_case where centre_id = '${SHILAJ}' and closed_at is null and deleted_at is null and planned_admission_on is not null`)} ${task('SURGERY_REDATE', 'admission_case')}`],
  DAYCARE_CONFIRM: [`${CHAIR} ${task('DAYCARE_CONFIRM', 'daycare_session')}`], DAYCARE_MISSED: [`${CHAIR} ${task('DAYCARE_MISSED', 'daycare_session')}`],
  HC_CONFIRM: [`${CHECK} ${task('HC_CONFIRM', 'health_check')}`], HC_REPEAT: [`${CHECK} ${task('HC_REPEAT', 'health_check')}`], HC_MISSED: [`${CHECK} ${task('HC_MISSED', 'health_check')}`],
  EMERGENCY_MISSED: [`insert into crm.emergency_coming (centre_id, person_id, what, expected_at, status) values ('${SHILAJ}', p, 'Practice emergency', now() - interval '70 minutes', 'no_show') returning id into x; ${task('EMERGENCY_MISSED', 'emergency_coming')}`],
  INSURANCE_TELL: [`${pick(`select q.id, q.person_id from crm.insurance_request q join crm.admission_case a on a.id = q.admission_case_id where q.centre_id = '${SHILAJ}' and a.closed_at is null and q.deleted_at is null`)} ${task('INSURANCE_TELL', 'insurance_request')}`],
};

describe.skipIf(!DB)('every answer of every call can be saved', () => {
  const uid = DB ? run("select auth_user_id from crm.staff where mobile = '+919000000090'").out : ''; const today = DB ? run('select crm_private.today_ist()').out : '2026-01-01';
  const as = `select set_config('request.jwt.claims', '${JSON.stringify({ sub: uid, role: 'authenticated' })}', true) is not null;`; const day = (n: number) => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
  const T = "current_setting('test.task')::uuid";
  for (const code of CALLS) it(code, () => {
    const ids = run(`select distinct on (k.subject_type, coalesce(f.kind,''), split_part(coalesce(f.step_code,''),':',1)) k.id from crm.task k join crm.task_type t on t.id = k.task_type_id left join crm.followup_task f on k.subject_type = 'followup' and f.id = k.subject_id where t.code = '${code}' and k.status = 'open' and k.deleted_at is null and k.centre_id = '${SHILAJ}' order by k.subject_type, coalesce(f.kind,''), split_part(coalesce(f.step_code,''),':',1), k.created_at desc`).out.split('\n').filter(Boolean);
    const sets = [...ids.map((id) => `select set_config('test.task', '${id}', true) is not null;`), ...(MAKE[code] ?? []).map(made)]; expect(sets.length).toBeGreaterThan(0);
    for (const set of sets) {
      const got = run(`begin; ${as} ${set} select 'CARD' || crm.call_card(${T})::text; rollback;`); const text = line(got, 'CARD'); expect(text, got.err).toBeTruthy(); const card = JSON.parse(text as string) as Card;
      const slots = (d: string) => line(run(`begin; ${as} select 'S' || coalesce((select z ->> 0 from (select jsonb_array_elements(crm.slots_ahead('${d}', '${SHILAJ}', '${day(1)}', 14)) -> 'free' as z) q where jsonb_array_length(z) > 0 limit 1), ''); rollback;`), 'S');
      const list = answersFor(card); expect(list.length).toBeGreaterThan(0);
      for (const a of [...list, NO_ANSWER, AGAIN, ...(list.some((x) => x.key === EMERGENCY.key) ? [] : [EMERGENCY])]) {
        if (a.href) continue; const f = a.fields ?? []; const p: Record<string, unknown> = a.note ? { note: 'Practice note' } : {};
        if (f.includes('slot')) { const own = card.appointment?.consultant_id ?? card.followup?.consultant_id ?? card.case?.consultant_id; for (const d of [own, ...(card.doctors ?? []).map((x) => x.id)]) { const at = d ? slots(d) : ''; if (at) { p.slot = at; p.consultant_id = d; break; } } expect(p.slot, `${code} ${a.key}: no free time to pick`).toBeTruthy(); }
        if (f.includes('on')) p.on = day(3); if (f.includes('at')) p.at = `${day(1)}T06:00:00Z`; if (f.includes('reason')) { p.reason = card.reasons?.[0]?.code; p.lost_to = 'Another hospital'; p.on ??= day(20); }
        if (f.includes('tests')) p.tests = card.tests?.map((x) => x.id); if (f.includes('report')) p.have_report = true; if (f.includes('coming')) { p.what = 'Practice emergency'; p.minutes = 20; p.came_by = 'own'; }
        const saved = run(`begin; ${as} ${set} select crm.call_save(${T}, '${a.key}', '${JSON.stringify(p).replace(/'/g, "''")}'::jsonb); rollback;`); // Whoever is in a bed already cannot be on the way: that refusal is right.
        if (a.key === EMERGENCY.key && saved.err?.includes('in the hospital already')) continue;
        expect(saved.err, `${code}, ${card.task.subject_type}: ${a.label}`).toBeUndefined();
      }
    }
  }, 60_000);
});
