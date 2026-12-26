import { describe, expect, it } from 'vitest';
import * as C from '@/lib/campaigns';
import { dayIn, whenIn } from '@/lib/patient-words';
import { documentKindIn } from '@/lib/documents';

const t = (o: Partial<C.CampaignTotals>): C.CampaignTotals => ({ spend: null, opened: 0, ...o });

describe('what a campaign brought', () => {
  it('costs per enquiry only where money was spent and somebody asked', () => {
    expect(C.each(100000, 0)).toBeNull(); expect(C.each(0, 10)).toBeNull(); expect(C.each(100000, 10)).toBe(10000);
  });
  it('is compared with the days before only when both are of a like size', () => {
    expect(C.fairBefore(t({ leads: 400 }), t({ leads: 90 }))).toBeFalsy(); expect(C.fairBefore(t({ leads: 400 }), t({ leads: 380 }))).toBeTruthy();
  });
  it('is a road: every step says how many went on and how many stopped there', () => {
    const road = C.roadOf(t({ leads: 100, spoken: 80, booked: 50, coming: 5, came: 36, advised: 10, admitted: 6 }));
    expect(road.map((s) => s.n)).toEqual([100, 80, 50, 36, 10, 6]);
  });
});

describe('what stands out in the campaigns', () => {
  const row = (name: string, r: Partial<C.CampaignRow>): C.CampaignRow => ({ key: name, name, sub: null, place: null, kind: null, active: true, budget: null, leads: 0, spoken: 0, booked: 0, came: 0, advised: 0, admitted: 0, paid_leads: 0, paid_admitted: 0, value: null, paid_value: null, leads_before: 0, admitted_before: 0, spend: null, opened: null, ...r } as C.CampaignRow);
  const usual = [1, 2, 3].map((i) => row(`usual ${i}`, { leads: 100, spoken: 80, booked: 50, came: 40, advised: 12, admitted: 8, paid_leads: 100, paid_admitted: 8, spend: 8_000_000 }));
  const of = (rows: C.CampaignRow[], name: string) => C.standsOut(rows).filter((f) => f.name === name);
  it('money without an enquiry comes first, and money without an admission is named', () => {
    const rows = [...usual, row('dead link', { spend: 9_000_000 }), row('no patient', { spend: 9_000_000, leads: 40, spoken: 30, booked: 9, came: 5, paid_leads: 40 })];
    expect(C.standsOut(rows)[0]).toMatchObject({ name: 'dead link', good: false }); expect(of(rows, 'no patient').some((f) => /no admission yet/.test(f.says))).toBe(true);
  });
  it('one that costs far more than the others is named, one like the others is not', () => {
    const rows = [...usual, row('dear', { spend: 40_000_000, leads: 100, spoken: 80, booked: 50, came: 40, advised: 12, admitted: 6, paid_leads: 100, paid_admitted: 6 })];
    expect(of(rows, 'dear').some((f) => /times the usual/.test(f.says))).toBe(true); expect(of(rows, 'usual 1').filter((f) => !f.good)).toEqual([]);
  });
  it('says nothing about a handful of enquiries', () => { expect(C.standsOut([row('small', { leads: 5, spoken: 1 })])).toEqual([]); });
});

describe('dates and words for patients', () => {
  it('a day reads in the language of the family, and a day without a time is that day in India', () => {
    expect(dayIn('en', '2026-12-26')).toBe('26 December 2026'); expect(dayIn('gu', '2026-12-26')).toMatch(/^26 ડિસેમ્બર/); expect(dayIn('hi', '2026-12-26', false)).toBe('26 दिसंबर'); expect(dayIn('xx', '2026-12-26', false)).toBe('26 December');
    expect(whenIn('en', '2026-12-26T02:42:00Z')).toMatch(/^26 December, 8:12/);
  });
  it('the kind of a paper is said in every language', () => {
    for (const k of ['report', 'discharge_summary', 'prescription', 'bill', 'letter', 'other']) for (const l of ['gu', 'hi']) expect(documentKindIn(k, l)).not.toMatch(/[A-Za-z]/);
    expect(documentKindIn('report', 'en')).toBe('Test report');
  });
});
