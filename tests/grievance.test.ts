import { describe, expect, it } from 'vitest';
import { G_CATEGORY, G_CHANNEL, G_SEVERITY, G_STATUS, severityTone } from '@/lib/grievance';

// The same lists the database accepts (0088_grievance_register.sql). A screen word missing here would show a raw code.
describe('grievance register words', () => {
  it('covers every value the register stores', () => {
    expect(Object.keys(G_CHANNEL).sort()).toEqual(['desk', 'email', 'feedback', 'letter', 'other', 'phone', 'review', 'ward', 'whatsapp']);
    expect(Object.keys(G_CATEGORY).sort()).toEqual(['behaviour', 'billing', 'cleanliness', 'doctor', 'facility', 'food', 'nursing', 'other', 'room', 'safety', 'waiting']);
    expect(Object.keys(G_SEVERITY)).toEqual(['minor', 'major', 'critical']);
    expect(Object.keys(G_STATUS)).toEqual(['open', 'acknowledged', 'investigating', 'resolved', 'closed']);
  });
  it('marks critical in red', () => {
    expect(severityTone('critical')).toContain('red');
  });
});
