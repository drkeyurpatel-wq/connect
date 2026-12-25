import { describe, expect, it } from 'vitest';
import { waLink, verbOf, type Step } from '../src/lib/ai';
import { codeFrom, LISTS } from '../src/lib/admin/lists';
import { clock, dayMonth, daysFrom, dayWord, dueOf, span } from '../src/lib/due';
import { share } from '../src/lib/leaks';
import { HINT, NO_FILTER, readParams, singular, stageLabel, stopOf, STOPS, writeParams } from '../src/lib/line';
import { menuFor, navFor, SCREENS } from '../src/lib/menu';
import { mayOpen } from '../src/lib/rights';

const now = Date.parse('2026-12-26T06:00:00Z'); // 11:30 am in India

describe('times on the lists', () => {
  it('are said in one unit and in India time', () => {
    expect(span(20 * 60_000)).toBe('20 min'); expect(span(3 * 3600_000)).toBe('3 h'); expect(span(25 * 3600_000)).toBe('1 day'); expect(clock('2026-12-26T06:00:00Z')).toBe('11:30 am'); expect(clock('2026-12-25T18:30:00Z')).toBe('12:00 am');
    expect(dayMonth('2026-12-28', now)).toBe('28 Dec'); expect(dayMonth('2027-01-08', now)).toBe('8 Jan'); expect(dayMonth('2027-09-08', now)).toBe('8 Sep 2027'); expect(dayMonth('2025-12-28', now)).toBe('28 Dec 2025'); expect(dayMonth('2026-12-25T19:00:00Z', now)).toBe('26 Dec');
    expect(daysFrom('2026-12-27', now)).toBe(1); expect(dayWord('2026-12-25', now)).toBe('yesterday'); expect(dayWord('2026-12-26', now)).toBe('today'); expect(dayWord(null)).toBe('');
  });
  it('say late, soon or when', () => {
    expect(dueOf('2026-12-26T04:00:00Z', null, now)).toEqual({ tone: 'late', word: 'Late by', time: '2 h' }); expect(dueOf('2026-12-26T06:10:00Z', null, now)).toMatchObject({ tone: 'soon', time: '10 min' });
    expect(dueOf('2026-12-26T11:00:00Z', null, now)).toEqual({ tone: 'ok', word: 'By', time: '4:30 pm' }); expect(dueOf('2026-12-27T05:00:00Z', null, now)).toMatchObject({ word: 'Tomorrow' }); expect(dueOf(null)).toBeNull();
  });
});

describe('the address of a list', () => {
  it('keeps the settings and drops what makes no sense', () => {
    const at = '?view=late&stage=told%2Cready&doctor=d1&quiet=5&day=tomorrow&sort=due&up=1&page=2'; const p = readParams((k) => new URLSearchParams(at).get(k)); expect(p).toMatchObject({ view: 'late', stage: 'told,ready', quiet: '5', day: 'tomorrow', up: true, page: 2 });
    expect(readParams((k) => new URLSearchParams(writeParams(p)).get(k))).toEqual(p); expect(writeParams(NO_FILTER)).toBe('');
    const odd = readParams((k) => ({ quiet: 'abc', day: 'never', page: '-4', q: 'x'.repeat(200) } as Record<string, string>)[k]); expect(odd).toEqual(NO_FILTER);
  });
  it('has a name for every stage, and hints only for stages that exist', () => {
    for (const s of STOPS) for (const g of s.stages) expect(stageLabel(s.key, g.code).length).toBeGreaterThan(1);
    const all = new Set(STOPS.flatMap((s) => s.stages.map((g) => `${s.key}.${g.code}`))); expect(Object.keys(HINT).filter((k) => !all.has(k))).toEqual([]); expect(stopOf('nothing')).toBeUndefined();
  });
  it('writes one as one', () => { expect(singular('Nobody has spoken to the family for 1 days')).toBe('Nobody has spoken to the family for 1 day'); expect(singular('No answer to 11 calls')).toBe('No answer to 11 calls'); });
});

describe('the menu', () => {
  const ROLES = ['cmd', 'unit_head', 'team_lead', 'medical_director', 'marketing_head', 'call_centre_head', 'call_centre_agent', 'front_desk', 'consultant', 'counsellor', 'cashless_desk', 'admission_desk', 'room_coordinator', 'nursing_incharge', 'patient_coordinator', 'ot_coordinator', 'diagnostics_desk', 'billing', 'pharmacy', 'followup_desk', 'app_admin', 'security'];
  it('gives every role a home and no screen twice', () => {
    for (const r of ROLES) { const g = navFor(r, () => true, r === 'consultant'); const hrefs = g.flatMap((x) => x.items.map((i) => i.href)); expect(hrefs, r).toContain('/'); expect(new Set(hrefs).size, r).toBe(hrefs.length); expect(menuFor(r, () => true, false).main.length, r).toBeGreaterThan(0); }
  });
  it('shows nothing a person without rights could not open', () => { const g = navFor('front_desk', () => false, false); for (const i of g.flatMap((x) => x.items)) expect(mayOpen(i.href, () => false), i.href).toBe(true); });
  it('says of every screen what it is for', () => { for (const s of SCREENS) { expect(s.help.length, s.key).toBeGreaterThan(8); expect(s.href.startsWith('/'), s.key).toBe(true); } });
});

describe('small things', () => {
  it('makes a short code from a name', () => { expect(codeFrom('Went to another hospital', 'text')).toBe('WENT_TO_ANOTHER_HOSPITAL'); expect(codeFrom('અન્ય', 'text')).toBe(''); expect(codeFrom('Day 3 check', 'template_code')).toBe('day_check'); });
  it('keeps every settings list usable: a key once, a title, at least one field', () => { expect(new Set(LISTS.map((l) => l.key)).size).toBe(LISTS.length); for (const l of LISTS) { expect(l.title.length, l.key).toBeGreaterThan(2); expect(l.fields.length, l.key).toBeGreaterThan(0); } });
  it('writes the button of a prepared step', () => { const s = (kind: Step['kind'], x: Partial<Step> = {}) => verbOf({ kind, label: 'Dr Neha Shah (demo)', ...x } as Step); expect(s('message')).toEqual({ verb: 'Send on WhatsApp', fact: null }); expect(s('doctor')).toEqual({ verb: 'Ask', fact: 'Dr Neha Shah' }); expect(s('bed', { label: 'TS-07' })).toEqual({ verb: 'Give bed', fact: 'TS-07' }); });
  it('opens WhatsApp with the text already typed', () => { expect(waLink('+91 98250 12345', 'Hello, 5 pm?')).toBe('https://wa.me/919825012345?text=Hello%2C%205%20pm%3F'); });
  it('never divides by nothing', () => { expect(share(0, 0)).toBe(0); expect(share(1, 3)).toBe(33); });
});
