import { describe, expect, it } from 'vitest';
import { csvCell, csvFile } from '@/lib/csv';

describe('downloaded lists', () => {
  it('leaves plain text alone and empties nothing-values', () => {
    expect(csvCell('Dr Asha Patel')).toBe('Dr Asha Patel');
    expect(csvCell(null)).toBe('');
    expect(csvCell(3)).toBe('3');
  });
  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('Shah, Mehta & Co')).toBe('"Shah, Mehta & Co"');
    expect(csvCell('He said "ok"')).toBe('"He said ""ok"""');
    expect(csvCell('line one\nline two')).toBe('"line one\nline two"');
  });
  it('stops a cell from running as a formula', () => {
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('+1+1')).toBe("'+1+1");
  });
  it('keeps a mobile number that starts with +', () => {
    expect(csvCell('+919825000000', { phone: true })).toBe('+919825000000');
    expect(csvCell('+1+cmd', { phone: true })).toBe("'+1+cmd");
  });
  it('builds a file Excel reads, with a header row', () => {
    const file = csvFile(['Name', 'City'], [[csvCell('પટેલ'), csvCell('Ahmedabad')]]);
    expect(file.charCodeAt(0)).toBe(0xfeff);
    expect(file).toContain('Name,City\r\nપટેલ,Ahmedabad\r\n');
  });
});
