import { describe, expect, it } from 'vitest';
import { bmiOf, flagText } from '@/lib/camp';

describe('camp screening', () => {
  it('works out BMI like the database', () => {
    expect(bmiOf(70, 172)).toBe(23.7);
    expect(bmiOf(92, 158)).toBe(36.9);
    expect(bmiOf(null, 170)).toBeNull();
  });
  it('names each flag in plain words', () => {
    expect(flagText('high_bp')).toContain('140/90');
    expect(flagText('unknown')).toBe('unknown');
  });
});
