import { describe, expect, it } from 'vitest';
import { METRICS, metricOf, missed, move, show, whatChanged, type Numbers, type Place } from '@/lib/cockpit';
import { dueChoices, hours, together, type DayNumbers, type HuddleHospital } from '@/lib/huddle';
import { eventNote, holdOf, theatreState } from '@/lib/brief';
import { navFor } from '@/lib/menu';
import { partOf, sortRows, sumBy, textOfCell, totalOf, type NumCol } from '@/lib/num-table';
import { daysIn, periodParts, plusDays, readPeriod } from '@/lib/period';
import { grouped, inHours, type Watch } from '@/lib/watch';

const leads = metricOf('leads'); const wait = metricOf('opd_wait'); const yes = metricOf('yes'); const home = metricOf('home');

describe('a change against the days before', () => {
  it('is a per cent for counts, points for shares, and a plain difference for small counts', () => {
    expect(move(leads, 120, 100)).toMatchObject({ text: '20%', dir: 1 });
    expect(move(yes, 62, 55)).toMatchObject({ text: '7 pt', dir: 1, tone: 'good' });
    expect(move(leads, 12, 9)).toMatchObject({ text: '3', dir: 1, tone: 'none' });
    expect(move(metricOf('feedback'), 7.4, 8.3)).toMatchObject({ text: '0.9', dir: -1, tone: 'bad' });
  });
  it('is coloured only when it is more than chance, and never where neither way is better', () => {
    expect(move(leads, 104, 100)?.tone).toBe('none'); expect(move(leads, 160, 100)?.tone).toBe('good'); expect(move(leads, 60, 100)?.tone).toBe('bad');
    expect(move(wait, 40, 20)?.tone).toBe('bad'); expect(move(home, 60, 100)?.tone).toBe('none');
  });
  it('is not given when the days before were hardly written down', () => {
    expect(move(leads, 7960, 194)).toBeNull(); expect(move(leads, 300, 0)).toBeNull(); expect(move(leads, null, 5)).toBeNull(); expect(move(leads, 5, null)).toBeNull();
  });
});

describe('a target', () => {
  const targets = { FIRST_CALL: 10, IN_TIME: 90 };
  it('is missed a little or by a lot', () => {
    expect(missed(metricOf('first_call'), 9, targets)).toBeNull(); expect(missed(metricOf('first_call'), 12, targets)).toBe('warn'); expect(missed(metricOf('first_call'), 16, targets)).toBe('bad');
    expect(missed(metricOf('in_time'), 91, targets)).toBeNull(); expect(missed(metricOf('in_time'), 80, targets)).toBe('warn'); expect(missed(metricOf('in_time'), 50, targets)).toBe('bad');
  });
  it('says nothing without a target or a number', () => { expect(missed(leads, 3, targets)).toBeNull(); expect(missed(metricOf('first_call'), null, targets)).toBeNull(); });
});

const place = (id: string, now: Numbers, before: Numbers): Place => ({ id, name: `Health1 ${id}`, now, before });
describe('what changed', () => {
  it('is one line for each measure, the clearest hospitals first, three at most', () => {
    const list = whatChanged([place('A', { advised: 50 }, { advised: 100 }), place('B', { advised: 20 }, { advised: 100 }), place('C', { advised: 55 }, { advised: 100 }), place('D', { advised: 60 }, { advised: 100 })]);
    expect(list).toHaveLength(1); expect(list[0].good).toBe(false); expect(list[0].places.map((p) => p.id)).toEqual(['B', 'A', 'C']);
  });
  it('keeps better and worse apart, and leaves small numbers and chance out', () => {
    const list = whatChanged([place('A', { leads: 200, complaints: 9, opd: 101 }, { leads: 100, complaints: 1, opd: 100 }), place('B', { leads: 40 }, { leads: 100 })]);
    expect(list.map((c) => [c.metric.key, c.good, c.places.length])).toEqual([['leads', false, 1], ['leads', true, 1]]);
  });
  it('is empty when nothing changed', () => { expect(whatChanged([place('A', { leads: 10 }, { leads: 10 })])).toEqual([]); });
});

describe('numbers in a table', () => {
  it('have the same number of digits behind the point', () => { expect(show('days', 3, true)).toBe('3.0 d'); expect(show('minutes', 180, true)).toBe('3.0 h'); expect(show('minutes', 180)).toBe('3 h'); expect(show('stars', 4, true)).toBe('4.0'); expect(show('n', null)).toBe('–'); });
  it('every measure has a short name that fits a column', () => { for (const m of METRICS) expect(m.short.length, m.key).toBeLessThanOrEqual(10); });
});

type Row = { name: string; n: number | null; ok: number; all: number };
const rows: Row[] = [{ name: 'Beta', n: 5, ok: 1, all: 2 }, { name: 'Alpha', n: 5, ok: 9, all: 10 }, { name: 'Gamma', n: null, ok: 0, all: 0 }, { name: 'Delta', n: 8, ok: 5, all: 5 }];
const cols: NumCol<Row>[] = [{ key: 'name', label: 'Name', v: (r) => r.name }, { key: 'n', label: 'N', v: (r) => r.n }, { key: 'share', label: 'Share', kind: 'percent', v: (r) => partOf(r.ok, r.all), total: (l) => partOf(sumBy(l, (r) => r.ok), sumBy(l, (r) => r.all)) }, { key: 'wait', label: 'Wait', kind: 'minutes', v: () => 5 }];
describe('a table of numbers', () => {
  it('sorts by any column, with rows without a number last whichever way', () => {
    expect(sortRows(rows, cols, 'n', false).map((r) => r.name)).toEqual(['Delta', 'Alpha', 'Beta', 'Gamma']); expect(sortRows(rows, cols, 'n', true).map((r) => r.name)).toEqual(['Alpha', 'Beta', 'Delta', 'Gamma']);
    expect(sortRows(rows, cols, 'name', true).map((r) => r.name)).toEqual(['Alpha', 'Beta', 'Delta', 'Gamma']); expect(sortRows(rows, cols, 'nothing', true)[0].name).toBe('Alpha'); expect(rows[0].name).toBe('Beta');
  });
  it('adds up counts, works a share out again, and never adds up times', () => { expect(totalOf(cols[1], rows)).toBe(18); expect(totalOf(cols[2], rows)).toBe(88); expect(totalOf(cols[3], rows)).toBeNull(); expect(totalOf(cols[1], [rows[2]])).toBeNull(); });
  it('writes a dash for nothing', () => { expect(textOfCell(cols[2], partOf(0, 0))).toBe('–'); expect(textOfCell(cols[2], 50)).toBe('50%'); expect(textOfCell(cols[1], 12345)).toBe('12,345'); });
});

describe('the days of a report', () => {
  const today = '2026-12-26';
  it('reads the usual periods', () => {
    expect(readPeriod({}, today)).toEqual({ key: '30', from: '2026-11-27', to: today }); expect(readPeriod({ days: '7' }, today)).toEqual({ key: '7', from: '2026-12-20', to: today });
    expect(readPeriod({ days: 'month' }, today)).toEqual({ key: 'month', from: '2026-12-01', to: today }); expect(readPeriod({ days: 'last' }, today)).toEqual({ key: 'last', from: '2026-11-01', to: '2026-11-30' }); expect(readPeriod({ days: 'last' }, '2026-01-05')).toEqual({ key: 'last', from: '2025-12-01', to: '2025-12-31' });
    expect(readPeriod({ days: 'nonsense' }, today, '7').key).toBe('7');
  });
  it('takes any other days, never in the future and never more than a year', () => {
    expect(readPeriod({ from: '2026-12-01', to: '2026-12-05' }, today)).toEqual({ key: 'own', from: '2026-12-01', to: '2026-12-05' }); expect(readPeriod({ from: '2026-12-01', to: '2027-03-01' }, today).to).toBe(today);
    expect(readPeriod({ from: '2020-01-01', to: today }, today).from).toBe(plusDays(today, -366)); expect(readPeriod({ from: '2026-12-20', to: '2026-12-10' }, today)).toEqual({ key: 'own', from: '2026-11-11', to: '2026-12-10' }); expect(readPeriod({ from: "2026-13-45' or 1=1" }, today).key).toBe('30');
  });
  it('can be put into another address', () => { expect(periodParts(readPeriod({ days: '7' }, today))).toEqual({ days: '7' }); expect(periodParts(readPeriod({ from: '2026-12-01', to: '2026-12-05' }, today))).toEqual({ from: '2026-12-01', to: '2026-12-05' }); expect(daysIn({ from: '2026-12-01', to: '2026-12-05' })).toBe(5); });
});

const w = (centre: string, n: number, more: Partial<Watch> = {}): Watch => ({ code: 'X', name: '{n} patients wait', n, x: null, text: `${n} patients wait`, advice: null, centre: `Health1 ${centre}`, centre_id: centre, serious: false, ...more });
describe('a warning at several hospitals', () => {
  it('adds up patients', () => { const [g] = grouped([w('A', 3), w('B', 5)]); expect(g.n).toBe(8); expect(g.text).toBe('8 patients wait'); expect(g.places.map((p) => [p.name, p.says])).toEqual([['B', '5'], ['A', '3']]); });
  it('never adds up minutes: the worst hospital counts', () => { const name = 'New enquiries wait {n} minutes'; const [g] = grouped([w('A', 20, { name, text: 'New enquiries wait 20 minutes' }), w('B', 542, { name, text: 'New enquiries wait 542 minutes' })]); expect(g.n).toBe(542); expect(g.text).toBe('New enquiries wait 9 hours'); expect(g.places[0]).toMatchObject({ name: 'B', says: '9 h' }); });
  it('names the hospital with the fewest free beds', () => { const name = 'Only {n} ICU beds free'; const [g] = grouped([w('A', 2, { name, text: 'Only 2 ICU beds free' }), w('B', 0, { name, text: 'Only 0 ICU beds free' })]); expect(g.n).toBe(0); expect(g.places.map((p) => p.name)).toEqual(['B', 'A']); });
  it('a shortage says how many are left at each: "no bed free" is not true for a hospital with two', () => {
    const name = 'Only {n} ICU beds free'; const none = 'No intensive-care bed free'; const [g] = grouped([w('A', 2, { name, text: 'Only 2 ICU beds free' }), w('B', 0, { name, text: none })]); expect(g.text).toBe('Only 0 to 2 ICU beds free'); expect(g.places.map((p) => [p.name, p.says])).toEqual([['B', '0'], ['A', '2']]);
    const [same] = grouped([w('A', 0, { name, text: none }), w('B', 0, { name, text: none })]); expect(same.text).toBe(none); expect(same.places.map((p) => p.says)).toEqual([null, null]); expect(grouped([w('A', 1, { name, text: 'Only 1 ICU bed free' })])[0].text).toBe('Only 1 ICU bed free');
  });
  it('keeps who has it in hand', () => { const [g] = grouped([w('A', 1, { given: { who: 'Mital', due: null } }), w('B', 2)]); expect(g.places.find((p) => p.id === 'A')?.given?.who).toBe('Mital'); expect(g.places.find((p) => p.id === 'B')?.given).toBeNull(); });
  it('says long waits in hours', () => { expect(inHours('wait 119 minutes')).toBe('wait 119 minutes'); expect(inHours('wait 1,200 minutes')).toBe('wait 20 hours'); });
});

const day = (n: number, fit: number | null): DayNumbers => ({ leads: n, opd: n, booked: n, missed: n, advised: n, admitted: n, operated: n, home: n, fit_to_home: fit });
const h = (id: string, n: number, fit: number | null): HuddleHospital => ({ id, name: id, today: day(n, fit), yesterday: day(n, fit), before: day(n, fit), actions: n, actions_late: 1, now: { beds: n, free: n, cleaning: n, icu: n, icu_free: n, inside: n, going: n, coming: n, fit: n, theatre: n }, decide: { late: n, sent_up: n, long_stay: n, complaints: n, complaints_late: 0, reviews: n } });
describe('the huddle of all hospitals', () => {
  it('adds the hospitals up, but takes the middle of a time', () => { const t = together([h('A', 1, 100), h('B', 2, 400), h('C', 3, 200), h('D', 4, null)]); expect(t.today.opd).toBe(10); expect(t.today.fit_to_home).toBe(200); expect(t.actions).toBe(10); expect(t.decide.late).toBe(10); });
  it('has no time when nobody went home', () => { expect(together([h('A', 1, null)]).today.fit_to_home).toBeNull(); });
  it('offers no time that is over today', () => { expect(dueChoices(9).map(([k]) => k)).toEqual(['noon', 'evening', 'tomorrow', 'week']); expect(dueChoices(13).map(([k]) => k)).toEqual(['evening', 'tomorrow', 'week']); expect(dueChoices(20).map(([k]) => k)).toEqual(['tomorrow', 'week']); });
  it('says minutes as people say them', () => { expect(hours(null)).toBe('–'); expect(hours(45)).toBe('45 min'); expect(hours(200)).toBe('3 h 20 min'); expect(hours(120)).toBe('2 h'); });
});

describe('the menu', () => {
  const items = (role: string, has: string[]) => navFor(role, (p) => has.includes(p), role === 'consultant').flatMap((g) => g.items);
  it('calls the cockpit of a doctor "My numbers"', () => { expect(items('consultant', ['opd.view']).find((i) => i.key === 'cockpit')?.label).toBe('My numbers'); expect(items('unit_head', ['cockpit.view', 'line.view']).find((i) => i.key === 'cockpit')?.label).toBe('Cockpit'); });
});

describe('the morning brief', () => {
  const now = Date.parse('2026-12-26T09:00:00+05:30');
  it('says what holds a patient and whose turn it is', () => {
    expect(holdOf({ code: 'step', text: 'Final bill ready', desk: 'Billing' }, { expected: '2026-12-26' })).toEqual({ text: 'Final bill ready', desk: 'Billing', clear: true });
    expect(holdOf({ code: 'report', text: 'MRI brain' }, { expected: null }).text).toBe('Report awaited: MRI brain'); expect(holdOf({ code: 'insurer' }, { expected: null }).clear).toBe(true);
  });
  it('asks for the doctor when nothing is open', () => { expect(holdOf(null, { expected: '2026-12-20' })).toMatchObject({ text: 'Nothing is open: ask the doctor', clear: false }); expect(holdOf(null, { expected: null }).text).toBe('No day to go home written'); });
  it('knows where an operation stands by its clock', () => {
    const at = '2026-12-26T08:00:00+05:30'; expect(theatreState({ status: 'booked', at }, now)).toEqual({ label: 'Not started', tone: 'bad' }); expect(theatreState({ status: 'started', at }, now).label).toBe('In theatre'); expect(theatreState({ status: 'out', at }, now).label).toBe('Done');
    expect(theatreState({ status: 'booked', at: '2026-12-26T08:50:00+05:30' }, now)).toEqual({ label: 'To come' }); expect(theatreState({ status: 'sent_for', at: '2026-12-26T08:50:00+05:30' }, now).label).toBe('Sent for');
  });
  it('never leaves a cancelled operation without a reason or without saying so', () => { expect(eventNote({ code: 'off', extra: null })).toBe('No reason written'); expect(eventNote({ code: 'off', extra: 'Implant not available' })).toBe('Implant not available'); expect(eventNote({ code: 'critical', extra: 'Potassium' })).toBe('Report: Potassium'); expect(eventNote({ code: 'died', extra: null })).toBeNull(); });
  it('stands under the daily huddle in the menu', () => { const huddle = navFor('unit_head', () => true, false).flatMap((g) => g.items).find((i) => i.key === 'huddle'); expect(huddle?.also).toBe('/cockpit/digest'); });
});
