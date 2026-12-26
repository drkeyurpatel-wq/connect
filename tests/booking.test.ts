import { describe, expect, it } from 'vitest';
import { doctorsFor, offers, partOfDay, specialitiesOf, type Week } from '@/lib/booking';

const at = (day: string, hour: string) => `${day}T${hour}:00+00:00`;
const week: Week = {
  from: '2026-12-28', days: ['2026-12-28', '2026-12-29', '2026-12-30'],
  doctors: [
    { id: 'a', name: 'Dr Mehta', speciality: 'Orthopaedics', speciality_id: 'o', free: [0, 5, 9], at: [null, at('2026-12-29', '04:30'), at('2026-12-30', '04:30')] },
    { id: 'b', name: 'Dr Shah', speciality: 'Orthopaedics', speciality_id: 'o', free: [2, 0, 4], at: [at('2026-12-28', '08:00'), null, at('2026-12-30', '05:00')] },
    { id: 'c', name: 'Dr Patel', speciality: 'Cardiology', speciality_id: 'k', free: [1, null, null], at: [at('2026-12-28', '07:00'), null, null] },
  ],
};
const ortho = week.doctors.slice(0, 2); const short = (w: string | null, seen: string | null, among = ortho) => offers(week, among, seen, w).map((o) => `${o.doctor.id} ${o.day.slice(8)} ${o.why}`);

describe('what to offer a caller first', () => {
  it('puts the doctor the patient knows first, then whoever is free first', () => { expect(short(null, 'a')).toEqual(['a 29 seen', 'b 28 first', 'a 30 next']); });
  it('keeps to the day the patient asked for', () => { expect(short('2026-12-30', null)).toEqual(['a 30 wish', 'b 30 wish']); });
  it('goes to the first day of the known doctor when the wished day is full', () => { expect(short('2026-12-29', 'b')).toEqual(['b 28 seen', 'a 29 wish', 'b 30 next']); });
  it('offers the next days where only one doctor is in question', () => { expect(short(null, null, [week.doctors[0]])).toEqual(['a 29 first', 'a 30 next']); });
  it('offers nothing where nobody is free', () => { expect(offers({ ...week, doctors: [] }, [], 'a', null)).toEqual([]); });
});
describe('the doctors in the table', () => {
  it('are filtered by speciality and by any part of the name', () => { expect(doctorsFor(week, 'o', '').map((d) => d.id)).toEqual(['a', 'b']); expect(doctorsFor(week, '', 'pat').map((d) => d.id)).toEqual(['c']); expect(doctorsFor(week, '', 'ortho sha').map((d) => d.id)).toEqual(['b']); });
  it('give the specialities with how many doctors each has', () => { expect(specialitiesOf(week)).toEqual([{ id: 'k', name: 'Cardiology', n: 1 }, { id: 'o', name: 'Orthopaedics', n: 2 }]); });
  it('sort a time into the part of the day in India', () => { expect([partOfDay('2026-12-28T04:30:00Z'), partOfDay('2026-12-28T08:00:00Z'), partOfDay('2026-12-28T11:30:00Z')]).toEqual(['morning', 'afternoon', 'evening']); });
});
