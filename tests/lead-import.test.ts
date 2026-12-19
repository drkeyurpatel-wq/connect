import { describe, expect, it } from 'vitest';
import { parseCsv } from '@/lib/csv';
import { readLeadSheet, readSheetDate } from '@/modules/acquire/lead-import';

describe('parseCsv', () => {
  it('reads quoted cells with commas, quotes and line breaks, and skips empty lines', () => {
    const rows = parseCsv('\ufeffName,Note\r\n"Shah, Mina","said ""call later""\nafter 5"\r\n\r\nRavi,ok');
    expect(rows).toEqual([['Name', 'Note'], ['Shah, Mina', 'said "call later"\nafter 5'], ['Ravi', 'ok']]);
  });
});

describe('readSheetDate', () => {
  it('reads the usual export forms as India time', () => {
    expect(readSheetDate('2026-11-03 14:30:00')).toBe('2026-11-03T09:00:00.000Z');
    expect(readSheetDate('03/11/2026 02:30 PM')).toBe('2026-11-03T09:00:00.000Z');
    expect(readSheetDate('3-11-2026')).toBe('2026-11-02T18:30:00.000Z');
    expect(readSheetDate('soon')).toBeUndefined();
  });
});

describe('readLeadSheet', () => {
  it('reads a LeadSquared style export', () => {
    const out = readLeadSheet([
      'First Name,Last Name,Phone Number,mx_City,Lead Source,Lead Stage,Owner,Created On,Email',
      'Mina,Shah,+91-98250 00001,Ahmedabad,Facebook,Prospect,Asha,2026-11-03 14:30:00,m@example.org',
      'Ravi,,9825000002,Modasa,Google,Opportunity,Asha,03/11/2026 10:00 AM,',
    ].join('\n'));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.rows).toHaveLength(2);
    expect(out.rows[0]).toMatchObject({ row_no: 2, full_name: 'Mina Shah', mobile: '+919825000001', city: 'Ahmedabad', source_text: 'Facebook', stage_text: 'Prospect', owner_text: 'Asha', created_on: '2026-11-03T09:00:00.000Z' });
    expect(out.rows[1].full_name).toBe('Ravi');
    expect(out.columnsIgnored).toEqual(['Email']);
  });

  it('lists rows it cannot use and repeats inside the file, by row number only', () => {
    const out = readLeadSheet('Name,Mobile\nA,9825000003\nKiran Patel,12345\nKiran Patel,9825000004\nkiran patel,9825000004');
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.rows.map((r) => r.row_no)).toEqual([4]);
    expect(out.problems).toEqual([
      { row: 2, why: 'No name' }, { row: 3, why: 'The mobile number is missing or not 10 digits' },
      { row: 5, why: 'Same name and mobile as an earlier row in this file' },
    ]);
  });

  it('says what is missing when the headings are not understood', () => {
    expect(readLeadSheet('Name,Email\nA B,x@example.org')).toMatchObject({ ok: false });
    expect(readLeadSheet('Mobile\n9825000005')).toMatchObject({ ok: false });
    expect(readLeadSheet('Name,Mobile')).toMatchObject({ ok: false });
  });
});
