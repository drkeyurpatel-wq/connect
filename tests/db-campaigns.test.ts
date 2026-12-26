/**
 * From the first click: the numbers of the campaigns open exactly the patients they were counted from, whatever they are compared by, and an
 * enquiry from a public page reaches the hospital the patient chose. Needs the test copy (docs/LOCAL_TEST_COPY.md); skipped without it.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; const VASTRAL = 'a407f740-eee1-4928-a7fa-33d5f66ba3e5';
const run = (sql: string) => execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where mobile = '+9190000000${last2}'), 'role', 'authenticated')::text, true) is null; set local role authenticated;`;
const lines = (last2: string, ...sql: string[]) => run(`begin; ${as(last2)} ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const refused = (last2: string, sql: string): string => { try { lines(last2, sql); return ''; } catch (e) { return String((e as { stderr?: Buffer }).stderr); } };
/** As somebody who is not signed in; everything rolls back. */
const outside = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const D = 'crm_private.today_ist()'; const P = (more = '') => `jsonb_build_object('from', ${D} - 29, 'to', ${D}${more})`;

describe.skipIf(!DB)('the campaigns', () => {
  for (const [who, where] of [['94', 'all hospitals'], ['93', 'one hospital']] as const) {
    it(`opens for every number the patients it was counted from: ${where}`, () => {
      const wrong = lines(who, `with a as materialized (select crm.campaigns(${P()}) -> 'all' -> 'now' as v), n(step, n) as (select x.s, x.n from a, lateral (values ('leads', (v ->> 'leads')::int), ('silent', (v ->> 'leads')::int - (v ->> 'spoken')::int), ('spoken', (v ->> 'spoken')::int),
          ('unbooked', (v ->> 'spoken')::int - (v ->> 'booked')::int), ('booked', (v ->> 'booked')::int), ('absent', (v ->> 'booked')::int - (v ->> 'came')::int - (v ->> 'coming')::int), ('came', (v ->> 'came')::int), ('advised', (v ->> 'advised')::int), ('undecided', (v ->> 'advised')::int - (v ->> 'admitted')::int), ('admitted', (v ->> 'admitted')::int)) x(s, n)),
        l as materialized (select n.step, n.n, (crm.campaign_patients(${P()} || jsonb_build_object('step', n.step)) ->> 'found')::int as found from n) select step || ': ' || n || ' and ' || found from l where n is distinct from found;`);
      expect(wrong).toEqual([]);
    });
    it(`opens the patients of each row, and all rows together are everybody: ${where}`, () => {
      const wrong = lines(who, `with b(by) as (values ('campaign'), ('source'), ('speciality'), ('hospital')), c as materialized (select b.by, crm.campaigns(${P()} || jsonb_build_object('by', b.by)) as v from b),
        r as materialized (select c.by, r.r ->> 'key' as key, (r.r ->> 'leads')::int as leads, (r.r ->> 'came')::int as came from c, jsonb_array_elements(c.v -> 'rows') r(r)),
        t as (select c.by || ' adds up to ' || (select sum(r.leads) from r where r.by = c.by) || ', not ' || (c.v -> 'all' -> 'now' ->> 'leads') as w from c where (select sum(r.leads) from r where r.by = c.by) is distinct from (c.v -> 'all' -> 'now' ->> 'leads')::int),
        o as (select r.by || ' ' || r.key || ': ' || r.came || ' and ' || x.found as w from (select * from (select r.*, row_number() over (partition by r.by order by r.leads desc) as n from r) z where z.n in (1, 4)) r, lateral (select (crm.campaign_patients(${P()} || jsonb_build_object('by', r.by, 'key', r.key, 'step', 'came')) ->> 'found')::int as found) x where x.found is distinct from r.came)
        select w from t union all select w from o;`);
      expect(wrong).toEqual([]);
    });
  }
  it('says the same cost whatever is compared, and shares a campaign for all hospitals by its enquiries', () => {
    const costs = lines('94', `select distinct (crm.campaigns(${P()} || jsonb_build_object('by', b)) -> 'all' -> 'now' ->> 'spend') || '|' || (crm.campaigns(${P()} || jsonb_build_object('by', b)) -> 'all' -> 'now' ->> 'paid_leads') from unnest(array['campaign', 'source', 'speciality', 'hospital']) b;`);
    expect(costs).toHaveLength(1);
    const off = lines('94', `with h as (select sum((r ->> 'spend')::numeric) as n from jsonb_array_elements(crm.campaigns(${P(", 'by', 'hospital'")}) -> 'rows') r), c as (select sum((crm.campaigns(${P()} || jsonb_build_object('centre', ce.id)) -> 'all' -> 'now' ->> 'spend')::numeric) as n from crm.centre ce where ce.active and ce.deleted_at is null)
      select abs(h.n - (crm.campaigns(${P()}) -> 'all' -> 'now' ->> 'spend')::numeric) < 10 and abs(c.n - h.n) < 20 is not true as bad, 'x' || (abs(h.n - c.n) < 20) from h, c;`);
    expect(off[0]).toMatch(/xtrue$/);
  });
  it('looks at the days before as they stood just as long after them', () => {
    const [before, seen] = lines('94', `select crm.campaigns(${P()}) -> 'all' -> 'before' ->> 'came';`).concat(run(`select count(*) from crm_private.campaign_rows(array(select id from crm.centre), ${D} - 59, ${D} - 30) r where r.came_at < now() - interval '30 days'`));
    expect(before).toBe(seen);
  });
  it('has amounts of patients only for roles that may see money, and is closed to desks and doctors', () => {
    expect(lines('60', `select (crm.campaigns(${P()}) ->> 'money') || (select count(*) from jsonb_path_query(crm.campaigns(${P()}), '$.**.value ? (@ != null)'));`)).toEqual(['false0']);
    expect(refused('91', `select crm.campaigns(${P()});`)).toMatch(/not allowed/); expect(refused('92', `select crm.campaigns(${P()});`)).toMatch(/not allowed/); expect(refused('91', `select crm.campaign_patients(${P()});`)).toMatch(/not allowed/);
    expect(refused('67', `select crm.campaign_patients(${P()} || '{"export":true}');`)).toMatch(/downloads/);
  });
  it('writes down whose names were shown', () => {
    const left = lines('94', `with x as materialized (select crm.campaign_patients(${P(", 'step', 'admitted'")}) as v) select set_config('t.pid', (select x.v -> 'rows' -> 0 ->> 'pid' from x), true);`, `reset role; select 'seen ' || count(*) from crm.audit_log where person_id = current_setting('t.pid')::uuid and occurred_at > now() - interval '15 minutes' and table_name = 'campaign_patients';`);
    expect(left.at(-1)).toMatch(/^seen [1-9]/);
  });
});

describe.skipIf(!DB)('an enquiry from a public page', () => {
  const code = `'dheart'`; const mob = '+919812300077';
  const ask = (more = '') => `crm.api_enquiry(jsonb_build_object('code', ${code}, 'full_name', 'Practice Walk Patel', 'mobile', '${mob}', 'consent', true, 'concern', 'Chest pain', 'language', 'gu'${more}))`; const anon = `set local role anon;`;
  it('names what is missing by a word, so the page can say it in its own language', () => {
    expect(outside(anon, `select ${ask()} ->> 'error';`, `select crm.api_enquiry(jsonb_build_object('code', ${code})) ->> 'error';`, `select crm.api_enquiry(jsonb_build_object('code', ${code}, 'consent', true, 'full_name', 'Practice', 'mobile', '12')) ->> 'error';`)).toEqual(['centre', 'consent', 'mobile']);
  });
  it('goes to the hospital the patient chose, with the wished day, the language and the speciality of the ad', () => {
    const got = outside(anon, `select ${ask(`, 'centre', '${VASTRAL}', 'day', (${D} + 2)::text, 'part', 'morning'`)} ->> 'ok';`.replaceAll(D, '((now() at time zone \'Asia/Kolkata\')::date)'), `reset role; select (l.centre_id = '${VASTRAL}')::text || '|' || (l.wants_on = ${D} + 2)::text || '|' || l.wants_part || '|' || l.preferred_language || '|' || s.code || '|' || r.state from crm.lead l join crm.person p on p.id = l.person_id join crm.speciality s on s.id = l.speciality_id join crm_private.open_item r on r.id = l.id where p.full_name = 'Practice Walk Patel';`);
    expect(got).toEqual(['true', 'true|true|morning|gu|cardiology|Wants to come on']);
  });
  it('asked twice: the call is due now, and what is new is added to what was said', () => {
    const got = outside(`select ${ask(`, 'centre', '${SHILAJ}'`)} ->> 'ok';`, `update crm.task set due_at = now() + interval '3 days' where subject_type = 'lead' and subject_id = (select l.id from crm.lead l join crm.person p on p.id = l.person_id where p.full_name = 'Practice Walk Patel') and status = 'open';`,
      `select ${ask(`, 'centre', '${SHILAJ}'`).replace("'Chest pain'", "'Also breathless'")} ->> 'ok';`, `select count(*) || '|' || max(l.concern_text) || '|' || bool_and(t.due_at < now() + interval '1 hour')::text from crm.lead l join crm.person p on p.id = l.person_id join crm.task t on t.subject_id = l.id and t.status = 'open' where p.full_name = 'Practice Walk Patel';`);
    expect(got).toEqual(['true', 'true', '1|Chest pain. Also breathless|true']);
  });
  it('still arrives when the campaign was stopped, and from the form of before', () => {
    expect(outside(`update crm.campaign set active = false where code = 'DEMO-AD-HEART';`, anon, `select ${ask(`, 'centre', '${SHILAJ}'`)} ->> 'ok';`, `select crm.api_campaign_click(${code}, 'mobile') ->> 'page_slug';`)).toEqual(['true', 'demo-heart-check']);
    expect(outside(anon, `select crm.api_public_enquiry(${code}, 'Practice Walk Patel', '${mob}', 'Chest pain', true) ->> 'ok';`)).toEqual(['true']);
  });
  it('an old link still takes the number: a page that was taken down keeps its campaign, an address or a code nobody knows goes without one (0204)', () => {
    const seen = `reset role; select coalesce(k.code, 'none') || '|' || s.code || '|' || coalesce(t.landing_page_url, '-') || '|' || (l.speciality_id is not null)::text || '|' || (exists (select 1 from crm.task w where w.subject_id = l.id and w.status = 'open'))::text from crm.lead l join crm.person p on p.id = l.person_id join crm.source s on s.id = l.source_id join crm.touch t on t.lead_id = l.id left join crm.campaign k on k.id = l.campaign_id where p.full_name = 'Practice Walk Patel';`;
    const from = (c: string, page: string) => ask(`, 'centre', '${VASTRAL}', 'page', ${page}`).replace(code, c);
    expect(outside(`update crm.landing_page set status = 'draft' where slug = 'demo-heart-check';`, anon, `select crm.api_landing_page('demo-heart-check', 'mobile') is null;`, `select ${from(`''`, `'/p/demo-heart-check'`)} ->> 'ok';`, seen).slice(-2)).toEqual(['true', `DEMO-AD-HEART|${run(`select s.code from crm.source s join crm.campaign k on k.source_id = s.id where k.code = 'DEMO-AD-HEART'`)}|/p/demo-heart-check|true|true`]);
    expect(outside(anon, `select ${from(`''`, `'/p/never-was-here'`)} ->> 'ok';`, seen)).toEqual(['true', 'none|LANDING_PAGE|/p/never-was-here|false|true']);
    expect(outside(anon, `select ${from(`'zzzz9999'`, `null`)} ->> 'ok';`, seen)).toEqual(['true', 'none|LANDING_PAGE|-|false|true']);
    expect(outside(anon, `select (crm.api_enquiry_form('zzzz9999') ->> 'known') || '|' || jsonb_array_length(crm.api_enquiry_form('') -> 'centres');`)).toEqual([`false|${run(`select count(*) from crm.centre where active and deleted_at is null`)}`]);
  });
  it('a page that was never live gives nothing away, and too many at once are asked to wait', () => {
    expect(outside(`update crm.landing_page set status = 'draft', published_at = null where slug = 'demo-heart-check';`, anon, `select ${ask(`, 'centre', '${VASTRAL}', 'page', '/p/demo-heart-check'`).replace(code, `''`)} ->> 'ok';`, `reset role; select count(*) from crm.lead l join crm.person p on p.id = l.person_id where p.full_name = 'Practice Walk Patel' and l.campaign_id is null;`)).toEqual(['true', '1']);
    expect(outside(`insert into crm.touch (centre_id, person_id, source_id, kind, utm_source, occurred_at) select '${SHILAJ}', (select id from crm.person where deleted_at is null limit 1), (select id from crm.source where code = 'LANDING_PAGE'), 'form', 'link', now() from generate_series(1, 120);`, anon, `select ${ask(`, 'centre', '${VASTRAL}'`).replace(code, `''`)} ->> 'error';`, `select ${ask(`, 'centre', '${VASTRAL}'`)} ->> 'ok';`)).toEqual(['busy', 'true']);
  });
  it('through the enquiry API: a speciality is recognised however its code is written', () => {
    expect(outside(`select crm_private.lead_intake(jsonb_build_object('full_name', 'Practice Walk Patel', 'mobile', '${mob}', 'centre_id', '${SHILAJ}', 'speciality_code', 'Cardiology')) is not null;`, `select s.code from crm.lead l join crm.person p on p.id = l.person_id join crm.speciality s on s.id = l.speciality_id where p.full_name = 'Practice Walk Patel';`)).toEqual(['cardiology']);
  });
});
