import { describe, expect, it } from 'vitest';
import { bookedLike, bookingAt, inOrder, meantDoctor, minuteIST, presence, waitFor, type Booked, type DeskDoctor } from '@/lib/check-in';
import { navFor } from '@/lib/menu';

const at = (hhmm: string) => Date.parse(`2026-12-26T${hhmm}:00+05:30`);
const doc = (p: Partial<DeskDoctor>): DeskDoctor => ({ id: p.name ?? 'x', name: 'x', area: null, sid: null, hours: [], waiting: 0, inside: 0, longest: null, to_come: 0, next: null, each: null, ...p });
const row = (name: string, h1: string, mobile: string | null): Booked => ({ id: name, pid: name, name, h1, age: null, sex: null, at: '', doctor_id: null, doctor: null, type: null, video: false, mobile, area: null });

describe('the check-in desk', () => {
  it('reads the clock of the hospital, not of the machine', () => { expect(minuteIST(at('00:05'))).toBe(5); expect(minuteIST(at('23:59'))).toBe(23 * 60 + 59); });

  it('knows whether a doctor is in the OPD', () => {
    const hours = [{ from: '10:00', to: '13:00' }, { from: '17:00', to: '19:00' }];
    expect(presence(doc({ hours }), at('09:00'))).toEqual({ state: 'later', at: '10:00' });
    expect(presence(doc({ hours }), at('09:50'))).toEqual({ state: 'now', at: '13:00' });
    expect(presence(doc({ hours }), at('14:00'))).toEqual({ state: 'later', at: '17:00' });
    expect(presence(doc({ hours }), at('19:30')).state).toBe('over');
    expect(presence(doc({}), at('12:00')).state).toBe('none');
    expect(presence(doc({ hours, waiting: 2 }), at('20:00')).state).toBe('now');
  });

  it('says how long the patient will wait, in steps of five minutes, or nothing when it does not know', () => {
    expect(waitFor(0, false, 9)).toBe(0); expect(waitFor(0, true, 9)).toBe(5); expect(waitFor(3, true, 9)).toBe(30); expect(waitFor(4, false, null)).toBeNull();
  });

  it('finds a booked patient by a piece of the name, the Health1 ID or the last digits of the number', () => {
    const rows = [row('Rekha Soni', 'H1-00001034', '9825012345'), row('Suresh Patel', 'H1-00002222', '9825099999')];
    expect(bookedLike(rows, '').length).toBe(2); expect(bookedLike(rows, 'son rek').map((r) => r.name)).toEqual(['Rekha Soni']);
    expect(bookedLike(rows, '9999').map((r) => r.name)).toEqual(['Suresh Patel']); expect(bookedLike(rows, '98250 12345').map((r) => r.name)).toEqual(['Rekha Soni']); expect(bookedLike(rows, 'h1-00002222').map((r) => r.name)).toEqual(['Suresh Patel']);
    expect(bookedLike(rows, 'nobody')).toEqual([]);
  });

  it('puts the doctor of this patient first, then those who are here with the shortest queue', () => {
    const hours = [{ from: '10:00', to: '13:00' }]; const rows = [doc({ name: 'gone', area: 'A', hours: [{ from: '08:00', to: '09:00' }] }), doc({ name: 'busy', area: 'B', hours, waiting: 5 }), doc({ name: 'free', area: 'B', hours }), doc({ name: 'evening', area: 'A', hours: [{ from: '17:00', to: '19:00' }] })];
    expect(inOrder(rows, at('11:00')).map((d) => d.name)).toEqual(['free', 'busy', 'evening', 'gone']);
    expect(inOrder(rows, at('11:00'), ['gone', 'evening']).map((d) => d.name)).toEqual(['gone', 'evening', 'free', 'busy']);
  });

  it('stands in the menu of the front desk, not of a desk that may not check patients in', () => {
    const keys = (role: string, rights: string[]) => navFor(role, (p) => rights.includes(p), false).flatMap((g) => g.items.map((i) => i.key));
    expect(keys('front_desk', ['opd.manage', 'opd.view', 'appointment.view'])).toContain('checkin'); expect(keys('front_desk', ['opd.view'])).not.toContain('checkin'); expect(keys('counsellor', ['case.view', 'opd.view'])).not.toContain('checkin');
  });
});

describe('a patient with a booking', () => {
  const now = at('19:30'); const b = (id: string, day: string, doctor: string, hhmm = '10:00') => ({ id, at: `${day}T${hhmm}:00+05:30`, doctor_id: doctor, doctor });
  const today = b('t', '2026-12-26', 'mehta'); const tomorrow = b('m', '2026-12-27', 'mehta'); const later = b('l', '2027-01-20', 'mehta'); const other = b('o', '2026-12-28', 'shah');

  it('is meant for the doctor of the booking when that is within a week', () => {
    expect(meantDoctor([later, today], now)).toBe('mehta'); expect(meantDoctor([tomorrow], now)).toBe('mehta'); expect(meantDoctor([other, later], now)).toBe('shah'); expect(meantDoctor([later], now)).toBeNull(); expect(meantDoctor([], now)).toBeNull();
  });
  it('is checked in with the booking of today', () => { expect(bookingAt([today, tomorrow], 'mehta', now)).toEqual({ used: today, open: null, likely: false }); });
  it('who comes before the booked day most likely comes for the same thing', () => { expect(bookingAt([tomorrow], 'mehta', now)).toEqual({ used: null, open: tomorrow, likely: true }); });
  it('a booking weeks away or with somebody else stays, unless the desk says otherwise', () => {
    expect(bookingAt([later], 'mehta', now)).toEqual({ used: null, open: later, likely: false }); expect(bookingAt([today], 'shah', now)).toEqual({ used: null, open: today, likely: false }); expect(bookingAt([other, later], 'mehta', now)).toEqual({ used: null, open: later, likely: false });
  });
  it('nothing is asked before a doctor is picked', () => { expect(bookingAt([tomorrow], null, now)).toEqual({ used: null, open: null, likely: false }); });
});
