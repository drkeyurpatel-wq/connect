/**
 * A video visit from the link to the advice (0219). Before this, the doctor could not join the call, no visit was ever made, and in the evening the patient "did not come".
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const as = (last2: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');

/** A new patient of Shilaj with a booking of the given kind with the doctor who has a login. The clock of a test is the clock of the machine, so the booking is put around it. */
const start = (type = 'TELECONSULT', from = "now() + interval '5 minutes'") => `create temporary table t_v (doc uuid, p uuid, ap uuid, v uuid, tok text); grant all on t_v to authenticated, anon;
  insert into t_v (doc, p) select c.id, (select x.person_id from crm_private.person_resolve('${SHILAJ}', 'Zz Video Patient', '+919812377001', null, null, 'gu', 'test', false) x) from crm.consultant c join crm.staff s on s.id = c.staff_id where s.mobile = '+919000000092';
  with a as (insert into crm.appointment (centre_id, person_id, consultant_id, speciality_id, appointment_type_id, slot_start, slot_end) select '${SHILAJ}', t.p, t.doc, c.speciality_id, (select id from crm.appointment_type where code = '${type}'), ${from}, ${from} + interval '15 minutes' from t_v t join crm.consultant c on c.id = t.doc returning id)
  update t_v set ap = (select id from a); select crm_private.write_event('appointment.booked', '${SHILAJ}', 'appointment', ap, jsonb_build_object('appointment_id', ap), p, null) is null from t_v;`;
const link = `${as('91')} update t_v set tok = crm.teleconsult_set(ap, 'https://meet.example.org/abc-defg');`;
const joins = `reset role; select set_config('request.jwt.claims', '{}', true) is null; set local role anon; select 'joins ' || coalesce(crm.api_teleconsult_join(tok), 'no') from t_v; reset role;`;
const page = `reset role; set local role anon; select 'page ' || coalesce((crm.api_teleconsult_page(tok) ->> 'can_join') || ' ' || (crm.api_teleconsult_page(tok) ->> 'too_early'), 'gone') from t_v; reset role;`;
const begins = (who = '92') => `${as(who)} update t_v set v = (crm.video_start(ap) ->> 'visit')::uuid; select 'link ' || coalesce(crm.video_start(ap) ->> 'url', 'none') from t_v;`;
const now = `reset role; select concat_ws(' | ', 'booking ' || a.status, 'visit ' || coalesce((select v.status || case when v.video then ' by video' else '' end || case when v.appointment_id = a.id then '' else ' let go' end from crm.opd_visit v where v.person_id = t.p order by (v.status <> 'cancelled') desc, v.created_at desc limit 1), 'none')) from crm.appointment a, t_v t where a.id = t.ap;`;
const step = (who: string, name: string) => `${as(who)} select crm.opd_step(v, '${name}') from t_v;`;
const tasks = (code: string) => `reset role; select '${code}: ' || coalesce(string_agg(k.title || ' (' || r.code || ', ' || k.status || ')', '; ' order by k.created_at), 'none') from crm.task k join crm.task_type y on y.id = k.task_type_id join crm.role r on r.id = k.owner_role_id, t_v t where y.code = '${code}' and k.person_id = t.p;`;
const evening = `reset role; select crm_private.day_end() is null;`;
const at = (when: string) => `reset role; update crm.appointment set slot_start = ${when}, slot_end = ${when} + interval '15 minutes' where id = (select ap from t_v);`;

describe.skipIf(!DB)('a video visit', () => {
  it('is started by its doctor, who gets the link: the visit is there, and the advice goes the same way as after any visit', () => {
    const advise = `${as('92')} select crm.opd_advise(v, jsonb_build_object('tests', jsonb_build_array(jsonb_build_object('name', 'MRI knee', 'kind', 'radiology', 'urgency', 'routine')), 'medicines', false, 'note', 'Seen by video')) is null from t_v;`;
    const test = `reset role; select string_agg(o.test_name || ' ' || o.status, ', ') from crm.care_order o, t_v t where o.opd_visit_id = t.v;`;
    expect(tx(start(), link, begins(), now, advise, test, now)).toEqual(['link https://meet.example.org/abc-defg', 'booking arrived | visit in_consult by video', 'MRI knee advised', 'booking arrived | visit consult_done by video']);
  });
  it('is the same visit when the doctor comes back into the call', () => {
    expect(tx(start(), link, begins(), begins(), `reset role; select count(*) from crm.opd_visit v, t_v t where v.person_id = t.p;`)).toEqual(['link https://meet.example.org/abc-defg', 'link https://meet.example.org/abc-defg', '1']);
  });
  it('can be started without a link, and by the front desk for a doctor who does not use the app, who does not get the link', () => {
    expect(tx(start(), begins(), now)).toEqual(['link none', 'booking arrived | visit in_consult by video']); expect(tx(start(), link, begins('91'), now)).toEqual(['link none', 'booking arrived | visit in_consult by video']);
  });
  it('opens 15 minutes before its time, on its day, for its doctor', () => {
    expect(tx(start('TELECONSULT', "now() + interval '20 minutes'"), link, begins()).join()).toMatch(/opens 15 minutes before/); expect(tx(start('TELECONSULT', "now() + interval '2 days'"), link, begins()).join()).toMatch(/not for today/);
    expect(tx(start('NEW'), begins()).join()).toMatch(/not a video visit/); expect(tx(start(), link, begins('95')).join()).toMatch(/not allowed/);
    expect(tx(start(), `reset role; update crm.appointment set consultant_id = (select c.id from crm.consultant c where c.centre_id = '${SHILAJ}' and c.active and c.staff_id is null limit 1) where id = (select ap from t_v);`, begins()).join()).toMatch(/not allowed/);
  });
  it('gives the booking back when nobody is in the call, and starts again later', () => {
    const state = `reset role; select 'joined ' || ((s ->> 'joined_at') is not null) || ', missed ' || ((s ->> 'missed_at') is not null) from (select crm_private.video_state(ap) as s from t_v) z;`;
    expect(tx(start(), link, begins(), step('92', 'not_here'), now, state, `reset role; update crm.teleconsult set missed_at = now() - interval '1 minute' where appointment_id = (select ap from t_v);`, joins, state, begins(), now))
      .toEqual(['link https://meet.example.org/abc-defg', 'booking booked | visit cancelled by video let go', 'joined false, missed true', 'joins https://meet.example.org/abc-defg', 'joined true, missed true', 'link https://meet.example.org/abc-defg', 'booking arrived | visit in_consult by video']);
    expect(tx(start(), link, begins(), step('92', 'called_again')).join()).toMatch(/does not come next/);
  });
  it('started by mistake is taken back by the desk', () => { expect(tx(start(), link, begins(), `${as('91')} select crm.opd_undo(v) from t_v;`, now)).toEqual(['link https://meet.example.org/abc-defg', 'booked', 'booking booked | visit cancelled by video let go']); });
  it('is no visit to the house: not on the wall, no token, no place', () => {
    const wall = `${as('91')} select 'wall ' || count(*) from t_v t, jsonb_array_elements(crm.wall_now('opd', '${SHILAJ}') -> 'doctors') d, jsonb_array_elements(coalesce(d -> 'now', '[]'::jsonb)) n where (n ->> 't')::int = (select token_no from crm.opd_visit where id = t.v) and d ->> 'name' = (select full_name from crm.consultant where id = t.doc);`;
    expect(tx(start(), link, begins(), wall, `reset role; select 'ticket ' || coalesce(crm_private.ticket_of(p), 'none') || ', here ' || (select count(*) from crm_private.here_now(array['${SHILAJ}'::uuid]) h where h.person_id = t.p) from t_v t;`)).toEqual(['link https://meet.example.org/abc-defg', 'wall 0', 'ticket none, here 0']);
  });
});

describe.skipIf(!DB)('the evening of a video visit', () => {
  const earlier = "now() - interval '2 hours'";
  it('the patient was in the call and nobody has written it down: the visit is made and asked about, and nobody calls "you did not come"', () => {
    expect(tx(start('TELECONSULT', earlier), link, joins, evening, now, tasks('OPD_ADVICE_MISSING'), tasks('NO_SHOW_CALLBACK'))).toEqual(['joins https://meet.example.org/abc-defg', 'booking arrived | visit waiting by video', 'OPD_ADVICE_MISSING: The patient was in the video call: fill in what happened (front_desk, open)', 'NO_SHOW_CALLBACK: none']);
  });
  it('the patient was in the call and the doctor was not: the call says sorry, and the history does not say that the patient left', () => {
    const none = `reset role; update t_v set v = (select id from crm.opd_visit where appointment_id = t_v.ap); ${step('91', 'left_unseen')}`;
    const says = `${as('95')} select 'script ' || (crm.call_card(k.id) -> 'script' ->> 'title') from crm.task k, t_v t where k.person_id = t.p and k.title like 'The doctor was not%';`;
    const story = `${as('91')} select 'history ' || string_agg(x ->> 'kind', ', ' order by x ->> 'kind') from t_v t, jsonb_array_elements(crm.chart(t.p) -> 'log') x where x ->> 'part' = 'visits';`;
    const lost = `reset role; select 'seen as a loss: ' || (select u.unseen_at = u.arrived_at from crm.opd_visit u where u.id = t.v) || ', waited ' || coalesce((select e.payload ->> 'waited_minutes' from crm.event e where e.subject_id = t.v and e.name = 'opd.visit.left_unseen'), 'nothing') from t_v t;`;
    expect(tx(start('TELECONSULT', earlier), link, joins, evening, none, now, tasks('VISIT_BOOK'), says, story, lost)).toEqual(['joins https://meet.example.org/abc-defg', 'booking completed | visit cancelled by video', 'VISIT_BOOK: The doctor was not in the video call: call and give a new time (call_centre_agent, open)',
      'script The doctor was not in the video call: say sorry and give a time', 'history booked, video_unseen', 'seen as a loss: true, waited nothing']);
  });
  it('stands in the history as a video visit, and as a missed call when the patient was not there', () => {
    const story = `${as('91')} select string_agg(x ->> 'kind', ', ' order by x ->> 'kind') || coalesce(', in the OPD ' || (crm.chart((select p from t_v)) -> 'facts' -> 'in_opd' ->> 'token'), '') from t_v t, jsonb_array_elements(crm.chart(t.p) -> 'log') x where x ->> 'part' = 'visits';`;
    expect(tx(start(), link, begins(), story)).toEqual(['link https://meet.example.org/abc-defg', 'booked, video_visit']); expect(tx(start('TELECONSULT', earlier), link, evening, story)).toEqual(['booked, video_missed']); expect(tx(start('NEW', earlier), evening, story)).toEqual(['booked, missed']);
  });
  it('the patient was not in the call: called the next day, and the call says so', () => { expect(tx(start('TELECONSULT', earlier), link, evening, now, tasks('NO_SHOW_CALLBACK'))).toEqual(['booking no_show | visit none', 'NO_SHOW_CALLBACK: Was not in the video call: call and give a new time (call_centre_agent, open)']); });
  it('there was no link: the call says whose fault it was', () => { expect(tx(start('TELECONSULT', earlier), evening, tasks('NO_SHOW_CALLBACK'))).toEqual(['NO_SHOW_CALLBACK: The video visit had no call link: call and give a new time (call_centre_agent, open)']); });
  it('the doctor found nobody there and the patient did not come back: also called', () => { expect(tx(start(), link, joins, begins(), step('92', 'not_here'), at(earlier), evening, now)).toEqual(['joins https://meet.example.org/abc-defg', 'link https://meet.example.org/abc-defg', 'booking no_show | visit cancelled by video let go']); });
  it('of a patient who came to the hospital after all is no video visit any more on the page of the appointment', () => {
    const page = `${as('91')} select 'page ' || coalesce(crm.appointment_page(ap) -> 'tele' ->> 'video', 'no call') from t_v;`;
    expect(tx(start(), link, page, `${as('91')} select crm.opd_check_in(ap) is null from t_v;`, page, now)).toEqual(['page true', 'page no call', 'booking arrived | visit waiting']); expect(tx(start(), link, begins(), page)).toEqual(['link https://meet.example.org/abc-defg', 'page true']);
  });
  it('the patient came to the house after all: the booking is used, and no second visit is made', () => {
    const besides = `reset role; select crm_private.opd_new_visit('${SHILAJ}', p, null, null, doc, true, null) is null from t_v;`; const count = `reset role; select count(*) from crm.opd_visit v, t_v t where v.person_id = t.p;`;
    expect(tx(start('TELECONSULT', earlier), link, joins, besides, evening, now, count)).toEqual(['joins https://meet.example.org/abc-defg', 'booking completed | visit waiting let go', '1']);
  });
  it('an ordinary visit ends as before', () => { expect(tx(start('NEW', earlier), evening, now, tasks('NO_SHOW_CALLBACK'))[1]).toMatch(/^NO_SHOW_CALLBACK: Did not come: call \(call_centre_agent, open\)$/); });
});

describe.skipIf(!DB)('the link of a video visit', () => {
  const tomorrow = "((crm_private.today_ist() + 1) + time '11:00') at time zone 'Asia/Kolkata'"; const nextWeek = "((crm_private.today_ist() + 7) + time '11:00') at time zone 'Asia/Kolkata'"; const hour = 'reset role; select crm_private.day_before_calls() is null;';
  it('is asked of the front desk when it is missing the day before, and the question goes when it is made', () => {
    expect(tx(start('TELECONSULT', tomorrow), tasks('VIDEO_LINK'), link, tasks('VIDEO_LINK'))).toEqual(['VIDEO_LINK: Make the link for the video visit (front_desk, open)', 'VIDEO_LINK: Make the link for the video visit (front_desk, done)']);
  });
  it('is asked for by the hourly round when the visit was booked long before, and only once', () => {
    expect(tx(start('TELECONSULT', nextWeek), tasks('VIDEO_LINK'), hour, tasks('VIDEO_LINK'), at(tomorrow), hour, hour, tasks('VIDEO_LINK'))).toEqual(['VIDEO_LINK: none', 'VIDEO_LINK: none', 'VIDEO_LINK: Make the link for the video visit (front_desk, open)']);
  });
  it('is not asked for when it is there, for an ordinary visit, or after the booking is cancelled or moved away', () => {
    expect(tx(start('NEW', tomorrow), hour, tasks('VIDEO_LINK'))).toEqual(['VIDEO_LINK: none']);
    const gone = `${as('91')} select crm.appointment_cancel(ap, (select code from crm.lost_reason where applies_to = 'appointment' and active and deleted_at is null and code <> 'APPT_DIED' order by display_order limit 1), null) is null from t_v;`;
    expect(tx(start('TELECONSULT', tomorrow), gone, tasks('VIDEO_LINK'))).toEqual(['VIDEO_LINK: Make the link for the video visit (front_desk, cancelled)']);
  });
  it('is due half an hour before a visit of today', () => { expect(tx(start('TELECONSULT', "now() + interval '90 minutes'"), `reset role; select round(extract(epoch from k.due_at - now()) / 60) <= 60 or crm_private.work_time(k.owner_role_id, k.centre_id, now(), 60) = k.due_at from crm.task k join crm.task_type y on y.id = k.task_type_id, t_v t where y.code = 'VIDEO_LINK' and k.person_id = t.p;`, `select 'checked';`)).toEqual(['checked']); });
  it('works for the patient from 15 minutes before until three hours after, and while the visit goes on', () => {
    expect(tx(start('TELECONSULT', "now() + interval '16 minutes'"), link, page, joins)).toEqual(['page false true', 'joins no']); expect(tx(start(), link, page)).toEqual(['page true false']);
    expect(tx(start('TELECONSULT', "now() - interval '2 hours'"), link, page)).toEqual(['page true false']); expect(tx(start('TELECONSULT', "now() - interval '4 hours'"), link, page, joins)).toEqual(['page false false', 'joins no']);
    expect(tx(start(), link, begins(), page, joins)).toEqual(['link https://meet.example.org/abc-defg', 'page true false', 'joins https://meet.example.org/abc-defg']);
    const over = `reset role; update crm.opd_visit set status = 'consult_done', consult_ended_at = now() where id = (select v from t_v);`; expect(tx(start(), link, begins(), over, page, joins)).toEqual(['link https://meet.example.org/abc-defg', 'page false false', 'joins no']);
  });
  it('goes with the booking when that is moved', () => {
    const lapsed = `reset role; update crm.teleconsult set link_expires_at = now() - interval '1 day' where appointment_id = (select ap from t_v);`; expect(tx(start(), link, lapsed, page)).toEqual(['page true false']); expect(tx(start('TELECONSULT', "now() - interval '3 days'"), link, lapsed, page)).toEqual(['page gone']);
  });
  it('is made anew for the patient without asking the doctor again', () => {
    const anew = `${as('91')} update t_v set tok = crm.teleconsult_set(ap, '');`; expect(tx(start(), link, anew, joins)).toEqual(['joins https://meet.example.org/abc-defg']); expect(tx(start(), anew).join()).toMatch(/Paste the full call link/);
  });
  it('can be changed while the visit goes on, and the old one of the patient stops', () => {
    expect(tx(start(), link, begins(), `create temporary table t_old as select tok from t_v; grant all on t_old to anon;`, link, joins, `set local role anon; select 'old ' || coalesce(crm.api_teleconsult_join(tok), 'no') from t_old;`).slice(1)).toEqual(['joins https://meet.example.org/abc-defg', 'old no']);
  });
});

describe.skipIf(!DB)('a second opinion or a video booking at the front desk', () => {
  const desk = `${as('91')} select 'on video ' || (b ->> 'video') from t_v t, jsonb_array_elements(crm.check_in_desk('${SHILAJ}', false) -> 'booked') b where (b ->> 'id')::uuid = t.ap;`; const flow = `${as('91')} select 'on video ' || (b ->> 'video') from t_v t, jsonb_array_elements(crm.opd_flow('${SHILAJ}') -> 'expected') b where (b ->> 'id')::uuid = t.ap;`;
  const comes = `${as('91')} update t_v set v = crm.opd_check_in(ap);`;
  it('a second opinion in the house is checked in like any visit', () => { expect(tx(start('SECOND_OPINION'), desk, flow, comes, now)).toEqual(['on video false', 'on video false', 'booking arrived | visit waiting']); });
  it('with a call link it is a video visit', () => { expect(tx(start('SECOND_OPINION'), link, desk, flow, begins(), now)).toEqual(['on video true', 'on video true', 'link https://meet.example.org/abc-defg', 'booking arrived | visit in_consult by video']); });
  it('a patient with a video booking who stands at the desk is known there, and gets a token', () => {
    const known = `${as('91')} select 'booked ' || jsonb_array_length(crm.check_in_person(p, '${SHILAJ}') -> 'booked') || ' ' || (crm.check_in_person(p, '${SHILAJ}') -> 'booked' -> 0 ->> 'video') from t_v;`; expect(tx(start(), link, known, comes, now, page)).toEqual(['booked 1 true', 'booking arrived | visit waiting', 'page false false']);
  });
  it('the doctor sees it as a video visit, and that the patient is in the call', () => {
    const day = `${as('92')} select concat_ws(' | ', 'video ' || (e ->> 'video'), 'link ' || ((e -> 'call') <> 'null'::jsonb), 'joined ' || ((e -> 'call' ->> 'joined_at') is not null)) from t_v t, jsonb_array_elements(crm.doctor_day() -> 'expected') e where (e ->> 'id')::uuid = t.ap;`;
    const side = `${as('92')} select concat_ws(' | ', 'open ' || (c -> 'call' ->> 'open'), coalesce(c -> 'call' ->> 'url', 'no link'), coalesce('phone ' || (c -> 'call' ->> 'phone'), 'no phone'), 'may ' || (c -> 'call' ->> 'may')) from (select crm.coming_page(ap) as c from t_v) z;`;
    expect(tx(start(), day, side, link, day, joins, day, side)).toEqual(['video true | link false | joined false', 'open true | no link | phone +919812377001 | may true', 'video true | link true | joined false', 'joins https://meet.example.org/abc-defg', 'video true | link true | joined true', 'open true | https://meet.example.org/abc-defg | no phone | may true']);
    expect(tx(start('TELECONSULT', "now() + interval '20 minutes'"), link, side)).toEqual(['open false | no link | no phone | may true']);
  });
});
