import { describe, expect, it } from 'vitest';
import { byWard, doctorsInOrder, type DirectDoctor, type FreeBed } from '@/lib/direct';

const d = (name: string, speciality_id: string, beds: number, now: DirectDoctor['now'] = null): DirectDoctor => ({ id: name, name: `Dr ${name}`, speciality: speciality_id, speciality_id, beds, now });
describe('doctors for an emergency', () => {
  const all = [d('Shah', 'cardio', 9), d('Oza', 'cardio', 2, 'theatre'), d('Rana', 'ortho', 1, 'opd'), d('Sheth', 'cardio', 4), d('Iyer', 'cardio', 12, 'opd')];
  it('the fitting speciality first, whoever is in the house, then the fewest patients in bed; in theatre last', () => { expect(doctorsInOrder(all, 'cardio', '').map((x) => x.name)).toEqual(['Dr Iyer', 'Dr Sheth', 'Dr Shah', 'Dr Oza', 'Dr Rana']); });
  it('found by name or speciality', () => { expect(doctorsInOrder(all, '', 'she').map((x) => x.name)).toEqual(['Dr Sheth']); expect(doctorsInOrder(all, '', 'ortho rana').map((x) => x.name)).toEqual(['Dr Rana']); });
});
describe('free beds', () => {
  it('stand by ward, in the order they came', () => { const b = (code: string, ward: string, kind: string): FreeBed => ({ id: code, code, ward, kind, floor: null, room: null }); expect(byWard([b('ICU-1', 'ICU', 'icu'), b('GW-1', 'General', 'ward'), b('ICU-2', 'ICU', 'icu')]).map((w) => `${w.ward} ${w.beds.map((x) => x.code).join('+')}`)).toEqual(['ICU ICU-1+ICU-2', 'General GW-1']); });
});
