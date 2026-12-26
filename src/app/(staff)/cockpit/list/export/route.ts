import { NextResponse } from 'next/server';
import { todayIST } from '@/lib/appointments';
import { BEHIND, type BehindData, type BehindRow } from '@/lib/behind';
import { csvCell } from '@/lib/csv';
import { getFilters } from '@/lib/filters';
import { place, plain, sexAge } from '@/lib/line';
import { readPeriod } from '@/lib/period';
import { getActiveRole, getPermissions, getStaffProfile } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const text = (message: string, status: number) => new NextResponse(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

/** The patients behind one number, as a file that opens in Excel. The database checks the right and writes the download down. */
export async function GET(request: Request) {
  const at = new URL(request.url).searchParams; const get = (k: string) => at.get(k) || null; const of = get('of') ?? ''; const w = BEHIND[of]; const profile = await getStaffProfile(); if (!profile || !w) return text('Not found', 404);
  if (!(await getPermissions()).has('export.bulk')) return text('Your role does not include downloads.', 403);
  const period = readPeriod({ days: get('days') ?? undefined, from: get('from') ?? undefined, to: get('to') ?? undefined }, todayIST()); const centre = getActiveRole(profile)?.centre_id ?? getFilters().centre ?? get('centre'); const crm = createClient().schema('crm'); const rows: BehindRow[] = []; let first: BehindData | null = null;
  for (let page = 0; page < 20; page++) {
    const { data, error } = await crm.rpc('behind', { p: { of, from: period.from, to: period.to, centre, doctor: get('doctor'), theatre: get('theatre'), q: get('q'), about: get('about'), by: get('by'), page, export: true } }); if (error || !data) return text('The list could not be made. Go back and try again.', 500);
    const d = data as BehindData; first ??= d; rows.push(...d.rows); if (rows.length >= d.found || d.rows.length === 0) break;
  }
  const when = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }); const money = Boolean(first?.money);
  const lines = [csvCell(`Health1 Connect: ${w.title}`), csvCell(w.now ? 'As of now' : `Days: ${period.from} to ${period.to}`), csvCell([plain(first?.doctor), first?.theatre, first?.place ? place(first.place) : 'All hospitals you may see'].filter(Boolean).join(', ')), '',
    ['Name', 'Health1 ID', 'Age, sex', w.what, w.state, 'Doctor', 'Hospital', w.when, ...(money ? ['Cost, rupees'] : [])].map((v) => csvCell(v)).join(','),
    ...rows.map((r) => [plain(r.name), r.h1, sexAge(r.age, r.sex), r.what, r.state, plain(r.doctor), place(r.place), when.format(new Date(r.at)), ...(money ? [r.money === null ? null : Math.round(r.money / 100)] : [])].map((v) => csvCell(v)).join(','))];
  return new NextResponse(`\uFEFF${lines.join('\r\n')}\r\n`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="health1-${of.replace(/_/g, '-')}-${period.to}.csv"`, 'Cache-Control': 'no-store' } });
}
