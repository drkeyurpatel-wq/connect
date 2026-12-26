import { NextResponse } from 'next/server';
import { todayIST } from '@/lib/appointments';
import { REACHED, stepOf, type CampaignPatient, type CampaignPatients } from '@/lib/campaigns';
import { csvCell } from '@/lib/csv';
import { getFilters } from '@/lib/filters';
import { place, plain, sexAge } from '@/lib/line';
import { readPeriod } from '@/lib/period';
import { getActiveRole, getPermissions, getStaffProfile } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const text = (message: string, status: number) => new NextResponse(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

/** The patients of a campaign as a file that opens in Excel. The database checks the right and writes the download down. */
export async function GET(request: Request) {
  const at = new URL(request.url).searchParams; const get = (k: string) => at.get(k) || null; const profile = await getStaffProfile(); if (!profile) return text('Not found', 404);
  if (!(await getPermissions()).has('export.bulk')) return text('Your role does not include downloads.', 403);
  const [step, , title] = stepOf(get('step') ?? undefined); const period = readPeriod({ days: get('days') ?? undefined, from: get('from') ?? undefined, to: get('to') ?? undefined }, todayIST()); const centre = getActiveRole(profile)?.centre_id ?? getFilters().centre ?? null; const crm = createClient().schema('crm'); const rows: CampaignPatient[] = []; let name: string | null = null;
  for (let page = 0; page < 20; page++) {
    const { data, error } = await crm.rpc('campaign_patients', { p: { from: period.from, to: period.to, centre, campaign: get('campaign'), key: get('key'), by: get('by'), step, q: get('q'), page, export: true } }); if (error || !data) return text('The list could not be made. Go back and try again.', 500);
    const d = data as CampaignPatients; name ??= [d.campaign, d.name].filter(Boolean).join(', ') || null; rows.push(...d.rows); if (rows.length >= d.found || d.rows.length === 0) break;
  }
  const when = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const lines = [csvCell(`Health1 Connect: ${title}${name ? `, ${name}` : ''}`), csvCell(`Days: ${period.from} to ${period.to}`), '', ['Name', 'Health1 ID', 'Age, sex', 'Asked about', 'Got as far as', 'Calls made', 'Closed because', 'Came from', 'With', 'Hospital', 'Asked on'].map((v) => csvCell(v)).join(','),
    ...rows.map((r) => [plain(r.name), r.h1, sexAge(r.age, r.sex), r.what, REACHED[r.reached]?.label ?? r.reached, r.tries, r.lost, r.source, plain(r.with), place(r.place), when.format(new Date(r.at))].map((v) => csvCell(v)).join(','))];
  return new NextResponse(`\uFEFF${lines.join('\r\n')}\r\n`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="health1-campaign-patients-${period.to}.csv"`, 'Cache-Control': 'no-store' } });
}
