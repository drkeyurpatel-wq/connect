/**
 * Words of advertisements and the budget of the language model (0215): the database reads a text as the browser does, and it has the last word.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { adCheck, type AdWord } from '@/lib/ad-words';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString()}`; } };
const as = (who: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${who}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== '');
const q = (t: string) => `'${t.replace(/'/g, "''")}'`;
const C = 'c0c0c0c0-0000-4000-8000-000000000215'; const LP = 'c0c0c0c0-0000-4000-8000-000000000216';
const campaign = (centre: string | null = SHILAJ) => `insert into crm.campaign (id, name, code, kind, source_id, centre_id, active) select '${C}', 'Zz words', 'ZZ_WORDS_215', 'online', (select id from crm.source where deleted_at is null limit 1), ${centre ? `'${centre}'` : 'null'}, true;`;
const save = (p: Record<string, unknown>) => `select crm.campaign_text_save(${q(JSON.stringify(p))}::jsonb);`;
const text = (body: string, ready = true, place = 'meta_text') => save({ campaign: C, place, language: 'en', body, ready });

const TEXTS = ['We guarantee a 100 % cure! Free visit', 'Do you have knee pain? Free consultation', 'No. 1 hospital. No.1!', 'ઘૂંટણના દુખાવાનો કાયમી ઇલાજ, ૧૦૦% ગેરંટી', 'घुटने का दर्द? सबसे अच्छे डॉक्टर। मुफ्त जाँच', 'Line one best\nhospital two', 'Dr. Mehta sees you at 5.30 pm.', 'free-of-cost PAINLESS surgery', 'Walk again. Book a visit at Health1.', 'Better than other hospitals, the cheapest'];

describe.skipIf(!DB)('words of advertisements', () => {
  it('the database and the browser read every text in the same way', () => {
    const words = JSON.parse(run(`select jsonb_agg(jsonb_build_object('word', word, 'why', why, 'stop', stop)) from crm.ad_word where active and deleted_at is null`)) as AdWord[]; expect(words.length).toBeGreaterThan(100);
    const db = JSON.parse(run(`select jsonb_agg((select coalesce(jsonb_agg(c.word), '[]') from crm_private.ad_check(x.t) c) order by x.o) from unnest(array[${TEXTS.map(q).join(',')}]) with ordinality x(t, o)`)) as string[][];
    TEXTS.forEach((t, i) => expect(adCheck(t, words).map((w) => w.word), t).toEqual(db[i])); expect(db[0]).toEqual(['guarantee', '100%', 'cure', 'free']); expect(db[6]).toEqual([]);
  });
  it('drafts are read by those who work with campaigns of that hospital, or of all of them', () => {
    const VASTRAL = 'a407f740-eee1-4928-a7fa-33d5f66ba3e5'; const read = (centre: string | null, who: string) => tx(campaign(centre), `insert into crm.campaign_text (centre_id, campaign_id, place, language, body) values (${centre ? `'${centre}'` : 'null'}, '${C}', 'meta_text', 'en', 'Zz draft');`, as(who), `select count(*) from crm.campaign_text where campaign_id = '${C}';`).at(-1);
    expect(read(SHILAJ, '67')).toBe('1'); expect(read(VASTRAL, '67')).toBe('0'); expect(read(null, '67')).toBe('1'); expect(read(VASTRAL, '60')).toBe('1'); expect(read(SHILAJ, '91')).toBe('0');
  });
  it('a text that promises can be kept as a draft, but never made ready', () => {
    expect(tx(campaign(), as('67'), text('We guarantee a cure', false), `select count(*) from crm.campaign_text where campaign_id = '${C}' and ready_at is null;`).at(-1)).toBe('1');
    expect(tx(campaign(), as('67'), text('We guarantee a cure')).join(' ')).toMatch(/It says “guarantee”\. No result may be promised/);
  });
  it('a ready text names who said so, writes it to the history, and is a draft again after a change', () => {
    const r = tx(campaign(), as('67'), text('Heart care at Health1 Shilaj'), `select id from crm.campaign_text where campaign_id = '${C}' \\gset`.replace(' \\gset', ';'), `select (ready_at is not null) || ' ' || (ready_by = crm_private.current_staff_id()) from crm.campaign_text where campaign_id = '${C}';`, 'reset role;', `select count(*) from crm.event where name = 'campaign.text.ready' and subject_id = '${C}';`);
    expect(r.at(-2)).toBe('true true'); expect(r.at(-1)).toBe('1');
    const again = tx(campaign(), as('67'), text('Heart care at Health1 Shilaj'), `select crm.campaign_text_save(jsonb_build_object('id', id, 'body', 'Heart care, painless', 'ready', false)) from crm.campaign_text where campaign_id = '${C}';`, `select body || ' ' || (ready_at is null) from crm.campaign_text where campaign_id = '${C}';`); expect(again.at(-1)).toBe('Heart care, painless true');
  });
  it('works for a campaign of all hospitals too', () => { const r = tx(campaign(null), as('94'), text('Heart care')); expect(r.join(' ')).toMatch(/not allowed/); expect(tx(campaign(null), as('60'), text('Heart care')).join(' ')).not.toMatch(/ERROR/); });
  it('Google has room for 30 and 90 letters', () => { expect(tx(campaign(), as('67'), text('x'.repeat(31), true, 'google_title')).join(' ')).toMatch(/It has 31 letters\. There is room for 30/); expect(tx(campaign(), as('67'), text('x'.repeat(31), true, 'google_text')).join(' ')).not.toMatch(/ERROR/); });
  it('only marketing writes, only for its own hospital, and nobody around the check', () => {
    expect(tx(campaign(), as('93'), text('Heart care')).join(' ')).toMatch(/not allowed to write for this campaign/); expect(tx(campaign('a407f740-eee1-4928-a7fa-33d5f66ba3e5'), as('67'), text('Heart care')).join(' ')).toMatch(/not allowed/);
    expect(tx(campaign(), as('67'), `insert into crm.campaign_text (campaign_id, place, language, body, ready_at) values ('${C}', 'whatsapp', 'en', 'We guarantee', now());`).join(' ')).toMatch(/permission denied/);
    expect(tx(campaign(), as('67'), text('Heart care'), 'reset role;', as('91'), `select count(*) from crm.campaign_text where campaign_id = '${C}';`).at(-1)).toBe('0');
  });
  it('who writes the advertisement cannot change the list of words', () => { expect(tx(as('67'), `update crm.ad_word set active = false where word = 'guarantee' returning 1;`)).toEqual([]); expect(tx(as('94'), `update crm.ad_word set active = false where word = 'guarantee' returning 1;`)).toEqual(['1']); });
  it('a landing page with such a word does not go live, and a live one is not changed that way', () => {
    const page = (body: string, status = 'draft') => `insert into crm.landing_page (id, slug, title, template, language, status, centre_id, campaign_id, blocks) values ('${LP}', 'zz-words-215', 'Hearts', 'speciality', 'en', '${status}', '${SHILAJ}', '${C}', ${q(JSON.stringify([{ type: 'text', heading: 'We help', body }]))}::jsonb);`;
    expect(tx(campaign(), page('The best hospital in town'), as('67'), `select crm.landing_page_set_status('${LP}', 'published');`).join(' ')).toMatch(/The page says “best hospital”\. .* Change the words, then put it live\./);
    expect(tx(campaign(), page('Our heart doctors'), as('67'), `select crm.landing_page_set_status('${LP}', 'published');`, `select status from crm.landing_page where id = '${LP}';`).at(-1)).toBe('published');
    expect(tx(campaign(), page('Our heart doctors', 'published'), as('67'), `update crm.landing_page set blocks = '[{"type":"text","body":"We guarantee it"}]' where id = '${LP}';`).join(' ')).toMatch(/The page says “guarantee”/);
  });
  it('a promotional message template with such a word is refused, any other one is not', () => {
    const t = (promo: boolean) => tx(`insert into crm.message_template (code, name, channel, language, body, is_promotional) values ('zz_215', 'Zz', 'whatsapp', 'en', 'Guaranteed cure at Health1', ${promo}); select 'saved';`).join(' '); expect(t(true)).toMatch(/The message says/); expect(t(false)).toBe('saved');
  });
});

describe.skipIf(!DB)('the budget of the language model', () => {
  const call = (paise: number, when = 'now()') => `insert into crm.ai_call (staff_id, use, sent, outcome, tokens_in, tokens_out, created_at) select id, 'ask', 'x', 'answered', ${paise * 25}, 0, ${when} from crm.staff where mobile = '+919000000094';`;
  const limit = `update crm.ai_limit set month_paise = 1000, in_paise = 40000, out_paise = 200000, active = true; update crm.ai_call set tokens_in = 0, tokens_out = 0 where created_at >= crm_private.ai_month();`; const begin = `select crm_private.ai_call_begin('ask', null, 'How many?', null, 2000) ->> 'refuse';`;
  it('is asked while there is money left, and not any more when it is used up', () => { expect(tx(limit, call(999), as('94'), `select coalesce(crm_private.ai_call_begin('ask', null, 'How many?', null, 2000) ->> 'refuse', 'asked');`).at(-1)).toBe('asked'); expect(tx(limit, call(1000), as('94'), begin).at(-1)).toMatch(/has used up its budget for this month/); });
  it('counts this month only, and not at all when the limit is off', () => {
    expect(tx(limit, call(5000, `crm_private.ai_month() - interval '1 hour'`), as('94'), `select crm_private.ai_call_begin('ask', null, 'How many?', null, 2000) ? 'id';`).join('')).toBe(''); expect(tx(limit, call(5000), 'update crm.ai_limit set active = false;', as('94'), `select coalesce(crm_private.ai_call_begin('ask', null, 'How many?', null, 2000) ->> 'refuse', 'asked');`).at(-1)).toBe('asked');
  });
  it('managers see what it cost, nobody else does, and nobody adds a second budget', () => {
    const u = JSON.parse(tx(limit, call(1234), as('94'), 'select crm.ai_use();').at(-1)!) as { paise: number; limit: number; calls: number }; expect(u.paise).toBe(1234); expect(u.limit).toBe(1000); expect(u.calls).toBeGreaterThan(0);
    expect(tx(as('91'), 'select crm.ai_use();').join(' ')).toMatch(/not allowed/); expect(tx(as('93'), `update crm.ai_limit set month_paise = 1 returning 1;`)).toEqual([]); expect(tx(as('94'), `insert into crm.ai_limit (month_paise, in_paise, out_paise) values (1, 1, 1);`).join(' ')).toMatch(/permission denied/); expect(tx(as('91'), 'select crm_private.ai_cost(now());').join(' ')).toMatch(/permission denied/);
  });
});
