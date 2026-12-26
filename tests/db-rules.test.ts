/**
 * Rules of the work lists that live in the database. Needs the test copy (docs/LOCAL_TEST_COPY.md); skipped without it:
 *   TEST_DB="postgresql://postgres@127.0.0.1:5433/h1" npx vitest run tests/db-rules.test.ts
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string) => execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

describe.skipIf(!DB)('the first call to a new enquiry', () => {
  it('stands above everything else while it can still be made in time', () => {
    const score = (risk: number, late: string, paise = 0) => Number(run(`select crm_private.queue_score(${risk}, false, now() ${late}, now() ${late}, ${paise})`));
    const fresh = score(20, "+ interval '5 minutes'");
    expect(fresh).toBeGreaterThan(score(98, "- interval '3 days'", 90000000)); expect(fresh).toBeGreaterThan(score(98, "+ interval '2 hours'", 90000000));
    expect(score(60, "- interval '1 hour'")).toBeGreaterThan(score(60, "+ interval '2 hours'"));
  });
  it('goes to somebody who is at work, not to the colleague with the fewest who is at home', () => {
    // The colleague with the most open enquiries opens a list. The next enquiry goes to somebody at work: to that colleague, or to another one who is there and has fewer.
    const out = run(`begin; insert into crm.audit_log (centre_id, actor_staff_id, action, table_name) select '${SHILAJ}', s.id, 'read', 'queue' from crm.staff s join crm.staff_role sr on sr.staff_id = s.id and sr.active and sr.deleted_at is null
        join crm.assignment_rule ar on ar.role_id = sr.role_id and ar.active and ar.deleted_at is null cross join lateral (select count(*) as n from crm.lead l where l.owner_staff_id = s.id and l.closed_at is null and l.deleted_at is null) o
        where s.active and s.deleted_at is null and (sr.centre_id is null or sr.centre_id = '${SHILAJ}') and o.n < ar.max_open_leads order by o.n desc limit 1;
      select crm_private.at_work(crm_private.lead_pick_owner('${SHILAJ}')); rollback;`);
    expect(out).toBe('t');
  });
});

/** Acts as Dr Arjun Mehta on a report of his that has just come in, inside a transaction that is rolled back. `then` is read by the owner of the database afterwards. */
const asDoctor = (before: string, act: string, then: string) => run(`begin;
  select set_config('t.o', (select o.id::text from crm.care_order o join crm.consultant c on c.id = o.consultant_id where c.full_name like 'Dr Arjun Mehta%' and o.status in ('reported', 'seen', 'told') and o.deleted_at is null and o.admission_id is null
    and not exists (select 1 from crm.appointment a where a.person_id = o.person_id and a.status = 'booked' and a.slot_start > now()) limit 1), true) is null;
  update crm.task set status = 'cancelled' where subject_id = current_setting('t.o')::uuid and status = 'open'; update crm.care_order set status = 'reported', reported_at = now(), seen_at = null where id = current_setting('t.o')::uuid;
  select crm_private.new_task('TEST_SEE', o.centre_id, o.person_id, 'order', o.id) is null from crm.care_order o where o.id = current_setting('t.o')::uuid;
  update crm.task set due_at = now() + interval '30 hours', owner_staff_id = null where subject_id = current_setting('t.o')::uuid and status = 'open'; ${before}
  select set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where mobile = '+919000000092'), 'role', 'authenticated')::text, true) is null; ${act}
  ${then}; rollback;`).split('\n').pop();
const BOOK = `insert into crm.appointment (centre_id, person_id, consultant_id, speciality_id, appointment_type_id, slot_start, slot_end, status, booked_via)
  select o.centre_id, o.person_id, o.consultant_id, c.speciality_id, (select id from crm.appointment_type order by display_order limit 1), now() + interval '3 days', now() + interval '3 days 15 minutes', 'booked', (select booked_via from crm.appointment limit 1) from crm.care_order o join crm.consultant c on c.id = o.consultant_id where o.id = current_setting('t.o')::uuid;`;
const CALLS = `select (select count(*) from crm.followup_task f where f.person_id = o.person_id and f.kind = 'visit' and f.status = 'due' and f.created_at = now()) || ' ' || coalesce((select a.note from crm.appointment a where a.person_id = o.person_id and a.status = 'booked' and a.slot_start > now() limit 1), 'no visit') from crm.care_order o where o.id = current_setting('t.o')::uuid`;

describe.skipIf(!DB)('a report that is ready', () => {
  it('stands in "To do now" at once, also when its limit is tomorrow', () => {
    expect(asDoctor('', '', `select string_agg(distinct m.tab, ',') from crm_private.my_tasks((select id from crm.role where code = 'consultant'), null) m join crm.task k on k.id = m.id where k.subject_id = current_setting('t.o')::uuid`)).toBe('now');
  });
  it('"come back to me" makes a call only when no visit is booked', () => {
    const see = (on: string) => `select crm.order_see(current_setting('t.o')::uuid, 'come_back', 'Talk about the knee', ${on}, null) is null;`;
    expect(asDoctor('', see('null'), CALLS)).toBe('1 no visit');
    expect(asDoctor(BOOK, see('null'), CALLS)).toMatch(/^0 Report to discuss: .+\. Talk about the knee$/);
    expect(asDoctor(BOOK, see('crm_private.today_ist() + 1'), CALLS)).toBe('1 no visit');
  });
});

describe.skipIf(!DB)('the family says yes to the cost', () => {
  it('puts the admission date on the list of the counsellor the same day, once', () => {
    const out = run(`begin; select set_config('t.c', (select c.id::text from crm.admission_case c join crm.estimate e on e.admission_case_id = c.id and e.latest_version_no > 0 and e.accepted_version_no is null and e.deleted_at is null
        where c.closed_at is null and c.deleted_at is null and c.planned_admission_on is null limit 1), true) is null;
      select crm_private.estimate_agreed(current_setting('t.c')::uuid);
      select count(*) || ' ' || min(k.title) || ' ' || bool_and(k.due_at <= crm_private.work_time(k.owner_role_id, k.centre_id, now(), 121)) from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'CASE_FOLLOW_UP' and k.status = 'open' and k.subject_id = current_setting('t.c')::uuid;
      select state from crm_private.line_item where kind = 'case' and id = current_setting('t.c')::uuid; rollback;`).split('\n').slice(-2);
    expect(out).toEqual(['1 Cost agreed: fix the admission date true', 'Cost agreed, no admission date yet']);
  });
});

describe.skipIf(!DB)('telling a patient what the insurer decided', () => {
  it('leaves a fixed admission date and the decision as they are', () => {
    const out = run(`begin; select set_config('t.c', (select c.id::text from crm.admission_case c where c.closed_at is null and c.deleted_at is null and c.decision = 'date_given' and c.planned_admission_on > crm_private.today_ist() and c.centre_id = '${SHILAJ}'
        and not exists (select 1 from crm.admission a where a.admission_case_id = c.id) and not exists (select 1 from crm.insurance_request q where q.admission_case_id = c.id) limit 1), true) is null;
      select set_config('t.q', gen_random_uuid()::text, true) is null;
      insert into crm.insurance_request (id, centre_id, person_id, admission_case_id, payer_id, kind, status, requested_paise, approved_paise) select current_setting('t.q')::uuid, c.centre_id, c.person_id, c.id, (select id from crm.payer where kind = 'insurer' and deleted_at is null limit 1), 'preauth', 'partly_approved', 28500000, 25000000 from crm.admission_case c where c.id = current_setting('t.c')::uuid;
      select set_config('t.k', crm_private.new_task('INSURANCE_TELL', c.centre_id, c.person_id, 'insurance_request', current_setting('t.q')::uuid)::text, true) is null from crm.admission_case c where c.id = current_setting('t.c')::uuid;
      select set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where mobile = '+919000000064'), 'role', 'authenticated')::text, true) is null;
      select (crm_private.call_card(current_setting('t.k')::uuid) -> 'insurance') ->> 'given'; select crm.call_save(current_setting('t.k')::uuid, 'told', '{}'::jsonb) is null;
      select c.decision || ' ' || (c.planned_admission_on > crm_private.today_ist()) || ' ' || (select k.status from crm.task k where k.id = current_setting('t.k')::uuid) from crm.admission_case c where c.id = current_setting('t.c')::uuid; rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f');
    expect(out).toEqual(['25000000', 'date_given true done']);
  });
});
