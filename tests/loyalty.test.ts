import { describe, expect, it } from 'vitest';
import { loyaltyArea, rupeesToPaise, tierStyle } from '@/lib/loyalty';

describe('loyalty cards', () => {
  it('reads rupees typed at the desk', () => {
    expect(rupeesToPaise('1,500')).toBe(150000);
    expect(rupeesToPaise('₹ 2,25,000.50')).toBe(22500050);
    expect(rupeesToPaise('12.5')).toBe(1250);
    expect(rupeesToPaise('abc')).toBeNull();
    expect(rupeesToPaise('-5')).toBeNull();
  });
  it('names bill kinds and falls back on colours', () => {
    expect(loyaltyArea('diagnostics')).toBe('Lab or radiology');
    expect(tierStyle('nope').badge).toBe(tierStyle('teal').badge);
  });
});
