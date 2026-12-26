import { describe, expect, it } from 'vitest';
import { clean } from '@/lib/plain-error';

describe('what staff read when a save is refused', () => {
  it('passes our own sentences on', () => {
    expect(clean('23514', 'The day for going home cannot be in the past')).toBe('The day for going home cannot be in the past');
    expect(clean('42501', 'You are not allowed to change the going-home day')).toMatch(/going-home day/);
    expect(clean('P0001', 'The patient comes in on 28 Dec. Pick that day or later, or ask the counsellor to change the date.')).toMatch(/28 Dec/);
  });
  it('never shows the inside of the database', () => {
    const inside: [string | undefined, string][] = [
      ['23505', 'duplicate key value violates unique constraint "bed_code_key"'], ['42501', 'new row violates row-level security policy for table "audit_log"'], ['42501', 'permission denied for table line_row'],
      ['23514', 'new row for relation "admission" violates check constraint "admission_status_check"'], ['23502', 'null value in column "centre_id" of relation "task" violates not-null constraint'], ['22P02', 'invalid input syntax for type uuid: "x"'],
      ['57014', 'canceling statement due to statement timeout'], ['PGRST202', 'Could not find the function crm.x in the schema cache'], [undefined, 'TypeError: fetch failed'],
    ];
    for (const [code, message] of inside) { const s = clean(code, message); expect(s).not.toMatch(/violates|constraint|relation|column|syntax|table|schema|statement|TypeError|"/); expect(s.length).toBeGreaterThan(15); }
  });
  it('says something when there is nothing to say', () => { expect(clean(undefined, undefined)).toMatch(/could not be saved/); });
});
