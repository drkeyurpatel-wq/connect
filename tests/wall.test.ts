/** The screens on the wall: how rows, beds and in-patients are laid out on any TV, who is called, and what the colours mean. */
import { describe, expect, it } from 'vitest';
import { bedTone, lateTone, limitsOf, over, theatreTone } from '@/lib/tones';
import { askAgain, BOARD_WORDS, callsOf, freshCalls, hourText, planBeds, planRows, planStays, short, shortDoctor, unitOf, WALL_KINDS, WALL_WORDS, type OpdWallData } from '@/lib/wall';

const words = (n: number) => Array.from({ length: n }, (_, i) => i);
describe('the layout', () => {
  it('has the same sizes on a small TV, a large one and an upright one', () => { expect(unitOf(1920, 1080)).toBe(16); expect(unitOf(3840, 2160)).toBe(32); expect(unitOf(1366, 768)).toBeCloseTo(11.38, 1); expect(unitOf(1080, 1920)).toBe(16); });
  it('makes rows as high as the room allows, and pages before they get too small', () => {
    expect(planRows(0, 40, 4, 8)).toEqual({ h: 8, per: 1, pages: 1 }); expect(planRows(3, 40, 4, 8)).toEqual({ h: 8, per: 3, pages: 1 }); expect(planRows(10, 40, 4, 8)).toEqual({ h: 4, per: 10, pages: 1 });
    const many = planRows(23, 40, 4, 8); expect(many.pages).toBe(3); expect(many.per * many.pages).toBeGreaterThanOrEqual(23); expect(many.per * many.h).toBeLessThanOrEqual(40);
  });
  it.each([[[10, 6, 6, 6]], [[28]], [[24, 20, 18, 14, 12, 12]], [[40, 40, 30, 30, 20, 20, 12]]])('shows every bed of %j exactly once and nothing below the edge', (sizes) => {
    const p = planBeds(sizes, 112, 48); expect(p.pages.flat().sort((a, b) => a - b)).toEqual(words(sizes.length)); expect(p.cols * p.w + (p.cols - 1) * 0.5).toBeLessThanOrEqual(112.01); expect(p.h).toBeGreaterThanOrEqual(3.5);
    for (const page of p.pages) if (page.length > 1) expect(page.reduce((n, i) => n + Math.ceil(sizes[i] / p.cols) * (p.h + 0.5), 0) + (page.length - 1) * 0.9).toBeLessThanOrEqual(48 + 1.4);
  });
  it('puts every in-patient under the name of the ward, also when the ward runs on in the next column', () => {
    const wards = [{ name: 'A', rows: words(7) }, { name: 'Empty', rows: [] }, { name: 'B', rows: words(12) }, { name: 'C', rows: words(1) }]; const pages = planStays(wards, 6, 2); const cols = pages.flat();
    expect(cols.every((c) => c.length <= 6 && c[0].ward !== undefined)).toBe(true); expect(pages.every((p) => p.length <= 2)).toBe(true); expect(cols.flat().filter((c) => c.ward === undefined)).toHaveLength(20);
    expect(cols.flat().some((c) => c.ward === 'Empty')).toBe(false); expect(cols.flat().filter((c) => c.ward === 'B' && !c.more)).toHaveLength(1); expect(cols.every((c) => c[c.length - 1].ward === undefined)).toBe(true);
  });
});

const opd = (now: { id: string; t: number; at: string }[]): OpdWallData => ({ kind: 'opd', centre: 'Shilaj', missed: [], later: [], doctors: ['d1', 'd2'].map((id) => ({ id, name: id, n: 1, now: now.filter((x) => x.id === id).map((x) => ({ t: x.t, i: 'A. B.', at: x.at })) })) }) as unknown as OpdWallData;
describe('calling a token', () => {
  const a = { id: 'd1', t: 4, at: '2026-12-26T05:00:00Z' }; const b = { id: 'd2', t: 9, at: '2026-12-26T05:01:00Z' };
  it('shows the last one called first', () => { expect(callsOf(opd([a, b])).map((c) => c.t)).toEqual([9, 4]); });
  it('does not call those who went in before the screen was switched on, and calls each one once', () => {
    expect(freshCalls(null, opd([a, b]))).toEqual([]); const seen = new Set(callsOf(opd([a])).map((c) => c.key)); expect(freshCalls(seen, opd([a, b])).map((c) => c.t)).toEqual([9]);
    expect(freshCalls(new Set(callsOf(opd([a, b])).map((c) => c.key)), opd([a, b]))).toEqual([]); expect(freshCalls(seen, opd([{ ...a, at: '2026-12-26T05:06:00Z' }])).map((c) => c.t)).toEqual([4]);
  });
  it('asks often in a waiting room, seldom elsewhere', () => { expect(askAgain(opd([]))).toBe(5); expect(askAgain({ kind: 'command' } as never)).toBe(30); expect(askAgain(null)).toBe(5); });
});

describe('words and colours', () => {
  it('says the hour as people do', () => { expect([hourText('16:00'), hourText('10:30'), hourText('00:15'), hourText('12:00')]).toEqual(['4 pm', '10:30 am', '12:15 am', '12 pm']); expect(short('G. C.')).toBe('GC'); });
  it('shortens a doctor where there is little room, but never a name in other letters', () => { expect(['Dr Neha Shah', 'Dr. A R Patel', 'Dr Mehta', 'Neha Shah', '', 'Dr નેહા શાહ'].map(shortDoctor)).toEqual(['Dr N. Shah', 'Dr A. R Patel', 'Dr Mehta', 'Dr N. Shah', '', 'Dr નેહા શાહ']); });
  it('has every word in all three languages', () => { for (const W of [WALL_WORDS, BOARD_WORDS]) for (const l of ['gu', 'hi'] as const) { expect(Object.keys(W[l]).sort()).toEqual(Object.keys(W.en).sort()); expect(Object.values(W[l]).every((x) => String(x).trim().length > 0)).toBe(true); } expect(WALL_KINDS.map((k) => k.key).sort()).toEqual(['beds', 'command', 'event', 'opd', 'stays']); });
  it('goes from calm to amber to red', () => {
    expect([over(10, 10), over(11, 10), over(21, 10), over(null, 10)]).toEqual(['none', 'warn', 'bad', 'none']); expect([lateTone(undefined), lateTone({ n: 10, late: 3 }), lateTone({ n: 10, late: 4 }), lateTone({ n: 10, late: 6 })]).toEqual(['none', 'none', 'warn', 'bad']);
    expect([bedTone(0.9, 0.9), bedTone(0.92, 0.9), bedTone(0.97, 0.9)]).toEqual(['none', 'warn', 'bad']); expect([theatreTone(0, 2), theatreTone(1, 2), theatreTone(3, 2)]).toEqual(['none', 'warn', 'bad']); expect(limitsOf({})).toEqual({ call: 10, opd: 25, beds: 0.9, lost: 30, ot: 2 });
  });
});
