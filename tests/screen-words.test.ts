import { describe, expect, it } from 'vitest';
import { inWords } from '../src/lib/screen-words';

const gu = { 'My work': 'મારું કામ', '# days left': '# દિવસ બાકી', '# of #': '#2માંથી #1', 'Till #': '# સુધી', 'Doctor’s report': 'ડૉક્ટરનો રિપોર્ટ', '# h # min': '# કલાક # મિનિટ', 'Day-1 call': 'પહેલા દિવસનો ફોન' };
describe('labels in another language', () => {
  it('swaps a whole label and keeps the blanks around it', () => { expect(inWords(' My work ', gu)).toBe(' મારું કામ '); expect(inWords("Doctor's report", gu)).toBe('ડૉક્ટરનો રિપોર્ટ'); });
  it('leaves a label that is only partly known, a name and a bare number', () => { expect(inWords('My work today', gu)).toBeNull(); expect(inWords('Ramesh Patel', gu)).toBeNull(); expect(inWords('12', gu)).toBeNull(); expect(inWords('10:30 am', gu)).toBeNull(); });
  it('finds labels with numbers, times, dates and amounts in them', () => {
    expect(inWords('3 days left', gu)).toBe('3 દિવસ બાકી'); expect(inWords('Till 26 Dec', gu)).toBe('26 Dec સુધી'); expect(inWords('Till 5:30 pm', gu)).toBe('5:30 pm સુધી'); expect(inWords('Till ₹3,45,000', gu)).toBe('₹3,45,000 સુધી');
    expect(inWords('2 h 5 min', gu)).toBe('2 કલાક 5 મિનિટ'); expect(inWords('Till 26 Dec 2026', gu)).toBe('26 Dec 2026 સુધી');
  });
  it('can turn the order of the numbers round, and prefers the exact label', () => { expect(inWords('4 of 9', gu)).toBe('9માંથી 4'); expect(inWords('Day-1 call', gu)).toBe('પહેલા દિવસનો ફોન'); });
  it('does not trip over the words every object has', () => { expect(inWords('constructor', gu)).toBeNull(); expect(inWords('toString', gu)).toBeNull(); });
});
