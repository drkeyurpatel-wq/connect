import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fillScript, gapsOf, scriptOf } from '@/lib/script';
import type { Card } from '@/lib/answers';

describe('what to say on a call', () => {
  // A day of another year is said with its year: the clock stands still on the day of these examples.
  beforeAll(() => { vi.useFakeTimers({ now: Date.parse('2026-12-28T06:00:00Z'), toFake: ['Date'] }); }); afterAll(() => { vi.useRealTimers(); });
  it('fills the doctor once, with or without the word Dr in the script', () => {
    expect(fillScript('You see Dr <name> tomorrow.', { doctor: 'Dr Neha Shah (demo)', patient: 'Kalpana Soni' })).toBe('You see Dr Neha Shah tomorrow.');
    expect(fillScript("Dr <doctor's name> advised it.", { doctor: 'Dr Neha Shah' })).toBe('Dr Neha Shah advised it.');
  });
  it('"<name>" alone is the patient, and never the doctor when the doctor is not known', () => {
    expect(fillScript('Am I speaking with <name>?', { patient: 'Kalpana Soni' })).toBe('Am I speaking with Kalpana Soni?');
    expect(fillScript('Dr <name> sees these patients.', { patient: 'Kalpana Soni' })).toBe("Dr <doctor's name> sees these patients.");
  });
  it('keeps what nobody knows as a marked gap', () => {
    expect(gapsOf(fillScript('Come at <time> to Health1 <centre>.', { hospital: 'Shilaj' }))).toEqual([{ text: 'Come at ' }, { text: 'time', gap: true }, { text: ' to Health1 Shilaj.' }]);
  });
  it('says Health1 once, whatever the name of the hospital looks like', () => {
    expect(fillScript('at Health1 <centre>', { hospital: 'Health1 Shilaj' })).toBe('at Health1 Shilaj'); expect(fillScript('I look after Health1 <hospital>', { hospital: 'Vastral' })).toBe('I look after Health1 Vastral');
  });
  it('says "on" only before a date', () => {
    expect(fillScript('I can book you on <day> at <time>.', { day: 'tomorrow', time: '10:30 am' })).toBe('I can book you tomorrow at 10:30 am.'); expect(fillScript('It is <day>.', { day: 'on 29 Dec' })).toBe('It is on 29 Dec.');
  });
  it('speaks about this patient, their doctor and the day they went home', () => {
    const card = { task: { code: 'FOLLOWUP' }, person: { name: 'Shital Mehta' }, script: { title: 'x', body: 'I am <your name>. <Patient> went home <when>. Dr <doctor\'s name> asked.', me: 'Demo Follow-up desk', hospital: 'Shilaj' }, followup: { doctor: 'Dr Kavita Desai (demo)', home: { on: '2026-12-16', op_on: null } }, also: [], last: [], phones: [], reasons: [] } as unknown as Card;
    expect(scriptOf(card)).toBe('I am Demo Follow-up desk. Shital Mehta went home on 16 Dec. Dr Kavita Desai asked.');
  });
  it('says the concern as part of the sentence and leaves out a long story', () => {
    const card = (concern: string) => ({ task: {}, person: { name: 'A' }, script: { title: 'x', body: 'You asked about <their concern>.' }, lead: { concern }, also: [], last: [], phones: [], reasons: [] }) as unknown as Card;
    expect(scriptOf(card('Knee pain'))).toBe('You asked about knee pain.'); expect(scriptOf(card('MRI report'))).toBe('You asked about MRI report.'); expect(scriptOf(card('x'.repeat(80)))).toContain('<their concern>');
  });
});
