import { describe, expect, it } from 'vitest';
import { deviceWords } from '@/lib/device';
import { laterSteps, neededSteps, notReady, openSteps, type Ready } from '@/lib/ready';
import { pinMessage, sameDoctor } from '@/lib/staff-admin';

const none: Ready = { id: 'x', name: 'Health1 Palanpur', hospital: true, phone: null, emergency: null, doctors: 0, timed: 0, no_login: 0, staff: 0, with_pin: 0, empty_desks: ['Front desk', 'Counsellor'], desks: 2, wards: 0, beds: 0, theatres: 0, chairs: 0, prices: 0, hours: 0, visiting: 0, review: false, practice: 0, patients: false };
const full: Ready = { ...none, phone: '02742 000000', doctors: 3, timed: 3, staff: 12, with_pin: 12, empty_desks: [], wards: 2, beds: 30, theatres: 1 };

describe('is the hospital ready', () => {
  it('a hospital with nothing needs everything', () => { expect(neededSteps(none).every((s) => s.state === 'open')).toBe(true); expect(notReady(none)).toBe(true); expect(openSteps(none)).toHaveLength(7); });
  it('a hospital that has it all is ready, and still told what would be good to have', () => { expect(openSteps(full)).toEqual([]); expect(notReady(full)).toBe(false); expect(laterSteps(full).filter((s) => s.state === 'open').map((s) => s.key)).toEqual(['emergency', 'prices', 'hours', 'visiting', 'chairs', 'review']); });
  it('says how far a step is', () => {
    const part = neededSteps({ ...full, timed: 2, with_pin: 5, empty_desks: ['Counsellor'] }); const says = (k: string) => part.find((s) => s.key === k);
    expect(says('timings')).toMatchObject({ state: 'part', says: '2 of 3 doctors have OPD hours' }); expect(says('staff')).toMatchObject({ state: 'part', says: '5 of 12 people have a PIN' }); expect(says('desks')).toMatchObject({ state: 'part', says: 'Nobody yet: Counsellor' });
    expect(notReady({ ...full, timed: 2, with_pin: 5, empty_desks: ['Counsellor'] })).toBe(false);
  });
  it('a clinic without beds is not asked for beds and theatres', () => { expect(neededSteps({ ...full, hospital: false }).map((s) => s.key)).not.toContain('beds'); });
  it('speaks of one person as of one', () => { expect(neededSteps({ ...full, doctors: 1, timed: 0, staff: 1, with_pin: 1, wards: 1, beds: 1 }).map((s) => s.says)).toEqual(expect.arrayContaining(['1 doctor', '0 of 1 doctor has OPD hours', '1 person, all with a PIN', '1 ward, 1 bed'])); });
});

describe('the doctor behind a new colleague', () => {
  const d = (id: string, name: string) => ({ id, name, speciality: 'Orthopaedics', centre: 'x' });
  it('is found by the name, with or without Dr', () => { expect(sameDoctor('arjun  mehta', [d('1', 'Dr. Arjun Mehta'), d('2', 'Dr Anil Shah')])?.id).toBe('1'); });
  it('is left open when two have the same name, or none has', () => { expect(sameDoctor('Arjun Mehta', [d('1', 'Dr Arjun Mehta'), d('2', 'Dr Arjun Mehta')])).toBeNull(); expect(sameDoctor('Rita Joshi', [d('1', 'Dr Arjun Mehta')])).toBeNull(); expect(sameDoctor('', [d('1', '')])).toBeNull(); });
});

describe('the message with a PIN link', () => {
  it.each(['en', 'gu', 'hi', ''])('names the person and carries the link (%s)', (lang) => { const m = pinMessage(lang, 'Rita Joshi', 'https://x.y/set-pin?token=ab'); expect(m).toContain('Rita Joshi'); expect(m).toContain('https://x.y/set-pin?token=ab\n'); expect(m).toContain('48'); });
  it('is in the language of the person', () => { expect(pinMessage('gu', 'x', 'y')).toMatch(/[\u0A80-\u0AFF]/); expect(pinMessage('hi', 'x', 'y')).toMatch(/[\u0900-\u097F]/); });
});

describe('the device of a sign-in in plain words', () => {
  it.each([
    ['Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', 'Chrome on an Android phone'],
    ['Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Safari/537.36', 'Samsung Internet on an Android tablet'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', 'Safari on an iPhone'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1', 'Chrome on an iPhone'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', 'Edge on a Windows computer'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15', 'Safari on a Mac'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0', 'Firefox on a Linux computer'],
    ['node', 'A program, not a browser'], ['', ''], [null, ''],
  ])('%s', (agent, words) => { expect(deviceWords(agent)).toBe(words); });
});
