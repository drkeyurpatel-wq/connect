import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allOf, fullness, shareOf, type BedDay } from '@/components/hq/BedWeek';
import { leftOut } from '@/components/hq/Uploads';
import { dayName } from '@/lib/due';
import { since } from '@/lib/launch';
import { lettersOf, replyFor } from '@/lib/review-reply';
import { linkAsk } from '@/lib/stay-links';

const GU = /[\u0A80-\u0AFF]/; const HI = /[\u0900-\u097F]/;

describe('a reply to a public review', () => {
  it('is in the language of the review', () => {
    expect(lettersOf('Very good hospital')).toBe('en'); expect(lettersOf('ખૂબ સરસ હોસ્પિટલ')).toBe('gu'); expect(lettersOf('बहुत अच्छा अस्पताल')).toBe('hi'); expect(lettersOf('')).toBe('en');
    expect(GU.test(replyFor(5, 'Shilaj', 'ખૂબ સરસ હોસ્પિટલ').text)).toBe(true); expect(HI.test(replyFor(2, 'Shilaj', 'बहुत देर लगी, अच्छा नहीं').text)).toBe(true); expect(replyFor(4, null, null).lang).toBe('en');
  });
  it('never says that somebody was a patient, whatever the stars and the language', () => {
    for (const text of ['Good', 'ખૂબ સરસ હોસ્પિટલ', 'बहुत अच्छा अस्पताल']) for (const stars of [1, 2, 3, 4, 5]) {
      const t = replyFor(stars, 'Shilaj', text).text; expect(t).toContain('Health1 Shilaj'); expect(t).not.toContain('Health1 Health1');
      expect(t).not.toMatch(/patient|treat|surg|operation|visit|your stay|admi|દર્દી|સારવાર|ઓપરેશન|मरीज|मरीज़|इलाज|ऑपरेशन/i);
    }
  });
  it('thanks for good words and offers a talk for bad ones', () => { expect(replyFor(5, 'Shilaj', 'x').text).toMatch(/kind words/); expect(replyFor(3, 'Shilaj', 'x').text).toMatch(/sorry.*call the hospital/s); });
});

describe('what goes with a link on WhatsApp', () => {
  it('is in the language of the patient and ends with the link, for every kind of link', () => {
    const url = 'https://example.test/x/abc';
    for (const p of ['documents', 'education', 'card', 'video', 'outcome', 'bedside', 'survey']) {
      expect(linkAsk('gu', p, url)).toMatch(GU); expect(linkAsk('hi', p, url)).toMatch(HI); const en = linkAsk('en', p, url); expect(GU.test(en) || HI.test(en)).toBe(false); expect(linkAsk(null, p, url)).toBe(en);
      for (const l of ['en', 'gu', 'hi']) { const t = linkAsk(l, p, url); expect(t.endsWith(url)).toBe(true); expect(t).not.toMatch(/undefined|null/); }
    }
  });
});

describe('the name of a day', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-28T19:30:00Z')); }); // 1 am on 29 December in India
  afterEach(() => { vi.useRealTimers(); });
  it('follows the calendar in India', () => { expect(dayName('2026-12-29')).toBe('Today'); expect(dayName('2026-12-30')).toBe('Tomorrow'); expect(dayName('2026-12-31')).toBe('Thu 31 Dec'); expect(dayName('2026-12-28')).toBe('Mon 28 Dec'); });
});

describe('how full a hospital will be', () => {
  const d = (x: Partial<BedDay>): BedDay => ({ day: '2026-12-29', cap: 100, stays: 0, planned: 0, usual: 0, in: 0, out: 0, ...x });
  it('counts patients in bed, booked and the usual new ones', () => { expect(shareOf(d({ stays: 60, planned: 15, usual: 10 }))).toBe(85); expect(shareOf(d({ cap: 0, stays: 3 }))).toBe(0); });
  it('is a warning at the target and red when there are more patients than beds', () => {
    expect(fullness(d({ stays: 89 }), 90)).toBe('none'); expect(fullness(d({ stays: 90 }), 90)).toBe('warn'); expect(fullness(d({ stays: 100 }), 90)).toBe('warn'); expect(fullness(d({ stays: 101 }), 90)).toBe('bad');
  });
  it('adds up the hospitals day by day', () => {
    const a = { id: 'a', name: 'A', days: [d({ stays: 10, in: 2 }), d({ day: '2026-12-30', planned: 5 })] }; const b = { id: 'b', name: 'B', days: [d({ stays: 20, out: 3 }), d({ day: '2026-12-30', usual: 7 })] }; const all = allOf([a, b]);
    expect(all.days.map((x) => [x.day, x.cap, x.stays, x.planned, x.usual, x.in, x.out])).toEqual([['2026-12-29', 200, 30, 0, 0, 2, 3], ['2026-12-30', 200, 0, 5, 7, 0, 0]]); expect(allOf([]).days).toEqual([]);
  });
});

describe('rows that were left out of an upload', () => {
  it('are read from the address, and nothing else is', () => {
    expect(leftOut('3:No mobile number|7:Two dates: 3 Jan and 4 Jan')).toEqual([{ row: '3', why: 'No mobile number' }, { row: '7', why: 'Two dates: 3 Jan and 4 Jan' }]);
    expect(leftOut(undefined)).toEqual([]); expect(leftOut('x:<b>no</b>|:empty|12')).toEqual([]); expect(leftOut(Array.from({ length: 80 }, (_, i) => `${i + 1}:y`).join('|'))).toHaveLength(50);
  });
});

describe('the days of a new doctor', () => {
  it('counts to the joining day and then the first 90 days', () => {
    expect(since('2027-01-05', '2026-12-29')).toBe('in 7 days'); expect(since('2026-12-30', '2026-12-29')).toBe('tomorrow'); expect(since('2026-12-29', '2026-12-29')).toBe('day 1 of 90'); expect(since('2026-10-01', '2026-12-29')).toBe('day 90 of 90'); expect(since('2026-09-30', '2026-12-29')).toBe('more than 90 days ago');
  });
});
