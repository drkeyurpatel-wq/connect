/**
 * The desk screens: looking up a patient, a patient who is calling, and an emergency whose name nobody knows.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString()}`; } };
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}';`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');

/** A patient of Shilaj with an age, a town and a number of his own. */
const WHO = `create temporary table t_p as select p.id, p.health1_id as h1, p.name_normalised as name, split_part(p.name_normalised, ' ', 1) as first, split_part(p.name_normalised, ' ', 2) as last, crm_private.age_of(p.date_of_birth) as age, coalesce(p.city, '') as city, right(p.mobile_masked, 4) as e4, c.value as mobile
  from crm.person p join crm.person_contact c on c.person_id = p.id and c.kind = 'mobile' and c.is_primary and c.deleted_at is null where p.centre_id = '${SHILAJ}' and p.deleted_at is null and p.date_of_birth is not null and p.city is not null and p.name_normalised ~ '^[a-z]{4,} [a-z]{4,}$'
    and (select count(*) from crm.person_contact x where x.value = c.value) = 1 order by p.id limit 1;`;
const found = (q: string) => `select (r -> 'rows' -> 0 ->> 'person_id' = (select id::text from t_p)) || '|' || (r ->> 'total')::int from (select crm.patient_find(${q}, '${SHILAJ}') r) x;`;

describe.skipIf(!DB)('finding a patient', () => {
  it('by number, by its last four digits, and by Health1 ID', () => {
    expect(tx(WHO, as('91'), found('(select mobile from t_p)'), found('(select right(mobile, 10) from t_p)'), found('(select h1 from t_p)'))).toEqual(['true|1', 'true|1', 'true|1']);
    expect(tx(WHO, as('91'), `select exists (select 1 from jsonb_array_elements(crm.patient_find((select e4 from t_p), '${SHILAJ}') -> 'rows') r where r ->> 'person_id' = (select id::text from t_p))::text;`)).toEqual(['true']);
  });
  it('a name is narrowed by age, town and last digits, in any order', () => {
    const n = (q: string) => Number(tx(WHO, as('91'), `select crm.patient_find(${q}, '${SHILAJ}') ->> 'total' from t_p;`)[0]);
    const name = n('first'); expect(name).toBeGreaterThan(1);
    const both = n(`first || ' ' || last`); expect(both).toBeLessThanOrEqual(name); expect(both).toBeGreaterThan(0);
    expect(n(`last || ' ' || age || ' ' || first`)).toBeLessThanOrEqual(both); expect(n(`first || ' ' || lower(split_part(city, ' ', 1))`)).toBeLessThanOrEqual(name);
    expect(tx(WHO, as('91'), found(`(select first || ' ' || last || ' ' || e4 from t_p)`))).toEqual(['true|1']);
    expect(tx(WHO, as('91'), found(`(select e4 || ' ' || age || ' ' || last || ', ' || first || ' ' || city from t_p)`))).toEqual(['true|1']);
  });
  it('a name spelt a little differently is found', () => {
    expect(tx(WHO, as('91'), `select exists (select 1 from jsonb_array_elements(crm.patient_find((select first || ' ' || overlay(last placing 'h' from 3) || ' ' || age from t_p), '${SHILAJ}') -> 'rows') r where r ->> 'person_id' = (select id::text from t_p))::text;`)).toEqual(['true']);
  });
  it('a doctor finds only his own patients, security nobody', () => {
    expect(tx(as('92'), `select count(*) from jsonb_array_elements(crm.patient_find('patel', '${SHILAJ}') -> 'rows') r where not crm_private.is_own_patient((r ->> 'person_id')::uuid);`)).toEqual(['0']);
    expect(tx(as('74'), `select crm.patient_find('patel', '${SHILAJ}');`).join()).toMatch(/not allowed/);
  });
});

const CALL = (extra: string) => `select r ->> 'lead_id' || '|' || coalesce(r ->> 'answer', '-') from (select crm.enquiry_take(jsonb_build_object('full_name', 'Zz Caller Test', 'mobile', '9000011122', 'centre_id', '${SHILAJ}', 'source_code', 'INBOUND_CALL', 'kind', 'call', 'concern', 'Knee pain'${extra}) ) r) x;`;
const lead = `(select l.id from crm.lead l join crm.person p on p.id = l.person_id where p.full_name = 'Zz Caller Test' order by l.created_at desc limit 1)`;
const leadState = `select (closed_at is not null) || '|' || (contacted_at is not null) || '|' || (owner_staff_id = (select id from crm.staff where mobile = '+919000000095')) || '|' || (select count(*) from crm.task k where k.subject_id = l.id and k.status = 'open') from crm.lead l where l.id = ${lead};`;
const slot = `(select jsonb_build_object('slot', s.slot_start, 'consultant_id', c.id) from crm.consultant c, generate_series(1, 6) d, crm.appointment_slots(c.id, '${SHILAJ}', crm_private.today_ist() + d) s where c.staff_id = (select id from crm.staff where mobile = '+919000000092') and s.booked < s.capacity order by s.slot_start limit 1)`;

describe.skipIf(!DB)('a patient is calling', () => {
  it('the screen gets the free doctors, the words and the reasons; other desks get nothing', () => {
    expect(tx(as('95'), `select (jsonb_array_length(d -> 'week' -> 'doctors') > 0) || '|' || ((d -> 'words' -> 'knee') is not null) || '|' || (jsonb_array_length(d -> 'reasons') > 3) || '|' || (d ->> 'centre') from (select crm.enquiry_desk() d) x;`)).toEqual([`true|true|true|${SHILAJ}`]);
    expect(tx(as('72'), `select coalesce(crm.enquiry_desk()::text, 'nothing');`)).toEqual(['nothing']);
  });
  it('without an answer the enquiry stays with whoever took the call, with one thing to do', () => {
    expect(tx(as('95'), CALL(''), leadState).slice(1)).toEqual(['false|false|true|1']);
  });
  it('a visit is booked in the same step, and the call counts as one from the patient', () => {
    expect(tx(as('95'), CALL(`, 'answer', 'book', 'a', ${slot}`), leadState, `select status || '|' || (person_id = (select person_id from crm.lead where id = ${lead})) from crm.appointment where lead_id = ${lead};`, `select direction || '|' || disposition_code from crm.call where lead_id = ${lead};`).slice(1)).toEqual(['false|true|true|0', 'booked|true', 'in|spoke']);
  });
  it('call again and not interested', () => {
    expect(tx(as('95'), CALL(`, 'answer', 'again', 'a', jsonb_build_object('at', now() + interval '1 day')`), `select tt.code || '|' || (k.due_at::date = (now() + interval '1 day')::date) from crm.task k join crm.task_type tt on tt.id = k.task_type_id where k.subject_id = ${lead} and k.status = 'open';`).slice(1)).toEqual(['LEAD_CALLBACK|true']);
    expect(tx(as('95'), CALL(`, 'answer', 'not_interested', 'a', '{"reason": "QUESTION_ONLY", "note": "OPD timings"}'::jsonb`), leadState).slice(1)).toEqual(['true|false|true|0']);
    expect(tx(as('95'), CALL(`, 'answer', 'again'`)).join()).toMatch(/Pick when to call again/); expect(tx(as('95'), CALL(`, 'answer', 'maybe'`)).join()).toMatch(/Pick what was agreed/);
  });
  it('a second call of the same patient does not make a second enquiry, and a booking still goes through', () => {
    expect(tx(as('95'), CALL(''), CALL(`, 'answer', 'book', 'a', ${slot}`), `select count(*) from crm.lead where person_id = (select person_id from crm.lead where id = ${lead});`, `select count(*) from crm.appointment where lead_id = ${lead} and status = 'booked';`).slice(2)).toEqual(['1', '1']);
  });
  it('words are learnt from many patients in their own sentences, not from one ready-made message, and a word set by hand stays', () => {
    // Nine patients say "zzqual" each in their own words; nine send the same message with "zzready" in it.
    const nine = (word: string, own: boolean) => `insert into crm.lead (centre_id, person_id, speciality_id, concern_text, source_id, created_by) select '${SHILAJ}', x.id, (select id from crm.speciality where code = 'urology'), ${own ? `(array['since long','at night','after food','while walking','very bad','in the car','with fever','for my uncle','once more'])[x.n] || ' ${word}'` : `'please call me about ${word}'`}, (select id from crm.source where code = 'INBOUND_CALL'), (select id from crm.staff where mobile = '+919000000095') from (select p.id, row_number() over (order by p.id) as n from crm.person p where p.centre_id = '${SHILAJ}' and p.deleted_at is null and not p.is_training limit 9) x;`;
    expect(tx(nine('zzqual', true), nine('zzready', false), `update crm.speciality_word set speciality_id = (select id from crm.speciality where code = 'joint_replacement') where word = 'knee' and deleted_at is null; select crm_private.speciality_words_learn() > 0;`,
      `select w.word || '|' || s.code || '|' || w.fixed || '|' || coalesce(w.seen, 0) from crm.speciality_word w join crm.speciality s on s.id = w.speciality_id where w.word in ('knee', 'zzqual', 'zzready') and w.deleted_at is null order by 1;`,
      `select count(*) from crm.speciality_word where not fixed and deleted_at is null and (seen < 8 or share < 0.7);`)).toEqual(['knee|joint_replacement|true|0', 'zzqual|urology|false|9', '0']);
  });
  it('a manager changes the words in Settings, and what he sets stays; a unit head of one hospital and the desks only read them', () => {
    const cmd = as('94'); const back = 'reset role;'; const on = 'set local role authenticated;';
    expect(tx(cmd, on, `insert into crm.speciality_word (word, speciality_id, urgent) values ('  Zz  Ghutan ', (select id from crm.speciality where code = 'cardiology'), true); select word || '|' || fixed || '|' || urgent from crm.speciality_word where word = 'zz ghutan';`, back)).toEqual(['zz ghutan|true|true']);
    expect(tx(`insert into crm.speciality_word (word, speciality_id, fixed, seen, share) values ('zzlearnt', (select id from crm.speciality where code = 'urology'), false, 20, 0.9);`, cmd, on, `update crm.speciality_word set active = false where word = 'zzlearnt'; select fixed || '|' || active from crm.speciality_word where word = 'zzlearnt';`)).toEqual(['true|false']);
    expect(tx(cmd, on, `insert into crm.speciality_word (word, speciality_id, urgent) values ('zznothing', null, false);`)[0]).toContain('Pick a speciality');
    for (const who of ['93', '95']) expect(tx(as(who), on, `insert into crm.speciality_word (word, speciality_id) values ('zzno', (select id from crm.speciality where code = 'urology'));`)[0], who).toContain('row-level security');
    expect(tx(as('93'), on, `with x as (update crm.speciality_word set active = false where word = 'chest pain' returning 1) select 'changed ' || count(*) from x;`)).toEqual(['changed 0']);
  });
});

const IN = (extra: string) => `create temporary table t_a as select (r ->> 'person_id')::uuid as person, (r ->> 'admission_case_id')::uuid as kase, (r ->> 'admission_id')::uuid as stay from (select crm.admission_direct(jsonb_build_object('centre_id', '${SHILAJ}', 'consultant_id', (select id from crm.consultant where centre_id = '${SHILAJ}' and active and deleted_at is null order by id limit 1),
  'bed_id', (select id from crm.bed where centre_id = '${SHILAJ}' and status = 'ready' and active and deleted_at is null order by id limit 1), 'admission_type', 'emergency'${extra})) r) x;`;
const WHOTASK = `select coalesce((select k.title from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'WHO_IS_IT' and k.status = 'open' and k.person_id = (select person from t_a)), 'no task');`;

describe.skipIf(!DB)('a patient on record is calling', () => {
  const KNOWN = `create temporary table t_k as select p.id, l.id as lead, l.concern_text from crm.person p join crm.lead l on l.person_id = p.id and l.closed_at is null and l.deleted_at is null and l.centre_id = '${SHILAJ}' and l.concern_text is not null join crm.appointment a on a.lead_id = l.id and a.status = 'booked' and a.slot_start > now() and a.deleted_at is null where p.deleted_at is null and p.died_on is null order by p.id limit 1;`;
  const ring = (more: string) => `crm.enquiry_take(jsonb_build_object('person_id', (select id from t_k), 'full_name', 'Somebody Else', 'mobile', '9000033344', 'centre_id', '${SHILAJ}', 'source_code', 'INBOUND_CALL', 'kind', 'call', 'concern', 'What does the first visit cost?'${more}))`;
  it('the enquiry goes to the record that was picked, whatever number the patient calls from', () => {
    expect(tx(KNOWN, as('95'), `select (r ->> 'person_id' = (select id::text from t_k)) || '|' || (r ->> 'lead_id' = (select lead::text from t_k)) || '|' || (r ->> 'is_new_person') from (select ${ring('')} r) x;`)).toEqual(['true|true|false']);
    expect(tx(KNOWN, `select crm.enquiry_take(jsonb_build_object('person_id', (select id from t_k), 'centre_id', '${SHILAJ}', 'source_code', 'INBOUND_CALL'));`).join()).toMatch(/not allowed/);
  });
  it('a question does not close the enquiry behind a booked visit; its words are kept on the call', () => {
    expect(tx(KNOWN, as('95'), `select (r ->> 'stays') from (select ${ring(`, 'answer', 'not_interested', 'a', jsonb_build_object('reason', 'QUESTION_ONLY', 'note', 'Told the price')`)} r) x;`, `select (l.closed_at is null) || '|' || (l.concern_text = (select concern_text from t_k)) || '|' || (select c.direction || ' ' || c.note from crm.call c where c.lead_id = l.id order by c.created_at desc limit 1) from crm.lead l where l.id = (select lead from t_k);`))
      .toEqual(['true', 'true|true|in What does the first visit cost?. Told the price']);
  });
  it('and a visit that is booked is cancelled as a visit, not by closing the enquiry', () => {
    expect(tx(KNOWN, as('95'), `select ${ring(`, 'answer', 'not_interested', 'a', jsonb_build_object('reason', 'PRICE')`)};`).join()).toMatch(/A visit is booked for this patient/);
  });
});

describe.skipIf(!DB)('an emergency', () => {
  it('comes in without a name or number, and the desk is asked to find out', () => {
    expect(tx(as('96'), IN(`, 'unknown', true, 'gender', 'male', 'age', 40, 'what', 'Road accident, head injury'`), `select full_name || '|' || (mobile_masked is null) || '|' || crm_private.age_of(date_of_birth) || '|' || (unknown_since is not null) from crm.person where id = (select person from t_a);`, WHOTASK, `select procedure_text from crm.admission_case where id = (select kase from t_a);`, `select status from crm.admission where id = (select stay from t_a);`))
      .toEqual(['Unknown man|true|40|true', 'Find out who this is: Unknown man, about 40', 'Road accident, head injury', 'admitted']);
  });
  it('the name and number end it; an unknown name or half a number does not', () => {
    const at = IN(`, 'unknown', true, 'gender', 'female'`);
    expect(tx(as('96'), at, `select crm.person_named(person, '{"full_name": "Unknown", "mobile": "9000011133"}') from t_a;`).join()).toMatch(/Enter the patient's name/); expect(tx(as('96'), at, `select crm.person_named(person, '{"full_name": "Hansa Zztest", "mobile": "90000"}') from t_a;`).join()).toMatch(/all 10 digits/);
    expect(tx(as('96'), at, `select crm.person_named(person, '{"full_name": "Hansa Zztest", "mobile": "9000011133", "age": 52}') ->> 'status' from t_a;`, `select full_name || '|' || crm_private.age_of(date_of_birth) || '|' || dob_estimated || '|' || coalesce(unknown_since::text, 'known') || '|' || right(mobile_masked, 4) from crm.person where id = (select person from t_a);`, WHOTASK)).toEqual(['saved', 'Hansa Zztest|52|true|known|1133', 'no task']);
    expect(tx(as('96'), at, `select crm.person_update(person, '{"full_name": "Hansa Zztest"}') is not null from t_a;`, WHOTASK, `select crm.person_set_mobile(person, '+919000011133') is null from t_a;`, WHOTASK)).toEqual(['Find out who this is: Unknown woman', 'no task']);
  });
  it('a patient who is on record is recognised, and the stay moves to that record', () => {
    const at = WHO + as('96') + IN(`, 'unknown', true`);
    expect(tx(at, `select r ->> 'status' || '|' || (r -> 'matches' -> 0 ->> 'person_id' = (select id::text from t_p)) from (select crm.person_named(a.person, jsonb_build_object('full_name', p.name, 'mobile', p.mobile)) r from t_a a, t_p p) x;`)).toEqual(['on_record|true']);
    expect(tx(at, `select crm.person_named(a.person, jsonb_build_object('same_as', p.id)) ->> 'status' from t_a a, t_p p;`, `select (person_id = (select id from t_p)) || '|' || status from crm.admission where id = (select stay from t_a);`, `select count(*) from crm.task where person_id in (select person from t_a union select id from t_p) and title like 'Find out who%' and status = 'open';`, `select count(*) from crm.line_row where person_id = (select person from t_a) and open;`, `select (count(*) > 0)::text from crm.line_row where person_id = (select id from t_p) and kind = 'stay' and open;`)).toEqual(['joined', 'true|admitted', '0', '0', 'true']);
  });
  it('joining two ordinary records stays a step of the managers', () => {
    expect(tx(WHO, as('96'), `select crm.person_merge((select id from t_p), (select id from crm.person where deleted_at is null and unknown_since is null and id <> (select id from t_p) order by id limit 1), 'Test');`).join()).toMatch(/not allowed to merge/);
  });
  it('who needs an operation is written down as such', () => {
    expect(tx(as('96'), IN(`, 'full_name', 'Zz Appendix Test', 'mobile', '9000011144', 'what', 'Acute appendicitis', 'needs_theatre', true`), `select needs_theatre || '|' || procedure_text from crm.admission_case where id = (select kase from t_a);`)).toEqual(['true|Acute appendicitis']);
  });
  it('the page shows doctors, free beds and the hospitals of the desk; other desks get nothing', () => {
    expect(tx(as('96'), `select (jsonb_array_length(d -> 'doctors') > 0) || '|' || (jsonb_array_length(d -> 'beds') > 0) || '|' || jsonb_array_length(d -> 'centres') from (select crm.direct_desk() d) x;`)).toEqual(['true|true|1']);
    expect(tx(as('95'), `select coalesce(crm.direct_desk()::text, 'nothing');`)).toEqual(['nothing']);
  });
});
