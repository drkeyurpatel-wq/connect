import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { answersFor, phoneText, type Card } from '../src/lib/answers';
import { actionFor, CALLS, KNOWN } from '../src/lib/work';
import { shortTitle } from '../src/lib/task-title';

const w = (code: string, x: Partial<Parameters<typeof actionFor>[0]> = {}) => ({ task_id: 't1', code, subject_type: null, subject_id: 's1', person_id: 'p1', ...x });

/** Every kind of work the migrations make, read from the files themselves. */
const CODES = Array.from(new Set(readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).flatMap((f) => {
  const sql = readFileSync(`supabase/migrations/${f}`, 'utf8'); return [...sql.matchAll(/insert into crm\.task_type\b[^;]*;/g)].flatMap((m) => [...m[0].matchAll(/(?:\(|select)\s*(?:null,\s*)?'([A-Z][A-Z0-9_]+)',\s*'/g)].map((x) => x[1]));
})));

describe('the button beside a piece of work', () => {
  it('exists for every kind of work the database can make', () => {
    expect(CODES.length).toBeGreaterThan(55);
    expect(CODES.filter((c) => !KNOWN.includes(c) && !c.startsWith('PRACTICE_'))).toEqual([]);
  });
  it('opens the call page for calls and the record for the rest', () => {
    expect(actionFor(w('LEAD_FIRST_CONTACT'))).toEqual({ verb: 'Call', href: '/do/t1' });
    expect(actionFor(w('SURGERY_REDATE', { subject_type: 'ot_booking' }))).toEqual({ verb: 'Fix the time', href: '/ot/s1' });
    for (const c of CODES) { const a = actionFor(w(c)); expect(a.verb.length, c).toBeGreaterThan(2); if (a.href) expect(a.href, c).not.toMatch(/[{}]|undefined|null/); }
  });
  it('falls back to the page of the task when the record is missing', () => {
    for (const c of CODES) { const a = actionFor(w(c, { subject_id: null, person_id: null })); if (a.href) expect(a.href, c).not.toMatch(/[{}]|undefined|null/); }
  });
});

describe('the answers on a call', () => {
  const card = (code: string, subject_type: string | null = null, extra = {}) => ({ task: { code, subject_type, subject_id: 's1' }, person: { id: 'p1' }, tests: [], ...extra }) as unknown as Card;
  it('are there for every call, each with words and what happens next', () => {
    for (const c of CALLS) {
      const list = answersFor(card(c, c.startsWith('LEAD') ? 'lead' : null, { followup: { id: 'f1', kind: 'call', step: 'DAY1_CALL' } })); expect(list.length, c).toBeGreaterThan(0);
      expect(new Set(list.map((a) => a.key)).size, c).toBe(list.length); for (const a of list) { expect(a.label.length, c).toBeGreaterThan(1); if (!a.href) expect(a.after.length, `${c} ${a.key}`).toBeGreaterThan(5); }
    }
  });
  it('the call before an admission says today when it is made on the day itself', () => {
    const on = (days: number) => new Date(Date.now() + 330 * 60_000 + days * 86_400_000).toISOString().slice(0, 10); const says = (days: number) => answersFor(card('PREOP_CALL', 'admission_case', { case: { open: true, planned_on: on(days) } }))[0].label;
    expect(says(0)).toBe('Ready, coming today'); expect(says(1)).toBe('Ready, coming tomorrow');
  });
  it('shows a number the way people read it out', () => { expect(phoneText('+919825012345')).toBe('98250 12345'); expect(phoneText('12')).toBe('12'); });
});

it('a title loses what the list already says', () => { expect(shortTitle('Discharge: Final bill prepared · bed GW-02')).toBe('Final bill prepared'); expect(shortTitle('Call to confirm tomorrow')).toBe('Call to confirm tomorrow'); });
