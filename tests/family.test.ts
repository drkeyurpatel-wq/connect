import { describe, expect, it } from 'vitest';
import { FAMILY_KIND, STAFF_KINDS, kindText } from '@/lib/family';

describe('family updates', () => {
  it('has words in three languages for every kind the database allows', () => {
    for (const k of ['daily', 'round', 'condition', 'shifted', 'theatre_in', 'theatre_out', 'fit_to_go', 'left', 'general']) {
      for (const l of ['en', 'gu', 'hi'] as const) expect(FAMILY_KIND[k][l].length).toBeGreaterThan(2);
    }
  });
  it('lets staff pick only the kinds staff send', () => {
    expect(STAFF_KINDS).not.toContain('theatre_in');
    expect(kindText('unknown')).toBe('Update');
  });
});
