import { describe, expect, it } from 'vitest';
import { OPINION_ADVICE, OPINION_STATUS, SHARED_HOW } from '@/lib/opinion';

describe('second opinion words', () => {
  it('has a plain label for every state, advice and way of telling the database allows', () => {
    for (const s of ['received', 'with_doctor', 'opinion_given', 'shared', 'cancelled']) expect(OPINION_STATUS[s].label.length).toBeGreaterThan(3);
    for (const a of ['agree', 'surgery_advised', 'change_treatment', 'more_tests', 'visit_needed', 'no_action']) expect(OPINION_ADVICE[a]).toBeTruthy();
    for (const h of ['call', 'visit', 'whatsapp', 'video', 'letter']) expect(SHARED_HOW[h]).toBeTruthy();
  });
});
