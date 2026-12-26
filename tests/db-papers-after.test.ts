/**
 * Papers after the patient has come in (0199): the bed the patient lies in ticks the paper "bed kept"; a missing photo ID, insurance card, deposit or approval keeps its desk until the patient leaves; and what is past is let go.
 * A paper that is set back has its work again, also when it had none (0205); a request that is taken back from the insurer is told in the history (0206).
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const as = (last2: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');

/** A patient of Shilaj with nothing open, an operation advised by Dr Mehta, paid by insurance, coming tomorrow; and two free beds. */
const START = `create temporary table t_w as select p.id as pid, null::uuid as c, null::uuid as a, null::uuid as q, b.ids[1] as b1, b.ids[2] as b2, d.id as doc
    from (select p.id from crm.person p where p.centre_id = '${SHILAJ}' and p.deleted_at is null and p.merged_into_id is null and p.died_on is null and not exists (select 1 from crm.admission_case k where k.person_id = p.id) and not exists (select 1 from crm.admission a where a.person_id = p.id) order by p.id limit 1) p,
      (select array_agg(x.id order by x.code) as ids from (select b.id, b.code from crm.bed b where b.centre_id = '${SHILAJ}' and b.status = 'ready' and b.active and b.deleted_at is null order by b.code limit 2) x) b, (select c.id from crm.consultant c join crm.staff s on s.id = c.staff_id where s.mobile = '+919000000092') d;
  update t_w set c = crm_private.case_open('${SHILAJ}', pid, doc, 'Total knee replacement, left', 'planned', null); update crm.admission_case set payer_type = 'insurance', needs_theatre = true where id = (select c from t_w); select crm_private.case_set_date(c, crm_private.today_ist() + 1) from t_w; grant all on t_w to authenticated;`;
const KEEP = `${as('73')} select crm.bed_reserve(b1, c) from t_w; reset role;`;
const COME = (bed: string) => `${as('96')} update t_w set a = crm.admission_arrive(c); select crm.admission_assign_bed(a, ${bed}) from t_w; reset role;`;
/** The paper about the bed: how it stands, and what became of its work. */
const BED = `select concat_ws(' | ', 'bed', ci.status, ci.note = 'In bed ' || (select b.code from crm.bed b, crm.admission a where a.id = t.a and b.id = a.current_bed_id), k.status) from t_w t join crm.checklist_instance n on n.admission_case_id = t.c join crm.checklist_item ci on ci.checklist_instance_id = n.id join crm.checklist_item_template x on x.id = ci.item_template_id and x.auto_code = 'BED_HELD' left join crm.task k on k.id = ci.task_id;`;
/** Which groups of papers still have open work. */
const OPEN = `select 'open: ' || coalesce(string_agg(distinct ci.group_code, ' ' order by ci.group_code), 'none') from t_w t join crm.checklist_instance n on n.admission_case_id = t.c join crm.checklist_item ci on ci.checklist_instance_id = n.id join crm.task k on k.id = ci.task_id and k.status = 'open' and k.deleted_at is null;`;
const PARTS = `select 'parts ' || (r ->> 'room') || ' ' || (r ->> 'told') || ' ' || (r ->> 'papers') from (select crm_private.case_ready(c) as r from t_w) x;`;
const happened = (name: string, type: string, id: string) => `select crm_private.write_event('${name}', '${SHILAJ}', '${type}', ${id}, '{}'::jsonb, pid, null, null, null, null, 'screen') is not null from t_w;`;
const THEATRE = `insert into crm.ot_booking (centre_id, person_id, admission_case_id, admission_id, consultant_id, theatre_id, procedure_text, slot_start, slot_end, duration_minutes, status) select '${SHILAJ}', pid, c, a, doc, (select id from crm.theatre where centre_id = '${SHILAJ}' and active and deleted_at is null order by name limit 1), 'Total knee replacement, left', now() + interval '20 days', now() + interval '20 days 2 hours', 120, 'booked' from t_w;`;

describe.skipIf(!DB)('papers after the patient has come in', () => {
  it('the kept bed is used: the paper stays ticked, and nobody sees "bed under way"', () => {
    expect(tx(START, KEEP, BED, COME('b1'), BED, PARTS)).toEqual(['bed | done | done', 'bed | done | t | done', 'parts done done open']);
  });
  it('no bed was kept, or another one is given: the paper is ticked with the bed the patient has', () => {
    expect(tx(START, COME('b1'), BED)).toEqual(['bed | done | t | done']); expect(tx(START, KEEP, COME('b2'), BED)).toEqual(['bed | done | t | done']);
  });
  it('in bed, identity and money stay with their desk; the room and the instructions are past', () => { expect(tx(START, OPEN, COME('b1'), OPEN)).toEqual(['open: clinical consent identity instructions money room theatre', 'open: clinical consent identity money theatre']); });
  it('in theatre only identity and money are left, and nothing once the patient has gone home', () => {
    const op = `(select id from crm.ot_booking where admission_case_id = c order by created_at desc limit 1)`;
    expect(tx(START, COME('b1'), THEATRE, happened('ot.case.in', 'ot_booking', op), OPEN, happened('patient.left', 'admission', 'a'), OPEN)).toEqual(['open: identity money', 'open: none']);
  });
  it('an approval that comes while the patient is in bed ticks its papers', () => {
    const ask = `${as('63')} update t_w set q = crm.insurance_request_create(jsonb_build_object('admission_case_id', c, 'payer_id', (select id from crm.payer where payer_type = 'insurance' and active and deleted_at is null order by name limit 1), 'requested_paise', '22500000')); select crm.insurance_request_update(q, 'sent', '{}') from t_w; select crm.insurance_request_update(q, 'decided', '{"outcome":"approved","approved_paise":"22500000"}') from t_w; reset role;`;
    const money = `select 'money ' || string_agg(x.auto_code || '=' || ci.status || '/' || k.status, ' ' order by x.auto_code) from t_w t join crm.checklist_instance n on n.admission_case_id = t.c join crm.checklist_item ci on ci.checklist_instance_id = n.id join crm.checklist_item_template x on x.id = ci.item_template_id and x.auto_code in ('PAYER_KNOWN', 'APPROVAL_ASKED', 'APPROVAL_RECEIVED') join crm.task k on k.id = ci.task_id;`;
    expect(tx(START, COME('b1'), ask, money)).toEqual(['money APPROVAL_ASKED=done/done APPROVAL_RECEIVED=done/done PAYER_KNOWN=done/done']);
  });
  it('another way of paying in bed asks for its papers and lets go of the others', () => {
    const papers = `select 'papers ' || string_agg(distinct ci.name || '=' || ci.status, ', ' order by ci.name || '=' || ci.status) from t_w t join crm.checklist_instance n on n.admission_case_id = t.c join crm.checklist_item ci on ci.checklist_instance_id = n.id where ci.name in ('PMJAY card collected', 'Insurance card or policy, or corporate letter collected');`;
    expect(tx(START, COME('b1'), `update crm.admission_case set payer_type = 'pmjay' where id = (select c from t_w);`, papers)).toEqual(['papers Insurance card or policy, or corporate letter collected=waived, PMJAY card collected=pending']);
  });
  it('a patient who came a day early and is operated at once: the papers about the theatre stay ticked', () => {
    const op = THEATRE.replaceAll("interval '20 days", "interval '10 minutes").replace("interval '10 minutes 2 hours'", "interval '2 hours'").replace('duration_minutes, status)', "duration_minutes, status, anaesthetist, implant_ready, implant_needed)").replace("120, 'booked'", "120, 'booked', 'Dr Nair', true, true");
    const theatre = `select 'theatre ' || (crm_private.case_ready(c) ->> 'theatre') || ' ' || (select string_agg(x.auto_code || '=' || ci.status, ' ' order by x.auto_code) from crm.checklist_instance n join crm.checklist_item ci on ci.checklist_instance_id = n.id join crm.checklist_item_template x on x.id = ci.item_template_id and x.auto_code in ('THEATRE_BOOKED', 'THEATRE_TEAM', 'IMPLANT_READY') where n.admission_case_id = t.c) from t_w t;`;
    expect(tx(START, COME('b1'), op, theatre)).toEqual(['theatre doing IMPLANT_READY=done THEATRE_BOOKED=done THEATRE_TEAM=done']);
    // Not here yet: an operation before the day of coming is still a mistake.
    expect(tx(START, op, theatre)).toEqual(['theatre doing IMPLANT_READY=pending THEATRE_BOOKED=pending THEATRE_TEAM=pending']);
  });
  it('a paper that was written down as done at once gets its work when it is set back, by the desk or by the app (0205)', () => {
    const item = (code: string) => `(select ci.id from t_w t join crm.checklist_instance n on n.admission_case_id = t.c join crm.checklist_item ci on ci.checklist_instance_id = n.id join crm.checklist_item_template x on x.id = ci.item_template_id and x.auto_code = '${code}')`;
    const bare = (code: string, by: boolean) => `update crm.task set status = 'cancelled', deleted_at = now() where id = (select task_id from crm.checklist_item where id = ${item(code)}); update crm.checklist_item set status = 'done', by_app = ${by}, done_at = now(), task_id = null where id = ${item(code)};`;
    const work = (code: string) => `select concat_ws(' | ', ci.status, k.status, r.code, k.title = ci.name, k.due_at > now()) from crm.checklist_item ci left join crm.task k on k.id = ci.task_id left join crm.role r on r.id = k.owner_role_id where ci.id = ${item(code)};`;
    expect(tx(START, bare('APPROVAL_ASKED', false), as('63'), `select crm.checklist_item_set(${item('APPROVAL_ASKED')}, 'pending', null);`, `reset role;`, work('APPROVAL_ASKED'))).toEqual(['pending | open | cashless_desk | t | t']);
    expect(tx(START, bare('BED_HELD', true), `select crm_private.papers_auto(c) > 0 from t_w;`, work('BED_HELD'))).toEqual(['pending | open | room_coordinator | t | t']);
  });
  it('a request that is taken back from the insurer is told in the history, with the reason (0206)', () => {
    expect(tx(START, as('63'), `update t_w set q = crm.insurance_request_create(jsonb_build_object('admission_case_id', c, 'kind', 'preauth', 'payer_id', (select id from crm.payer where active and deleted_at is null and payer_type = 'insurance' order by name limit 1), 'requested_paise', 5000000));`, `select crm.insurance_request_update(q, 'sent', '{}') is null from t_w;`, `select crm.insurance_request_update(q, 'withdrawn', '{"note":"Wrong insurer"}') is null from t_w;`,
      `select string_agg(x ->> 'kind' || coalesce(' ' || (x ->> 'note'), ''), ', ' order by x ->> 'kind') from jsonb_array_elements((select to_jsonb(crm.chart(pid)) -> 'log' from t_w)) x where x ->> 'kind' like 'insurer%';`)).toEqual(['insurer_sent, insurer_withdrawn Wrong insurer']);
  });
  it('the call of the day before stands once in what happened, on the chart and on the page of the case', () => {
    const call = `${as('96')} select crm.preop_call(c, 'ready', 'Knows about the empty stomach') from t_w; reset role;`; const count = (who: string, sql: string) => `${as(who)} select ${sql} from t_w; reset role;`;
    const told = (list: string) => `(select count(*) || ' ' || max(x ->> 'what') || ' ' || max(x ->> 'note') from jsonb_array_elements(${list}) x where x ->> 'kind' = 'told')`;
    expect(tx(START, call, count('96', `'chart ' || ${told(`crm.chart(pid) -> 'log'`)}`), count('96', `'case ' || ${told(`crm.case_page(c) -> 'log'`)}`))).toEqual(['chart 1 ready Knows about the empty stomach', 'case 1 ready Knows about the empty stomach']);
  });
});
