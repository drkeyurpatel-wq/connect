import { describe, expect, it } from 'vitest';
import { documentKind, safeFileName } from '@/lib/documents';

describe('patient documents', () => {
  it('keeps file names safe for the store', () => {
    expect(safeFileName('Blood test (12 Dec).pdf')).toBe('Blood_test_12_Dec_.pdf');
    expect(safeFileName('../../etc/passwd')).toBe('etc_passwd');
    expect(safeFileName('રિપોર્ટ.pdf')).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(safeFileName('')).toBe('document');
  });
  it('names each kind in plain words', () => {
    expect(documentKind('discharge_summary')).toBe('Discharge summary');
    expect(documentKind('unknown')).toBe('Document');
  });
});
