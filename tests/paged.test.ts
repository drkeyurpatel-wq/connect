import { describe, expect, it } from 'vitest';
import { addressOf, anyHas, everyRow, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';

describe('a long list', () => {
  it('counts pages from 1 in the address and from 0 in the database', () => {
    expect([pageOf(undefined), pageOf('1'), pageOf('3'), pageOf('0'), pageOf('-4'), pageOf('x'), pageOf('2.7')]).toEqual([0, 0, 2, 0, 0, 0, 1]);
    expect(rowsOf(0)).toEqual([0, SIZE - 1]); expect(rowsOf(2, 25)).toEqual([50, 74]);
  });
  it('leaves empty choices and page 1 out of the address', () => {
    expect(addressOf('/loyalty', { show: 'due', q: '', page: 1 })).toBe('/loyalty?show=due');
    expect(addressOf('/loyalty', { q: 'Ram & Co', page: 4 })).toBe('/loyalty?q=Ram+%26+Co&page=4'); expect(addressOf('/loyalty', { show: null, tier: undefined, x: false })).toBe('/loyalty');
  });
  it('searches with what was typed as text, whatever it is', () => {
    expect(anyHas(['full_name', 'health1_id'], 'Ram')).toBe('full_name.ilike."*Ram*",health1_id.ilike."*Ram*"');
    expect(anyHas(['full_name'], 'a,b.eq.(1)"\\')).toBe('full_name.ilike."*a,b.eq.(1)\\"\\\\*"'); expect(textOf(`  ${'x'.repeat(90)} `)).toHaveLength(60);
  });
  it('reads everything in parts, and says so when a part fails', async () => {
    const all = Array.from({ length: 2300 }, (_, i) => i); const asked: [number, number][] = [];
    const got = await everyRow<number>(async (from, to) => { asked.push([from, to]); return { data: all.slice(from, to + 1), error: null }; });
    expect(got.rows).toHaveLength(2300); expect(asked).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    const bad = await everyRow<number>(async (from) => (from === 0 ? { data: all.slice(0, 1000), error: null } : { data: null, error: { message: 'gone' } }));
    expect(bad.error?.message).toBe('gone'); expect(bad.rows).toHaveLength(1000);
  });
});
