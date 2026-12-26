/**
 * Names and words in Gujarati and Hindi letters (0213): the enquiry is taken, the patient is found again whichever way the name is written, and nobody is mixed up.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== '');
const as = (who: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${who}'; set local role authenticated;`;
const ask = (name: string, mobile = '+919812300001', concern = 'x') => `select 'taken ' || (crm.api_enquiry(jsonb_build_object('full_name', '${name}', 'mobile', '${mobile}', 'consent', 'true', 'language', 'gu', 'centre', '${SHILAJ}', 'concern', '${concern}')) ->> 'ok');`;
const who = (mobile = '+919812300001') => `select p.full_name || ' = ' || p.name_normalised from crm.person p join crm.person_contact c on c.person_id = p.id where c.value = '${mobile}' and p.deleted_at is null order by p.created_at, p.full_name;`;
const latin = (names: string[]) => run(`select string_agg(crm_private.latin(x.n), '|' order by x.o) from unnest(array[${names.map((n) => `'${n}'`).join(',')}]) with ordinality x(n, o)`).split('|');

describe.skipIf(!DB)('names in their own letters', () => {
  it('are read in Latin letters as they are said', () => {
    expect(latin(['રમેશભાઈ પટેલ', 'કમલેશ', 'જગદીશ', 'હસમુખ', 'પ્રજાપતિ', 'સોલંકી', 'લક્ષ્મણ', 'કૃણાલ', 'ઝાલા', 'અંબાલાલ', 'ચંદ્ર'])).toEqual(['rameshbhai patel', 'kamlesh', 'jagdish', 'hasmukh', 'prajapati', 'solanki', 'lakshman', 'krunal', 'zala', 'ambalal', 'chandra']);
    expect(latin(['मीना देसाई', 'किरण शाह', 'कृष्णा', 'राजेंद्र', 'अनिल कुमार', 'Ramesh Patel'])).toEqual(['mina desai', 'kiran shah', 'krishna', 'rajendra', 'anil kumar', 'Ramesh Patel']);
    expect(run(`select concat_ws('|', crm_private.normalise_name('ડૉ. રમેશ પટેલ'), crm_private.normalise_name('Mr Ramesh  Patel'), coalesce(crm_private.normalise_name(' 12 '), 'none'), crm_private.normalise_name('محمد علی'))`)).toBe('ramesh patel|ramesh patel|none|محمد علی');
  });
  it('an enquiry with such a name is taken, and the name stays as the patient wrote it', () => { expect(tx(ask('રમેશ પટેલ'), who())).toEqual(['taken true', 'રમેશ પટેલ = ramesh patel']); expect(tx(ask('मीना देसाई'), who())).toEqual(['taken true', 'मीना देसाई = mina desai']); });
  it('a name in mixed letters counts as a whole, also for everybody who was on record before', () => {
    expect(run(`select crm_private.normalise_name('Ramesh પટેલ')`)).toBe('ramesh patel'); expect(tx(ask('Ramesh પટેલ'), ask('Ramesh Patel'), who())).toEqual(['taken true', 'taken true', 'Ramesh પટેલ = ramesh patel']);
    expect(run(`select count(*) from crm.person where full_name ~ U&'[\\0900-\\0AFF]' and name_normalised is distinct from crm_private.normalise_name(full_name)`)).toBe('0');
  });
  it('the same patient written both ways stays one patient, a relative with the same number becomes another', () => {
    expect(tx(ask('Ramesh Patel'), ask('રમેશ પટેલ'), who())).toEqual(['taken true', 'taken true', 'Ramesh Patel = ramesh patel']);
    expect(tx(ask('રમેશ પટેલ'), ask('કોકિલા પટેલ'), who())).toHaveLength(4);
  });
  it('the desk finds the patient by typing the name either way', () => {
    const find = (q: string) => `reset role; ${as('91')} select 'found ' || (x ->> 'name') from jsonb_array_elements(crm.patient_find('${q}', '${SHILAJ}') -> 'rows') x where x ->> 'name' in ('હરગોવિંદ ઝાલા', 'Hargovind Zala');`;
    expect(tx(ask('હરગોવિંદ ઝાલા'), find('hargovind zala'), find('હરગોવિંદ'))).toEqual(['taken true', 'found હરગોવિંદ ઝાલા', 'found હરગોવિંદ ઝાલા']); expect(tx(ask('Hargovind Zala'), find('હરગોવિંદ ઝાલા'))).toEqual(['taken true', 'found Hargovind Zala']);
    expect(tx(ask('હરગોવિંદ ઝાલા', '+919812300777'), `reset role; ${as('91')} select 'found ' || (x ->> 'name') from jsonb_array_elements(crm.patient_find('૯૮૧૨૩૦૦૭૭૭', '${SHILAJ}') -> 'rows') x;`)).toEqual(['taken true', 'found હરગોવિંદ ઝાલા']);
  });
  it('the nightly learning keeps such words whole, also where the letters of the database end at a vowel sign', () => {
    expect(run(`select regexp_split_to_table(normalize('ઘૂંટણમાં દુખાવો, 2 વર્ષ. घुटने में दर्द।', nfc), U&'[^[:alpha:]\\0900-\\0963\\0971-\\097F\\0A81-\\0AE5\\0AF9-\\0AFF]+')`).split('\n')).toEqual(['ઘૂંટણમાં', 'દુખાવો', 'વર્ષ', 'घुटने', 'में', 'दर्द']);
    expect(run(`select prosrc ~ 'a-z' or prosrc like '%''[^[:alpha:]]+''%' from pg_proc where proname = 'speciality_words_learn'`)).toBe('f');
  });
  it('the desk gets the words of patients in both letters, each with its speciality or its question', () => {
    expect(run(`select count(*) filter (where word ~ '[઀-૿]') > 80, count(*) filter (where word ~ '[ऀ-ॿ]') > 80, count(*) filter (where word ~ '[ऀ-૿]' and speciality_id is null and not urgent) from crm.speciality_word where deleted_at is null and fixed`)).toBe('t|t|0');
  });
});
