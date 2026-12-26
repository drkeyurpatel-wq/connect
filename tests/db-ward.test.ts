/**
 * The ward's pages (0186) and the call about a visit (0187): what they say agrees with the tables behind them, and nobody reads more there than on the patient's own page.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; const VASTRAL = 'a407f740-eee1-4928-a7fa-33d5f66ba3e5';
const as = (n: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where mobile = '+9190000000${n}'), 'role', 'authenticated')::text, true) is null; set local role authenticated;`;
const tx = (...sql: string[]) => { try { return execFileSync('psql', [DB, '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', `begin; ${sql.join(' ')} rollback;`], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64e6 }).toString().trim().split('\n').filter((l) => l !== 'f' && l !== ''); } catch (e) { return ['ERROR ' + ((e as { stderr: Buffer }).stderr.toString().split('\n').find((l) => l.includes('ERROR')) ?? '').replace(/^.*ERROR:\s*/, '')]; } };
type Row = { id: string; person: string; ward_id: string | null; tests: unknown[]; day: number };
const handover = (who: string, centre: string | null) => { const r = tx(as(who), `select crm.handover(${centre ? `'${centre}'` : 'null'});`)[0]; return r ? (JSON.parse(r) as { rows: Row[]; wards: { id: string; n: number }[] }) : null; };

describe.skipIf(!DB)('the shift handover', () => {
  it('has every patient in bed once, and the wards add up', () => {
    const h = handover('69', SHILAJ)!; const n = Number(tx(`select count(*) from crm.admission where status = 'admitted' and deleted_at is null and centre_id = '${SHILAJ}';`)[0]);
    expect(h.rows).toHaveLength(n); expect(new Set(h.rows.map((r) => r.id)).size).toBe(n); expect(h.wards.reduce((a, w) => a + w.n, 0)).toBe(h.rows.filter((r) => r.ward_id).length); expect(h.rows.every((r) => r.day >= 1)).toBe(true);
  });
  it('gives a doctor only the doctor\'s own patients', () => {
    const h = handover('92', SHILAJ)!; const own = tx(`select a.id from crm.admission a join crm.consultant c on c.id = a.consultant_id join crm.staff s on s.id = c.staff_id where s.mobile = '+919000000092' and a.status = 'admitted' and a.deleted_at is null and a.centre_id = '${SHILAJ}' order by 1;`);
    expect(h.rows.map((r) => r.id).sort()).toEqual(own);
  });
  it('gives nothing to a desk without the bed board, and nothing of another hospital', () => { expect(handover('74', SHILAJ)).toBeNull(); expect(handover('69', VASTRAL)).toBeNull(); });
  it('shows tests only to desks that may see tests', () => { const h = handover('91', SHILAJ)!; expect(h.rows.length).toBeGreaterThan(0); expect(h.rows.every((r) => r.tests.length === 0)).toBe(true); });
  it('names no amount', () => { expect(tx(as('69'), `select crm.handover('${SHILAJ}')::text ~ 'paise|amount';`)).toEqual([]); });
  it('writes down who read it, for every patient on it', () => {
    // A second look within a quarter of an hour is not written again, so an earlier one counts too.
    expect(tx(as('69'), `select crm.handover('${SHILAJ}') is null;`, `reset role; select count(*) from crm.admission a where a.status = 'admitted' and a.deleted_at is null and a.centre_id = '${SHILAJ}' and not exists (select 1 from crm.audit_log l join crm.staff s on s.id = l.actor_staff_id where s.mobile = '+919000000069' and l.table_name = 'handover' and l.action = 'read' and l.person_id = a.person_id and l.occurred_at > now() - interval '15 minutes');`)).toEqual(['0']);
  });
});

describe.skipIf(!DB)('keeping a bed', () => {
  const CASE = `(select c.id from crm.admission_case c join crm.person p on p.id = c.person_id and p.deleted_at is null where c.centre_id = '${SHILAJ}' and c.closed_at is null and c.deleted_at is null and c.planned_admission_on >= crm_private.today_ist() and not exists (select 1 from crm.admission a where a.admission_case_id = c.id and a.deleted_at is null) order by c.planned_admission_on, c.id limit 1)`;
  const page = (who: string) => { const r = tx(`create temporary table t_c on commit drop as select ${CASE} as id; grant select on t_c to authenticated;`, as(who), `select crm.bed_keep_page((select id from t_c));`)[0]; return r ? JSON.parse(r) as { room: string | null; beds: { room: string }[]; soon: { on: string }[]; planned: string; same_day: { n: number; same: number; kept: number } | null } : null; };
  it('offers only beds that are free, the kind of room the family asked for first', () => {
    const p = page('73')!; expect(p.beds.length).toBe(Number(tx(`select count(*) from crm.bed b join crm.ward w on w.id = b.ward_id where b.centre_id = '${SHILAJ}' and b.status = 'ready' and b.active and b.deleted_at is null and w.active and w.deleted_at is null;`)[0]));
    const kinds = p.beds.map((b) => b.room.toLowerCase() === (p.room ?? '').toLowerCase()); expect(kinds.indexOf(true) <= 0 || !kinds.includes(true)).toBe(true); expect(kinds.lastIndexOf(true)).toBe(kinds.filter(Boolean).length - 1);
  });
  it('lists beds that become free before the patient comes, not after', () => { const p = page('73')!; expect(p.soon.every((s) => s.on <= p.planned)).toBe(true); });
  it('is only for desks that give beds', () => { expect(page('91')).toBeNull(); expect(page('95')).toBeNull(); });
});

describe.skipIf(!DB)('the patient\'s own phone', () => {
  const STAY = `(select a.id from crm.admission a where a.centre_id = '${SHILAJ}' and a.status = 'admitted' and a.deleted_at is null order by a.admitted_at, a.id limit 1)`;
  const page = (who: string) => { const r = tx(`create temporary table t_s on commit drop as select ${STAY} as id; grant select on t_s to authenticated;`, as(who), `select crm.stay_links_page((select id from t_s));`)[0]; return r ? JSON.parse(r) as { mobile: string | null; may: { ask: boolean; mark: boolean }; links: unknown[] } : null; };
  it('gives the number only to desks that may see numbers', () => { expect(page('91')?.mobile).toMatch(/^\+91/); expect(page('69')?.mobile ?? null).toBeNull(); });
  it('is closed to the gate and to another hospital\'s desk', () => { expect(page('74')).toBeNull(); expect(page('67')).toBeNull(); });
  it('never gives the link itself, only whether it was opened', () => { expect(tx(`create temporary table t_s on commit drop as select ${STAY} as id; grant select on t_s to authenticated;`, as('91'), `select crm.stay_links_page((select id from t_s))::text ~ 'token|hash';`)).toEqual([]); });
});

describe.skipIf(!DB)('the call about a visit after a stay', () => {
  const VISIT = `create temporary table t_v on commit drop as select k.id as task, f.id as visit, f.person_id as person, f.consultant_id as doctor from crm.task k join crm.task_type t on t.id = k.task_type_id and t.code = 'FOLLOWUP' join crm.followup_task f on f.id = k.subject_id and f.kind = 'visit' where k.status = 'open' and k.deleted_at is null and k.centre_id = '${SHILAJ}' and f.consultant_id is not null order by k.created_at desc limit 1; grant select on t_v to authenticated;`;
  it('has the script for a visit, not the one for the first day at home', () => { expect(tx(VISIT, as('66'), `select crm.call_card((select task from t_v)) -> 'script' ->> 'title';`)).toEqual(['Follow-up visit: remind or book']); });
  it('a fever goes to the doctor\'s team at once, and the visit comes back tomorrow', () => {
    expect(tx(VISIT, as('66'), `select crm.call_save((select task from t_v), 'concern', '{"note": "Fever since last night, wound is red"}'::jsonb);`,
      `reset role; select t.code || ' ' || k.status || ' ' || r.code from crm.task k join crm.task_type t on t.id = k.task_type_id join crm.role r on r.id = k.owner_role_id where k.person_id = (select person from t_v) and k.created_at >= now() and t.code = 'FOLLOWUP_CONCERN';`,
      `select f.kind || ' ' || (f.due_on - crm_private.today_ist()) || ' ' || (f.call_on - crm_private.today_ist()) || ' ' || (f.consultant_id = v.doctor) from crm.followup_task f, t_v v where f.person_id = v.person and f.created_at >= now() and f.kind = 'visit';`)).toEqual([expect.stringMatching(/^FOLLOWUP_CONCERN open /), 'visit 2 1 true']);
  });
  it('wants the problem in words', () => { expect(tx(VISIT, as('66'), `select crm.call_save((select task from t_v), 'concern', '{}'::jsonb);`)[0]).toContain('Write what the problem is'); });
});
