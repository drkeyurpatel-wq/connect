import { describe, expect, it } from 'vitest';
import { simpleKind, simpleMenu } from '@/lib/simple-mode';

describe('simple mode', () => {
  it('applies to the call centre and front desk only', () => {
    expect(simpleKind('call_centre_agent')).toBe('callcentre');
    expect(simpleKind('call_centre_head')).toBe('callcentre');
    expect(simpleKind('front_desk')).toBe('frontdesk');
    expect(simpleKind('cmd')).toBeNull();
    expect(simpleKind(null)).toBeNull();
  });
  it('keeps the menu to five screens or fewer, home first', () => {
    for (const k of ['callcentre', 'frontdesk'] as const) {
      const m = simpleMenu(k);
      expect(m.length).toBeLessThanOrEqual(5);
      expect(m[0].href).toBe('/');
    }
  });
});
