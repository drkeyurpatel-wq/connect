import { describe, expect, it } from 'vitest';
import { mayOpen } from '@/lib/rights';

const has = (...codes: string[]) => (p: string) => codes.includes(p);
describe('links to screens', () => {
  it('asks for the right of the longest address that fits', () => {
    expect(mayOpen('/cases/1b2c', has('case.view'))).toBe(true);
    // Theatre, rooms and wards prepare the operation too: they open its page and see less on it. The list of all surgery patients stays closed to them.
    expect(mayOpen('/cases/1b2c', has('checklist.work'))).toBe(true); expect(mayOpen('/cases', has('checklist.work'))).toBe(false); expect(mayOpen('/cases/1b2c', has('appointment.view'))).toBe(false);
    // The billing desk opens it for the approval and the cost.
    expect(mayOpen('/cases/1b2c', has('cashless.view'))).toBe(true);
    expect(mayOpen('/cases/1b2c/checklist#x', has('checklist.work'))).toBe(true);
    expect(mayOpen('/ot/new?patient=c:1', has('ot.view'))).toBe(false);
    expect(mayOpen('/ot/1b2c', has('ot.view'))).toBe(true);
  });
  it('does not mix up addresses that only start alike', () => {
    expect(mayOpen('/opinions/1', has('opd.view'))).toBe(false);
    expect(mayOpen('/leads', has('lead.view'))).toBe(true);
    expect(mayOpen('/leaks', has('lead.view'))).toBe(false);
  });
  it('leaves screens without a rule open', () => {
    expect(mayOpen('/knowledge', has())).toBe(true);
    expect(mayOpen('/', has())).toBe(true);
  });
});
