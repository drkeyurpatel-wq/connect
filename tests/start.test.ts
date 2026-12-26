import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ICONS } from '@/components/staff/icons';
import { firstWays, ROLES_WITH_START, startsFor } from '@/lib/start';

const DB = process.env.TEST_DB ?? ''; const everything = () => true;

describe('what a desk begins with when nothing is waiting', () => {
  it.each(ROLES_WITH_START)('%s: pages that exist, with a picture', (role) => {
    const all = startsFor(role, everything); expect(all.length).toBeGreaterThan(0); expect(all.length).toBeLessThanOrEqual(3);
    for (const s of all) { expect(existsSync(`src/app/(staff)${s.href}/page.tsx`), s.href).toBe(true); expect(ICONS[s.icon], s.icon).toBeTruthy(); }
  });
  it('is left out when the person may not open it', () => { expect(startsFor('front_desk', (p) => p === 'appointment.manage').map((s) => s.href)).toEqual(['/appointments/new']); expect(startsFor('front_desk', () => false)).toEqual([]); expect(startsFor(null, everything)).toEqual([]); });
  it('a manager gets the ways in which the first patients come', () => { expect(firstWays((p) => ['lead.work', 'lead.import'].includes(p)).map((w) => w.href)).toEqual(['/leads/new', '/leads/import']); });
  it.skipIf(!DB)('every desk of the hospital has at least one step it may take', () => {
    const rows = execFileSync('psql', [DB, '-At', '-c', `select r.code || '|' || string_agg(p.code, ',') from crm.role r join crm.role_permission rp on rp.role_id = r.id and rp.deleted_at is null join crm.permission p on p.id = rp.permission_id where r.deleted_at is null group by r.code`]).toString().trim().split('\n');
    const rights = new Map(rows.map((x) => x.split('|') as [string, string]).map(([k, v]) => [k, new Set(v.split(','))]));
    for (const role of ROLES_WITH_START) expect(startsFor(role, (p) => rights.get(role)?.has(p) ?? false).length, role).toBeGreaterThan(0);
  });
});
