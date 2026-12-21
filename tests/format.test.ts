import { describe, expect, it } from 'vitest';
import {
  formatDateTimeIST, formatDuration, formatRupees, formatRupeesShort, maskMobile, normaliseMobile, parseRupees,
} from '@/lib/format';

describe('amounts', () => {
  it('shows rupees in Indian grouping', () => {
    expect(formatRupees(34500000)).toBe('₹3,45,000');
    expect(formatRupees(0)).toBe('₹0');
    expect(formatRupees(12345)).toBe('₹123.45');
    expect(formatRupees(-150000)).toBe('-₹1,500');
    expect(formatRupees(null)).toBe('—');
  });
  it('shortens to lakh and crore', () => {
    expect(formatRupeesShort(39000000)).toBe('₹3.9 L');
    expect(formatRupeesShort(1200000000)).toBe('₹1.2 Cr');
    expect(formatRupeesShort(4500000)).toBe('₹45,000');
    expect(formatRupeesShort(10000000)).toBe('₹1 L');
  });
});

describe('time', () => {
  it('shows UTC times in India time', () => {
    expect(formatDateTimeIST('2026-12-17T13:35:00Z')).toBe('17 Dec 2026, 7:05 pm');
    expect(formatDateTimeIST('2026-12-17T20:00:00Z')).toBe('18 Dec 2026, 1:30 am');
    expect(formatDateTimeIST(null)).toBe('—');
  });
  it('shows clocks in plain words', () => {
    expect(formatDuration(45 * 60)).toBe('45 min');
    expect(formatDuration(2 * 3600 + 5 * 60)).toBe('2 h 05 min');
    expect(formatDuration(3 * 86400 + 4 * 3600)).toBe('3 d 4 h');
  });
});

describe('mobile numbers', () => {
  it('stores one form with country code', () => {
    expect(normaliseMobile('98250 12345')).toBe('+919825012345');
    expect(normaliseMobile('09825012345')).toBe('+919825012345');
    expect(normaliseMobile('+91-9825012345')).toBe('+919825012345');
    expect(normaliseMobile('+971501234567')).toBe('+971501234567');
  });
  it('refuses numbers that cannot be used', () => {
    expect(normaliseMobile('12345')).toBeNull();
    expect(normaliseMobile('98250123456')).toBeNull();
    expect(normaliseMobile('')).toBeNull();
  });
  it('masks all but the last four digits', () => {
    expect(maskMobile('+919825012345')).toBe('XXXXXX2345');
  });
});

import { initials } from '@/lib/format';

describe('wall screens', () => {
  it('shows initials instead of names', () => {
    expect(initials('Ramesh  Patel')).toBe('R. P.');
    expect(initials('sita')).toBe('S.');
    expect(initials('')).toBe('—');
  });
});

describe('parseRupees', () => {
  it('reads rupees typed with commas or paise, and refuses anything else', () => {
    expect(parseRupees('3,45,000')).toBe(34500000);
    expect(parseRupees('₹ 1250.50')).toBe(125050);
    expect(parseRupees('0')).toBe(0);
    expect(parseRupees('12.345')).toBeNull();
    expect(parseRupees('abc')).toBeNull();
    expect(parseRupees('')).toBeNull();
  });
});

import { safePath } from '@/lib/session';

describe('where sign-in may send someone', () => {
  it('keeps paths inside the app', () => {
    expect(safePath('/leads?view=open')).toBe('/leads?view=open');
    expect(safePath('/')).toBe('/');
  });
  it('turns anything that could leave the app into the home screen', () => {
    for (const bad of ['https://evil.example/login', '//evil.example', '/\\evil.example', 'evil.example', '', null, undefined, '/ok\nSet-Cookie: x']) {
      expect(safePath(bad)).toBe('/');
    }
  });
});
