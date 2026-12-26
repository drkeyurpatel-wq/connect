/**
 * What a complaint is about, from its own words (0214): the word list, one place for all complaints, the report, the list behind each number, and the warning.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { suggest, urgentWords } from '@/lib/caller';
import { G_CATEGORY, type GrievanceDesk } from '@/lib/grievance';
import { TOPIC, topicNames, topicOf } from '@/lib/topics';
import { watchAt } from '@/lib/watch';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; const VASTRAL = 'a407f740-eee1-4928-a7fa-33d5f66ba3e5';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const as = (who: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${who}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== '');
const read = (...texts: string[]) => run(`select crm_private.text_topics(x.t)::text || crm_private.text_serious(x.t)::text from unnest(array[${texts.map((t) => `'${t}'`).join(',')}]) with ordinality x(t, o) order by x.o`).split('\n');
const grieve = (centre: string, category: string, n: number, daysAgo: number) => `insert into crm.grievance (centre_id, ref_no, complainant_name, channel, category, severity, detail, received_at) select '${centre}', 'ZZ-${category}-${daysAgo}-' || g, 'Zz Somebody', 'desk', '${category}', 'minor', 'Zz complaint', now() - interval '${daysAgo} days' from generate_series(1, ${n}) g;`;

describe('the words of the warnings', () => {
  it('a warning about one kind of complaint opens these complaints', () => { expect(watchAt('TOPIC_JUMP:Staff behaviour')).toBe('/cockpit/list?of=voices&about=behaviour&days=7&tab=command'); expect(watchAt('OPD_LEFT')).toBe('/opd'); expect(watchAt('SOMETHING_ELSE')).toBeNull(); expect(watchAt(null)).toBeNull(); });
  it('has a name for every kind', () => { expect(Object.keys(TOPIC).sort()).toEqual([...Object.keys(G_CATEGORY), 'discharge'].sort()); expect(topicNames(['billing', 'nothing', 'discharge'])).toEqual(['Billing', 'Going home']); expect(topicNames(null)).toEqual([]); expect(topicOf('Billing')).toBe('billing'); expect(topicOf(undefined)).toBeNull(); });
});

describe.skipIf(!DB)('what a complaint is about', () => {
  it('is read from its words, in three languages, the clearest first', () => {
    expect(read('We waited two hours for the bill', 'The nurse shouted at my mother', 'બિલમાં ભૂલ હતી અને ત્રણ કલાક રાહ જોવી પડી', 'बाथरूम गंदा था', 'All good')).toEqual(['{waiting,billing}{}', '{nursing,behaviour}{}', '{waiting,billing}{}', '{cleanliness}{}', '{}{}']);
  });
  it('knows which words are serious', () => { expect(read('He fell from the bed', 'We go to the consumer court', 'नर्स ने गलत दवा दी')).toEqual(['{safety,room}{fell}', '{}{"consumer court",court}', '{safety,nursing}{"गलत दवा"}']); });
  it('gives the grievance desk the same words, so that the form proposes while the desk writes', () => {
    const desk = JSON.parse(tx(as('91'), `select crm.grievance_desk('${SHILAJ}');`)[0]) as GrievanceDesk; const w = desk.words ?? {}; expect(Object.keys(w).length).toBeGreaterThan(300);
    expect(suggest('Waited two hours for the final bill', w)).toMatchObject({ speciality: 'waiting' }); expect(suggest('ખાવાનું ઠંડું હતું', w)).toMatchObject({ speciality: 'food', word: 'ખાવાનું' }); expect(urgentWords('My father fell at night', w)).toEqual(['fell']); expect(suggest('It was fine', w)).toBeNull();
    expect(suggest('My father fell from the bed and nobody came for two hours', w)).toMatchObject({ speciality: 'safety', word: 'fell' });
  });
  it('counts each complaint once: feedback that became a grievance is the grievance', () => {
    const count = `select 'n ' || count(*) filter (where v.kind = 'survey') || ' ' || count(*) filter (where v.kind = 'grievance') from crm_private.voices(array['${SHILAJ}'::uuid], now() - interval '1 day', now() + interval '1 minute') v where v.person = (select id from t_p) or v.said = 'Zz Somebody';`;
    const low = `create temporary table t_p as select id from crm.person where centre_id = '${SHILAJ}' and deleted_at is null and died_on is null limit 1; create temporary table t_s as with s as (insert into crm.survey_response (centre_id, person_id, moment, score, tags, comment) select '${SHILAJ}', id, 'discharge', 3, '{BILLING}', 'Zz' from t_p returning id) select id from s;`;
    expect(tx(low, count)).toEqual(['n 1 0']);
    expect(tx(low, grieve(SHILAJ, 'billing', 1, 0), `insert into crm.service_recovery (centre_id, person_id, survey_response_id, grievance_id) select '${SHILAJ}', (select id from t_p), (select id from t_s), (select id from crm.grievance where ref_no = 'ZZ-billing-0-1') where not exists (select 1 from crm.service_recovery where survey_response_id = (select id from t_s)); update crm.service_recovery set grievance_id = (select id from crm.grievance where ref_no = 'ZZ-billing-0-1') where survey_response_id = (select id from t_s);`, count)).toEqual(['n 0 1']);
  });
  it('the number in the report is the number of lines in the list behind it', () => {
    const rows = tx(as('94'), `select r.topic || '|' || sum(r.grievances + r.feedback + r.reviews) || '|' || (select crm.behind(jsonb_build_object('of', 'voices', 'about', r.topic, 'from', crm_private.today_ist() - 29, 'to', crm_private.today_ist())) ->> 'found') from crm.report_topics(crm_private.today_ist() - 29, crm_private.today_ist(), null) r group by r.topic;`);
    expect(rows.length).toBeGreaterThan(5); for (const r of rows) { const [topic, n, found] = r.split('|'); expect(`${topic} ${found}`).toBe(`${topic} ${n}`); }
    const [g, by] = tx(as('94'), `select sum(r.grievances) from crm.report_topics(crm_private.today_ist() - 29, crm_private.today_ist(), '${SHILAJ}') r where r.topic = 'billing';`, `select crm.behind(jsonb_build_object('of', 'voices', 'about', 'billing', 'by', 'grievance', 'centre', '${SHILAJ}', 'from', crm_private.today_ist() - 29, 'to', crm_private.today_ist())) ->> 'found';`); expect(by).toBe(g);
  });
  it('warns when one kind doubles, and stays quiet when it is as usual', () => {
    const warn = `select 'warn ' || n from crm_private.watch_topics(array['${VASTRAL}'::uuid]) where who = 'Building and equipment';`; const calm = [grieve(VASTRAL, 'facility', 6, 10), grieve(VASTRAL, 'facility', 6, 16), grieve(VASTRAL, 'facility', 6, 24), grieve(VASTRAL, 'facility', 6, 31)];
    expect(tx(grieve(VASTRAL, 'facility', 6, 1), warn)).toEqual(['warn 6']); expect(tx(...calm, grieve(VASTRAL, 'facility', 6, 1), warn)).toEqual([]); expect(tx(grieve(VASTRAL, 'facility', 4, 1), warn)).toEqual([]); expect(tx(...calm, grieve(VASTRAL, 'facility', 13, 1), warn)).toEqual(['warn 13']);
    expect(tx(grieve(VASTRAL, 'facility', 9, 1), `select code || ' ' || n from crm_private.watch_now(array['${VASTRAL}'::uuid]) where code like 'TOPIC%Building%';`)).toEqual(['TOPIC_JUMP:Building and equipment 9']);
    expect(tx(grieve(VASTRAL, 'facility', 9, 1), `update crm.watch_rule set active = false where code = 'TOPIC_JUMP';`, warn)).toEqual([]);
  });
  it('reviews carry it, and a text without a known word is about something else', () => {
    expect(tx(as('94'), `select 'all ' || (select sum(n) from crm.review_topics(null) where topic = 'other') || ' = ' || (select count(*) from crm.review_live where rating <= 3 and topics = '{}' and reviewed_on > crm_private.today_ist() - 365);`)[0] ?? 'all 0 = 0').toMatch(/^all (\d+) = \1$/);
  });
  it('the report and the words are only for those who may', () => {
    for (const who of ['91', '92', '95']) expect(tx(as(who), `select * from crm.report_topics(crm_private.today_ist() - 29, crm_private.today_ist(), '${SHILAJ}');`).join()).toMatch(/not allowed/);
    expect(tx(as('91'), `insert into crm.topic_word (word, topic) values ('zz test', 'food');`).join()).toMatch(/row-level security|permission denied/); expect(tx(as('60'), `insert into crm.topic_word (word, topic) values ('  Zz  TEST ', 'food');`, `select 'added ' || word from crm.topic_word where word like 'zz%';`)).toEqual(['added zz test']);
    expect(tx(as('60'), `insert into crm.topic_word (word) values ('zz test');`).join()).toMatch(/check constraint/);
  });
});
