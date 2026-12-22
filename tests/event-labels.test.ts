import { describe, expect, it } from 'vitest';
import { eventDetail, eventLabel } from '@/lib/event-labels';

describe('timeline wording', () => {
  it('names the discharge step in plain words', () => {
    expect(eventLabel('discharge.step.completed')).toBe('Discharge step done');
    expect(eventDetail('discharge.step.completed', { step_code: 'FINAL_BILL' })).toBe('final bill');
  });
  it('shows a stage move without the raw code', () => {
    expect(eventDetail('journey.stage.changed', { to_stage_code: 'DATE_BOOKED' })).toBe('to date booked');
  });
  it('has a label for the referring doctor link events', () => {
    expect(eventLabel('referrer.link.issued')).not.toContain('.');
    expect(eventLabel('referrer.link.revoked')).not.toContain('.');
  });
});
