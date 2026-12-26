import { describe, expect, it } from 'vitest';
import { changeWord, fieldWord, valueWord, whatWord } from '@/lib/who-looked';

describe('the log in plain words', () => {
  it('names what was opened as people name it', () => {
    expect(whatWord('person')).toBe('patient record'); expect(whatWord('queue_surgery')).toBe('surgery list'); expect(whatWord('report:opd')).toBe('report opd'); expect(whatWord('something_new')).toBe('something new');
  });
  it('shows a change with its day, amount or state', () => {
    expect(changeWord({ f: 'status', from: 'in_chair', to: 'done' })).toBe('state: in chair → done');
    expect(changeWord({ f: 'planned_admission_on', from: undefined, to: '2026-12-29' })).toBe('admission date: empty → 29 Dec');
    expect(valueWord('slot_start', '2026-12-29T04:30:00+00:00')).toBe('29 Dec, 10:00 am'); expect(valueWord('fee_paise', '299900')).toMatch(/2,999/);
  });
  it('gives only the name of a field when the value is not for the reader', () => {
    expect(changeWord({ f: 'total_paise', hidden: true })).toBe('total'); expect(fieldWord('auth_user_id')).toBe('sign-in');
  });
});
