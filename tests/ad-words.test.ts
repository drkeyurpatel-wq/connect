/** The words of an advertisement as the browser reads them while a person writes, and what is let through of the language model's texts. */
import { describe, expect, it } from 'vitest';
import { adCheck, adNorm, letters, pageWords, PLACES, type AdWord } from '@/lib/ad-words';
import { adAsk, adHow, adTexts, ADVERT } from '@/lib/ask-ai';

const W: AdWord[] = [{ word: 'guarantee', why: 'a', stop: true }, { word: 'best hospital', why: 'b', stop: true }, { word: '100%', why: 'a', stop: true }, { word: 'no 1', why: 'b', stop: true }, { word: 'free', why: 'c', stop: false }, { word: 'pain free', why: 'd', stop: false }, { word: 'ગેરંટી', why: 'a', stop: true }];
const found = (t: string) => adCheck(t, W).map((w) => w.word);

describe('reading an advertisement', () => {
  it('finds the words whole, whatever stands around them', () => {
    expect(found('We GUARANTEE it, 100 %!')).toEqual(['guarantee', '100%']); expect(found('૧૦૦% ગેરંટી')).toEqual(['100%', 'ગેરંટી']); expect(found('No. 1 hospital')).toEqual(['no 1']); expect(found('guaranteed freedom')).toEqual([]);
  });
  it('puts what may not be said first', () => { expect(found('Free visit at the best hospital')).toEqual(['best hospital', 'free']); });
  it('does not read a phrase across the end of a sentence, a line or a part of a page', () => {
    expect(found('Knee pain? Free visit')).toEqual(['free']); expect(found('We are the best\nHospital in Shilaj')).toEqual([]); expect(found(pageWords('Our best', [{ type: 'text', heading: 'Hospital', items: ['a', 'pain'] }, { type: 'free', body: 'Visit us' }]))).toEqual([]);
  });
  it('keeps the marks that belong to Gujarati and Hindi letters', () => { expect(adNorm('કાયમી ઇલાજ।')).toBe(' કાયમી ઇલાજ # '); expect(letters(' ગેરંટી ')).toBe(6); });
});

describe('texts of the language model', () => {
  const f = { place: 'google_title' as const, language: 'gu' as const, speciality: 'Cardiology', hospital: 'Shilaj', say: 'heart check', page: 'Our doctors' };
  it('is told the room, the language and only what the campaign says', () => {
    const t = adAsk(f); expect(t).toContain('at most 30 letters'); expect(t).toContain('Gujarati letters'); expect(t).toContain('Health1 Shilaj'); expect(t).toContain('heart check'); expect(adAsk({ ...f, hospital: null, say: '', page: '' })).not.toContain('<page>');
    expect(ADVERT).toContain('Never promise a result'); expect(adHow(f).length).toBeLessThanOrEqual(40);
  });
  it('lets through only texts that fit and keep the rules, each one once', () => {
    const answer = (texts: unknown) => JSON.stringify({ texts });
    expect(adTexts(answer(['Heart surgeons in Shilaj', 'We guarantee health', 'x'.repeat(31), ' Heart surgeons in Shilaj ', 'Book a heart visit', 'A', 'C cc', 'D dd']), f, W)).toEqual(['Heart surgeons in Shilaj', 'Book a heart visit', 'C cc']);
    expect(adTexts('not json', f, W)).toEqual([]); expect(adTexts(answer('one'), f, W)).toEqual([]);
    expect(adTexts(answer(['y'.repeat(50), 'y'.repeat(60)]), { place: 'meta_title' }, W)).toEqual(['y'.repeat(50)]);
  });
  it('knows the room of every place', () => { expect(Object.values(PLACES).every((p) => p.max >= 30 && p.label && p.short)).toBe(true); });
});
