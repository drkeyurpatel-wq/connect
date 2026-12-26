import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LISTS } from '@/lib/admin/lists';
import { mayOpen, needsOf, RULED } from '@/lib/rights';

/**
 * Every staff page has a door: "if the person may not see this, the page is not here". Links are hidden by a list of rights in
 * src/lib/rights.ts. This test reads the doors from the pages and tries every combination of the rights they name, so that a link
 * is offered exactly to whoever finds the page open.
 */
const ROOT = join(__dirname, '../src/app/(staff)'); const ID = '0a1b2c3d-0000-4000-8000-000000000000';
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : f === 'page.tsx' ? [p] : []; });
type Page = { path: string; doors: string[]; rights: string[] };
const PAGES: Page[] = walk(ROOT).map((f) => {
  // The door stands before anything is read; what follows is about the one record.
  const text = readFileSync(f, 'utf8'); const body = text.slice(text.indexOf('export default')); const reads = body.search(/createClient\(\)|\bcrm\b/); const source = reads < 0 ? body : body.slice(0, reads); const path = `/${relative(ROOT, f).replace(/\/?page\.tsx$/, '')}`.replace(/\[[^\]]+\]/g, '*');
  const doors = Array.from(source.matchAll(/if \(((?:(?!\bif \()[^;{])*?(?:permissions\.has|\bhas)\((?:(?!\bif \()[^;{])*?)\) notFound\(\)/g)).map((m) => m[1]).filter((d) => /'[a-z]+\.[a-z_]+'/.test(d));
  return { path, doors, rights: Array.from(new Set(doors.flatMap((d) => Array.from(d.matchAll(/'([a-z]+\.[a-z_]+)'/g)).map((m) => m[1])))) };
});

/** Pages that decide in another way than by a right in the page itself, each with the reason. */
const DECIDED: Record<string, string> = {
  '/': 'home, for everybody', '/work': 'leads home', '/more': 'the menu, shows only what is open', '/ai': 'the database shows only prepared steps of the own desk', '/do/*': 'the database checks who may do the task', '/scoreboard': 'everybody sees the own work',
  '/knowledge': 'for everybody', '/knowledge/*': 'for everybody', '/people/*/journey': 'leads to the chart', '/leads/board': 'leads to the enquiries',
  // Lists: QueuePage closes when the database refuses the list.
  '/admissions': 'list', '/appointments': 'list', '/cases': 'list', '/cashless': 'list', '/diagnostics': 'list', '/discharge': 'list', '/followups': 'list', '/inpatients': 'list', '/leads': 'list',
  // One thing: the database gives it only to desks that may see it.
  '/appointments/*': 'database', '/calls/*': 'database', '/cases/*': 'database', '/cases/*/checklist': 'database', '/leads/*': 'database', '/opd/*': 'database', '/inpatients/*/links': 'database', '/home-care/*': 'database', '/launches/*': 'database',
  '/cases/checklist/*': 'leads to the case', '/cashless/*': 'leads to the case or the stay', '/complaints/*': 'leads to the stay', '/requests/*': 'leads to the stay', '/discharge/step/*': 'leads to the stay', '/launches/step/*': 'leads to the launch', '/surveys/recovery/*': 'leads to the feedback',
  '/events': 'every member of staff of the hospital', '/events/*': 'every member of staff of the hospital', '/events/*/certificates': 'every member of staff of the hospital', '/events/*/delegates/*': 'every member of staff of the hospital',
  '/cockpit': 'managers, or the own numbers of a doctor', '/cockpit/list': 'managers, or the own numbers of a doctor', '/cockpit/consultants/*': 'managers, or the own numbers of a doctor',
  '/settings/*': 'each list has its own right, compared below', '/settings/*/*': 'each list has its own right, compared below', '/settings': 'open when one list is open',
};
const subsets = (all: string[]) => Array.from({ length: 2 ** all.length }, (_, n) => all.filter((_x, i) => (n >> i) & 1));
const open = (page: Page, rights: string[]) => {
  const has = (p: string) => rights.includes(p); const yes = { test: () => true }; const params = new Proxy({}, { get: () => ID });
  return page.doors.every((d) => !new Function('permissions', 'has', 'uuid', 'ID', 'params', `return Boolean(${d});`)({ has }, has, yes, yes, params));
};

describe('doors of the staff pages and links to them', () => {
  it('finds the pages and their doors', () => { expect(PAGES.length).toBeGreaterThan(110); expect(PAGES.filter((p) => p.doors.length > 0).length).toBeGreaterThan(60); });
  it('every page has a door, or a reason why not', () => {
    expect(PAGES.filter((p) => p.doors.length === 0 && !DECIDED[p.path]).map((p) => p.path)).toEqual([]);
    expect(Object.keys(DECIDED).filter((p) => !PAGES.some((x) => x.path === p))).toEqual([]);
  });
  it('a link is offered exactly to whoever finds the page open', () => {
    const wrong: string[] = [];
    for (const page of PAGES) {
      if (page.doors.length === 0 || DECIDED[page.path]) continue;
      const address = page.path.replace(/\*/g, ID); const rights = Array.from(new Set([...page.rights, ...RULED.flatMap((r) => (address.startsWith(r.replace(/\*/g, ID)) ? needsOf(r) : []))])).slice(0, 10);
      const bad = subsets(rights).find((s) => open(page, s) !== mayOpen(address, (p) => s.includes(p)));
      if (bad) wrong.push(`${page.path}: with [${bad.join(', ') || 'nothing'}] the page is ${open(page, bad) ? 'open, the link hidden' : 'closed, the link offered'}`);
    }
    expect(wrong).toEqual([]);
  });
  it('each list in Settings asks for the same right as the links to it', () => {
    const all = ['masters.manage', 'staff.manage', 'journey.manage', 'call.scorecard'];
    expect(LISTS.filter((l) => all.some((p) => mayOpen(`/settings/${l.key}/${ID}`, (x) => x === p) !== (p === l.permission))).map((l) => `${l.key} asks for ${l.permission}`)).toEqual([]);
    for (const p of all) expect(mayOpen('/settings', (x) => x === p)).toBe(true); expect(mayOpen('/settings', () => false)).toBe(false);
  });
  it('no rule stands for a page that does not exist', () => {
    const plain = readdirSync(join(__dirname, '../src/app/(plain)'), { recursive: true }).map(String).filter((f) => f.endsWith('page.tsx')).map((f) => `/${f.replace(/\/?page\.tsx$/, '').replace(/\[[^\]]+\]/g, '*')}`);
    const there = [...PAGES.map((p) => p.path), ...plain]; const fits = (rule: string) => there.some((p) => { const a = rule.split('/'); const b = p.split('/'); return a.length <= b.length && a.every((x, i) => x === '*' || b[i] === '*' || x === b[i]); });
    expect(RULED.filter((r) => !fits(r))).toEqual([]);
  });
});
