import { describe, expect, it } from 'vitest';
import { firstOpen, type Day } from '@/lib/doctor-day';
import { callWord } from '@/lib/video';
import { actionFor } from '@/lib/work';

const at = '2026-12-29T10:00:00Z';
describe('a visit by video on the lists', () => {
  it('says how far the call is', () => {
    expect(callWord(null)).toEqual({ word: 'No call link yet', tone: 'warn' }); expect(callWord({})).toEqual({ word: 'No call link yet', tone: 'warn' }); expect(callWord({ made_at: at })).toEqual({ word: 'Video', tone: 'info' });
    expect(callWord({ made_at: at, joined_at: at })).toEqual({ word: 'In the call', tone: 'good' }); expect(callWord({ made_at: at, joined_at: null, missed_at: at })).toEqual({ word: 'Was not in the call', tone: 'warn' }); expect(callWord({ made_at: at, joined_at: at, missed_at: at }).word).toBe('In the call');
  });
  it('the missing link is made in the panel beside the list', () => { expect(actionFor({ task_id: 't1', code: 'VIDEO_LINK', subject_type: 'appointment', subject_id: 'a1', person_id: 'p1' })).toEqual({ verb: 'Make the link', href: '/work?open=task:t1' }); });
  it('the doctor starts with whoever waits in the call, before those who are not here yet, and after those who sit outside', () => {
    const coming = (id: string, joined?: string) => ({ id, person_id: id, name: id, at, type: null, type_code: 'TELECONSULT', video: true, call: joined ? { made_at: at, joined_at: joined } : null, confirmed: true, why: null, last_on: null });
    const day = (over: Partial<Day>): Day => ({ at, day: '2026-12-29', doctor: { id: 'd', name: 'D' }, you: { total: 0, late: 0, rows: [] }, hours: [], opd: [], gone: [], expected: [], stays: [], theatre: [], deciding: { n: 0, late: 0 }, ...over });
    expect(firstOpen(day({ expected: [coming('a'), coming('b', at)] }))).toBe('appointment:b'); expect(firstOpen(day({ expected: [coming('a'), coming('b')] }))).toBe('appointment:a');
    expect(firstOpen(day({ expected: [coming('b', at)], opd: [{ id: 'v', person_id: 'v', name: 'V', token: 3, status: 'waiting', since: at, advised: false, outcome: null, why: null, last_on: null, ready: 0, pr: 0, type: null }] }))).toBe('opd:v');
  });
});
