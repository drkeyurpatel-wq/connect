import { describe, expect, it } from 'vitest';
import { readPackageSheet } from '@/modules/convert/package-sheet';

describe('package price sheet', () => {
  it('reads a sheet with forgiving headings and Indian amounts', () => {
    const r = readPackageSheet('Procedure,Specialty,Centre,Room,Who pays,Price,Stay,Inclusions\nKnee replacement,Orthopedics,All,Twin sharing,Self-pay,"2,25,000",4,"Implant, OT"\n');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.rows[0]).toMatchObject({ row: 2, procedure: 'Knee replacement', centre: 'All', room_type: 'Twin sharing', payer: 'Self-pay', amount_paise: '22500000', stay_days: '4', includes: 'Implant, OT' });
  });
  it('says which column is missing', () => {
    const r = readPackageSheet('Procedure,Room,Price\nX,Ward,100\n');
    expect(r).toEqual({ ok: false, reason: 'The heading row needs a column called "Who pays".' });
  });
  it('skips a row with a bad price and says why', () => {
    const r = readPackageSheet('Procedure,Room,Who pays,Price\nX,Ward,Cash,abc\nY,Ward,Cash,500\n');
    expect(r.ok && r.problems).toEqual([{ row: 2, why: 'the price is not a number of rupees' }]);
    expect(r.ok && r.rows.length).toBe(1);
  });
});
