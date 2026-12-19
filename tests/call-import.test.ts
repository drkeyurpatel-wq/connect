import { describe, expect, it } from 'vitest';
import { readCallSheet } from '@/modules/acquire/call-import';

describe('readCallSheet', () => {
  it('reads a call log, works out the outcome, and returns calls oldest first', () => {
    const out = readCallSheet([
      'Call ID,Call Date,Phone Number,Direction,Status,Agent,Campaign,Talk Time,Wait Time,Recording',
      'c3,2026-12-18 10:30:00,9825000001,Outbound,ANSWERED,asha01,Shilaj,00:01:35,,x.wav',
      'c1,2026-12-18 10:00:00,9825000001,Inbound,ABANDONED,,Shilaj,0,20,',
      'c2,2026-12-18 10:10:00,9825000002,incoming,Connected,ravi02,Shilaj,95,5,',
      'c4,2026-12-18 11:00:00,9825000003,OUT,No Answer,asha01,Shilaj,0,,',
    ].join('\n'));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.rows.map((r) => [r.call_id, r.direction, r.status])).toEqual([
      ['c1', 'in', 'missed'], ['c2', 'in', 'answered'], ['c3', 'out', 'answered'], ['c4', 'out', 'not_answered'],
    ]);
    expect(out.rows[2]).toMatchObject({ duration: 95, agent: 'asha01', queue: 'Shilaj', started_at: '2026-12-18T05:00:00.000Z' });
    expect(out.rows[0].wait).toBe(20);
    expect(out.columnsIgnored).toEqual(['Recording']);
  });

  it('uses talk time when the status word is not known, and makes an id when the file has none', () => {
    const out = readCallSheet('Start Time,Caller,Call Type,Disposition,Duration\n18/12/2026 09:00 AM,9825000004,Inbound,XYZ,40\n18/12/2026 09:05 AM,9825000004,Inbound,XYZ,0');
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.rows.map((r) => r.status)).toEqual(['answered', 'missed']);
    expect(out.rows[0].call_id).toContain('9825000004');
  });

  it('lists rows it cannot read and says which column is missing', () => {
    const out = readCallSheet('Call ID,Call Date,Phone,Direction\na,not a date,9825000005,Inbound\nb,2026-12-18 10:00:00,9825000005,sideways\nc,2026-12-18 10:00:00,9825000005,Inbound\nc,2026-12-18 10:01:00,9825000005,Inbound');
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.rows).toHaveLength(1);
    expect(out.problems.map((p) => p.row)).toEqual([2, 3, 5]);
    expect(readCallSheet('Call Date,Direction\n2026-12-18 10:00:00,Inbound')).toMatchObject({ ok: false });
  });
});
