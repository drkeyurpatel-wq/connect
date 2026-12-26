import { describe, expect, it } from 'vitest';
import { inWords, TIME_WORD } from '../src/lib/screen-words';

const gu = { 'My work': 'મારું કામ', '# days left': '# દિવસ બાકી', '# of #': '#2માંથી #1', 'Till #': '# સુધી', 'Doctor’s report': 'ડૉક્ટરનો રિપોર્ટ', '# h # min': '# કલાક # મિનિટ', 'Day-1 call': 'પહેલા દિવસનો ફોન' };
describe('labels in another language', () => {
  it('swaps a whole label and keeps the blanks around it', () => { expect(inWords(' My work ', gu)).toBe(' મારું કામ '); expect(inWords("Doctor's report", gu)).toBe('ડૉક્ટરનો રિપોર્ટ'); });
  it('leaves a label that is only partly known, a name and a bare number', () => { expect(inWords('My work today', gu)).toBeNull(); expect(inWords('Ramesh Patel', gu)).toBeNull(); expect(inWords('12', gu)).toBeNull(); expect(inWords('10:30 am', gu)).toBeNull(); });
  it('finds labels with numbers, times, dates and amounts in them', () => {
    expect(inWords('3 days left', gu)).toBe('3 દિવસ બાકી'); expect(inWords('Till 26 Dec', gu)).toBe('26 Dec સુધી'); expect(inWords('Till 5:30 pm', gu)).toBe('5:30 pm સુધી'); expect(inWords('Till ₹3,45,000', gu)).toBe('₹3,45,000 સુધી');
    expect(inWords('2 h 5 min', gu)).toBe('2 કલાક 5 મિનિટ'); expect(inWords('Till 26 Dec 2026', gu)).toBe('26 Dec 2026 સુધી');
  });
  it('can turn the order of the numbers round, and prefers the exact label', () => { expect(inWords('4 of 9', gu)).toBe('9માંથી 4'); expect(inWords('Day-1 call', gu)).toBe('પહેલા દિવસનો ફોન'); });
  it('keeps a name inside a fixed sentence, and turns the words around it', () => {
    const w = { 'Chase * for an answer': '* પાસે જવાબ માગો', '*, for Dr *': '* (Dr *)', 'Report ready: doctor to see it': 'રિપોર્ટ તૈયાર: ડૉક્ટરે જોવાનો છે', '* asks: *': '* પૂછે છે: *', Counsellor: 'કાઉન્સેલર', 'You are not allowed to *': 'તમારી ભૂમિકા આ કરી શકતી નથી', '* has # open, # late. * has #': '*1 પાસે #1 ચાલુ, #2 મોડાં. *2 પાસે #3', 'Tell the result': 'પરિણામ જણાવો' };
    expect(inWords('Chase Star Health for an answer', w)).toBe('Star Health પાસે જવાબ માગો');
    expect(inWords('Report ready: doctor to see it, for Dr Alok Naik', w)).toBe('રિપોર્ટ તૈયાર: ડૉક્ટરે જોવાનો છે (Dr Alok Naik)');
    expect(inWords('Counsellor asks: Is a private room free?', w)).toBe('કાઉન્સેલર પૂછે છે: Is a private room free?');
    expect(inWords('You are not allowed to see the theatre', w)).toBe('તમારી ભૂમિકા આ કરી શકતી નથી');
    expect(inWords('Tushar has 41 open, 12 late. Dilip has 9', w)).toBe('Tushar પાસે 41 ચાલુ, 12 મોડાં. Dilip પાસે 9');
    expect(inWords('Counsellor · Ramesh Patel', w)).toBe('કાઉન્સેલર · Ramesh Patel'); expect(inWords('‹ Counsellor', w)).toBe('‹ કાઉન્સેલર'); expect(inWords('Ramesh · Patel', w)).toBeNull();
    expect(inWords('Tell the result: CRP and ESR', w)).toBe('પરિણામ જણાવો: CRP and ESR'); expect(inWords('Pain: left knee', w)).toBeNull();
  });
  it('knows day words and lengths of time, which are turned also beside names and notes', () => {
    for (const t of ['today', 'Tomorrow', ' yesterday ', '18 h', '2 h 10 min', '1 day', '3 days', 'Wed 30 Dec']) expect(TIME_WORD.test(t), t).toBe(true);
    for (const t of ['28 Dec', 'Today Patel', '2 h late', 'GW-12', '10:30 am', 'May', '3 days of fever']) expect(TIME_WORD.test(t), t).toBe(false);
  });
  it('does not trip over the words every object has', () => { expect(inWords('constructor', gu)).toBeNull(); expect(inWords('toString', gu)).toBeNull(); });
});
