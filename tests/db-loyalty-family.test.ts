/**
 * A loyalty card covers the family as it is today (0218), also relatives who were registered after the card was issued.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== '');
const as = (who: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${who}'; set local role authenticated;`;
/** Three people: the holder, somebody with the same mobile number who comes later, and a stranger. */
const TABLE = `create temporary table t_f (who text, id uuid); grant all on t_f to authenticated;`;
const comes = (who: string, name: string, mobile: string) => `reset role; insert into t_f select '${who}', x.person_id from crm_private.person_resolve('${SHILAJ}', '${name}', '${mobile}', null, null, null, 'test', false) x;`;
const id = (who: string) => `(select id from t_f where who = '${who}')`;
const HOLDER = comes('holder', 'Zz Card Holder', '+919812399001'); const WIFE = comes('wife', 'Zz Other Name', '+919812399001'); const STRANGER = comes('stranger', 'Zz Third Person', '+919812399002');
const issue = (who: string) => `${as('93')} select 'issued' from crm.loyalty_card_issue(jsonb_build_object('person_id', ${id(who)}, 'centre_id', '${SHILAJ}', 'tier_id', (select id from crm.loyalty_tier where active and deleted_at is null order by rank limit 1), 'fee_paise', 0));`;
const card = `(select c.id from crm.loyalty_card c where c.holder_person_id = ${id('holder')})`;
const members = `reset role; select 'on the card ' || v.members || ', family known ' || (v.household_id is not null) from crm.loyalty_card_live v where v.id = ${card};`;
const add = (who: string) => `${as('93')} select 'put on' from crm.loyalty_member_change(${card}, ${id(who)}, 'add');`;

describe.skipIf(!DB)('a loyalty card and the family', () => {
  it('takes a relative who is registered after the card was issued', () => {
    expect(tx(TABLE, HOLDER, issue('holder'), members, WIFE, members, add('wife'), members)).toEqual(['issued', 'on the card 1, family known false', 'on the card 1, family known true', 'put on', 'on the card 2, family known true']);
  });
  it('is shown on the page of the relative, who is not on it yet', () => {
    expect(tx(TABLE, HOLDER, issue('holder'), WIFE, `${as('93')} select (j ->> 'card_no' is not null) || ' ' || (j ->> 'on_card') from (select crm.loyalty_for_person(${id('wife')}) as j) z;`)).toEqual(['issued', 'true false']);
  });
  it('is one for one family: no second card is sold to the relative', () => { expect(tx(TABLE, HOLDER, issue('holder'), WIFE, issue('wife')).join()).toMatch(/This family already has a loyalty card/); });
  it('does not take a stranger', () => { expect(tx(TABLE, HOLDER, issue('holder'), WIFE, STRANGER, add('stranger')).join()).toMatch(/Only family on the same record/); expect(tx(TABLE, HOLDER, STRANGER, issue('holder'), add('stranger')).join()).toMatch(/Only family on the same record/); });
  it('two who had a card each before they were one family keep both', () => {
    const later = `reset role; insert into crm.household (id, centre_id) values ('00000000-0000-4000-8000-0000000000f1', '${SHILAJ}'); update crm.person set household_id = '00000000-0000-4000-8000-0000000000f1' where id in (${id('holder')}, ${id('stranger')});`;
    expect(tx(TABLE, HOLDER, STRANGER, issue('holder'), issue('stranger'), later, members)).toEqual(['issued', 'issued', 'on the card 1, family known true']); expect(tx(TABLE, HOLDER, STRANGER, issue('holder'), issue('stranger'), later, add('stranger')).join()).toMatch(/already on a card/);
  });
});
