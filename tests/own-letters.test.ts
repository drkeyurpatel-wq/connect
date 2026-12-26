import { describe, expect, it } from 'vitest';
import { suggest, urgentWords, type Word } from '@/lib/caller';
import { normaliseMobile } from '@/lib/format';

const W: Record<string, Word> = { 'ઘૂંટણ': ['ortho', null, null, true, false], 'છાતી': ['heart', null, null, true, false], 'છાતીમાં દુખાવો': ['heart', null, null, true, true], 'બેભાન': [null, null, null, true, true], 'घुटने': ['ortho', null, null, true, false], 'हड्डी': ['ortho', null, null, true, false], knee: ['ortho', 5, 9, true, false] };

describe('words and numbers in Gujarati and Hindi letters', () => {
  it('a word with its vowel signs is one word, also with "in" or "of" written onto it', () => {
    expect(suggest('મારા ઘૂંટણ દુખે છે', W)).toMatchObject({ speciality: 'ortho', word: 'ઘૂંટણ' }); expect(suggest('ઘૂંટણમાં બે મહિનાથી દુખાવો', W)).toMatchObject({ speciality: 'ortho', word: 'ઘૂંટણ' }); expect(suggest('ઘૂંટણનો દુખાવો', W)).toMatchObject({ speciality: 'ortho' });
    expect(suggest('मेरे घुटने में दर्द है', W)).toMatchObject({ speciality: 'ortho', word: 'घुटने' }); expect(suggest('हड्डी टूट गई', W)).toMatchObject({ word: 'हड्डी' }); expect(suggest('Knee pain', W)).toMatchObject({ word: 'knee' }); expect(suggest('સારું છે', W)).toBeNull();
  });
  it('asks whether it is an emergency in these letters too', () => { expect(urgentWords('પપ્પાને છાતીમાં દુખાવો થાય છે અને બેભાન છે', W)).toEqual(['છાતીમાં દુખાવો', 'બેભાન']); expect(urgentWords('છાતીમાં બળતરા', W)).toEqual([]); });
  it('digits typed on such a keyboard are digits', () => { expect(normaliseMobile('૯૮૧૨૩ ૪૫૬૭૦')).toBe('+919812345670'); expect(normaliseMobile('०९८१२३४५६७०')).toBe('+919812345670'); expect(normaliseMobile('+91 ૯૮૧૨૩૪૫૬૭૦')).toBe('+919812345670'); expect(normaliseMobile('૧૨૩')).toBeNull(); });
});
