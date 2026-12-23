import { describe, expect, it } from 'vitest';
import { launchLink, stepState } from '@/lib/launch';

describe('doctor launch', () => {
  it('says how a step stands', () => {
    expect(stepState('2026-12-20', null, '2026-12-22')).toBe('late');
    expect(stepState('2026-12-22', null, '2026-12-22')).toBe('today');
    expect(stepState('2026-12-30', null, '2026-12-22')).toBe('later');
    expect(stepState('2026-12-20', '2026-12-21T10:00:00Z', '2026-12-22')).toBe('done');
  });
  it('links each step to where it is done', () => {
    expect(launchLink('consultant', 'abc')?.href).toBe('/settings/consultants/abc');
    expect(launchLink(null, 'abc')).toBeNull();
  });
});
