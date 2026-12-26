import { NextResponse } from 'next/server';
import { csvCell } from '@/lib/csv';
import { getFilters } from '@/lib/filters';
import { LEAKS, PARTS, type Detail, type LeakRow } from '@/lib/leaks';
import { place, plain, sexAge } from '@/lib/line';
import { getActiveRole, getPermissions, getStaffProfile } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const text = (message: string, status: number) => new NextResponse(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

/** The patients behind one number of "Where we lose patients", as a file that opens in Excel. The database checks the right and writes the download down. */
export async function GET(request: Request) {
  const at = new URL(request.url).searchParams; const get = (k: string) => at.get(k) || null; const link = get('link'); const part = get('part') ?? 'open';
  const profile = await getStaffProfile(); if (!profile || !link || !LEAKS[link] || !(PARTS as string[]).includes(part)) return text('Not found', 404);
  if (!(await getPermissions()).has('export.bulk')) return text('Your role does not include downloads.', 403);
  const centre = getActiveRole(profile)?.centre_id ?? getFilters().centre ?? null; const crm = createClient().schema('crm'); const rows: LeakRow[] = []; let first: Detail | null = null;
  for (let page = 0; page < 50; page++) {
    const { data, error } = await crm.rpc('leakage', { p: { days: get('days'), centre, link, part, hospital: get('hospital'), doctor: get('doctor'), speciality: get('speciality'), side: get('side'), reason: get('reason'), q: get('q'), page, export: true } });
    if (error || !data) return text('The list could not be made. Go back and try again.', 500);
    const d = data as Detail; first ??= d; rows.push(...d.rows); if (rows.length >= d.found || d.rows.length === 0) break;
  }
  const w = LEAKS[link]; const money = Boolean(first?.money) && link === 'surgery';
  const lines = [csvCell(`Health1 Connect: ${w.title}, ${w[part as keyof typeof w]}`), csvCell(`Days: ${first?.from} to ${first?.to}`), '',
    ['Patient', 'Health1 ID', 'Age, sex', 'What', w.side, 'Doctor', 'Hospital', 'Day', 'Reason', 'With', ...(money ? ['Cost, rupees'] : [])].map((v) => csvCell(v)).join(','),
    ...rows.map((r) => [plain(r.name), r.h1, sexAge(r.age, r.sex), r.what, r.side, plain(r.doctor), place(r.place), r.on, r.reason, plain(r.with), ...(money ? [r.money === null ? null : Math.round(r.money / 100)] : [])].map((v) => csvCell(v)).join(','))];
  return new NextResponse(`\uFEFF${lines.join('\r\n')}\r\n`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="health1-lost-${link}-${part}-${first?.to}.csv"`, 'Cache-Control': 'no-store' } });
}
