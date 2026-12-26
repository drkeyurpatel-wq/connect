import { describe, expect, it } from 'vitest';
import { lookable, onlyDigits, suggest, urgentWords, type Word } from '@/lib/caller';

const W: Record<string, Word> = {
  knee: ['ortho', null, null, true, false], 'knee replacement': ['joint', null, null, true, false], 'chest pain': ['cardio', null, null, true, true], swollen: ['ortho', 204, 8, false, false], stairs: ['cardio', 30, 7, false, false],
  bleeding: [null, null, null, true, true], urine: ['uro', null, null, true, false], periods: ['gyn', null, null, true, false],
};

describe('what the caller says', () => {
  it('points to a speciality, with the word that says so', () => {
    expect(suggest('My knee hurts on the stairs', W)).toEqual({ speciality: 'ortho', word: 'knee', seen: null, inTen: null, fixed: true });
    expect(suggest('swollen since Monday', W)).toEqual({ speciality: 'ortho', word: 'swollen', seen: 204, inTen: 8, fixed: false });
    expect(suggest('wants to see a doctor', W)).toBeNull(); expect(suggest('', W)).toBeNull();
  });
  it('a phrase counts for more than its words, whatever stands around it', () => {
    expect(suggest('Asks about KNEE replacement, how much?', W)?.speciality).toBe('joint'); expect(suggest('knee is fine, but chest-pain at night', W)?.speciality).toBe('cardio');
    expect(suggest('constructor toString knee', W)?.word).toBe('knee');
  });
  it('with two problems of the same weight, the first one said leads', () => { expect(suggest('urine burning, and periods late', W)?.speciality).toBe('uro'); expect(suggest('periods late, urine burning', W)?.speciality).toBe('gyn'); });
  it('words of an emergency are named, also those that point to no speciality', () => {
    expect(urgentWords('heavy bleeding and chest pain', W)).toEqual(['bleeding', 'chest pain']); expect(urgentWords('knee pain', W)).toEqual([]); expect(suggest('heavy bleeding', W)).toBeNull();
    expect(suggest('bleeding between periods', W)?.speciality).toBe('gyn');
  });
});

describe('what is searched while typing', () => {
  it('a number only when it is whole, or its last four digits', () => {
    expect(lookable('98250')).toBe(''); expect(lookable('4321')).toBe('4321'); expect(lookable('98250 12345')).toBe('98250 12345'); expect(lookable('+91 98250 12345')).toBe('+91 98250 12345');
    expect(lookable('H1-9')).toBe('H1-9'); expect(lookable('h1')).toBe(''); expect(onlyDigits('+91 98')).toBe(true); expect(onlyDigits('ramesh 45')).toBe(false);
  });
  it('a name from three letters on, also in Gujarati', () => { expect(lookable('ra')).toBe(''); expect(lookable('ram')).toBe('ram'); expect(lookable('રમેશ')).toBe('રમેશ'); expect(lookable('ramesh patel 45')).toBe('ramesh patel 45'); });
});
