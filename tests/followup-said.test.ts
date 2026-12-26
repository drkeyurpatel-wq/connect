import { describe, expect, it } from 'vitest';
import { cameFor, followupSaid } from '@/lib/followups';

const visit = { kind: 'visit', status: 'done', outcome: 'booked', visit_on: '2026-12-28', done_at: '2026-12-28T14:17:48Z' };

describe('what became of a follow-up', () => {
  it('a visit that took place reads "Came", also when it was booked before', () => { expect([followupSaid(visit), cameFor(visit), followupSaid({ ...visit, outcome: 'fine' })]).toEqual(['Came', true, 'Came']); });
  it('a visit that is only booked reads "Visit booked"', () => {
    expect(followupSaid({ ...visit, visit_on: '2027-01-04' })).toBe('Visit booked'); expect(followupSaid({ kind: 'visit', status: 'due', outcome: 'booked', visit_on: '2027-01-04', done_at: null })).toBe('Visit booked');
  });
  it('the day counts in India, not in London', () => { expect(cameFor({ ...visit, visit_on: '2026-12-29', done_at: '2026-12-28T19:00:00Z' })).toBe(true); });
  it('calls keep their words', () => { expect([followupSaid({ kind: 'call', status: 'done', outcome: 'fine' }), followupSaid({ kind: 'call', status: 'due', outcome: 'no_answer' }), followupSaid({ kind: 'call', status: 'missed', outcome: null }), followupSaid({ kind: 'visit', status: 'cancelled', outcome: 'declined' })]).toEqual(['All fine', 'Not done yet', 'Not reached after 3 tries', 'Not coming']); });
});
