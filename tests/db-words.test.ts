/** Words that the database gives to the screens and to patients. Needs the test copy with the word list loaded (supabase/seed/translations.sql); skipped without it. */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { span } from '../src/lib/due';

const DB = process.env.TEST_DB ?? '';
describe.skipIf(!DB)('how long something takes', () => {
  it('reads the same beside a patient and at the head of the page', () => {
    const minutes = [0.4, 1, 29.6, 59, 60, 89, 91, 118, 600, 1439, 1440, 2580, 2879, 2880, 7000];
    const said = execFileSync('psql', [DB, '-At', '-c', `select crm_private.dur_words(m) from unnest(array[${minutes.join(',')}]::numeric[]) with ordinality u(m, o) order by o;`]).toString().trim().split('\n');
    expect(said).toEqual(minutes.map((m) => span(m * 60_000)));
  });
});

describe.skipIf(!DB)('what a patient reads on their own phone', () => {
  const q = (sql: string) => execFileSync('psql', [DB, '-At', '-c', sql]).toString().trim().split('\n').filter(Boolean);
  it.each([['gu', 'Gujarati'], ['hi', 'Hindi']])('every name from the settings lists has its words in %s (%s)', (lang) => {
    // The kinds of request beside the bed, what a mark was about, specialities, and the hospitals.
    expect(q(`select 'request: ' || name from crm.service_request_type where active and deleted_at is null and crm_private.word_in(name, '${lang}') = name union all select 'reason: ' || name from crm.survey_reason_tag where deleted_at is null and crm_private.word_in(name, '${lang}') = name
      union all select 'speciality: ' || name from crm.speciality where deleted_at is null and crm_private.word_in(name, '${lang}') = name union all select 'hospital: ' || name from crm.centre where deleted_at is null and coalesce(name_${lang}, '') = '';`)).toEqual([]);
  });
});
