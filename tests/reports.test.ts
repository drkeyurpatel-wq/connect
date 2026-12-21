import { describe, expect, it } from 'vitest';
import { compare, previousDays, REPORT_TABS, sumOf } from '@/lib/reports';

describe('report comparisons', () => {
  it('takes the same number of days just before', () => {
    expect(previousDays('2026-12-01', '2026-12-21')).toEqual({ from: '2026-11-10', to: '2026-11-30', days: 21 });
    expect(previousDays('2026-12-21', '2026-12-21')).toEqual({ from: '2026-12-20', to: '2026-12-20', days: 1 });
    expect(previousDays('2026-03-01', '2026-03-31')).toEqual({ from: '2026-01-29', to: '2026-02-28', days: 31 });
  });
  it('adds a column up, ignoring empty values', () => {
    expect(sumOf([{ visits: 3 }, { visits: '4' }, { visits: null }, {}], 'visits')).toBe(7);
  });
  it('says which way a number moved and whether that is good', () => {
    const h = { fn: 'x', items: [['visits', 'Visits', 'up'], ['no_shows', 'Did not come', 'down'], ['walk_ins', 'Walk-ins']] as [string, string, ('up' | 'down')?][] };
    const out = compare(h, [{ visits: 12, no_shows: 5, walk_ins: 2 }], [{ visits: 10, no_shows: 2, walk_ins: 2 }]);
    expect(out[0]).toMatchObject({ now: 12, before: 10, text: 'up 2 (20%)', tone: 'good' });
    expect(out[1]).toMatchObject({ text: 'up 3 (150%)', tone: 'bad' });
    expect(out[2]).toMatchObject({ text: 'same', tone: 'same' });
  });
  it('gives no percentage when there was nothing before', () => {
    const h = { fn: 'x', items: [['visits', 'Visits', 'up']] as [string, string, ('up' | 'down')?][] };
    expect(compare(h, [{ visits: 4 }], [])[0].text).toBe('up 4');
  });
  it('has a download for every tab, and compares only numbers its source returns', () => {
    for (const tab of Object.values(REPORT_TABS)) {
      expect(tab.sources.length).toBeGreaterThan(0);
      if (tab.headline) {
        const source = tab.sources.find((s) => s.fn === tab.headline?.fn);
        expect(source).toBeDefined();
        for (const [key] of tab.headline.items) expect(source?.columns.map(([k]) => k)).toContain(key);
      }
    }
  });
});
