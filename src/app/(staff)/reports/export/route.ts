import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getPermissions, getStaffProfile } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { readDay, todayIST } from '@/lib/appointments';
import { csvCell } from '@/lib/csv';
import { flatten, type Outlook } from '@/lib/outlook';
import { REPORT_TABS } from '@/lib/reports';

export const dynamic = 'force-dynamic';

/** One Reports tab as a file that opens in Excel, for the same days and centre as on screen. The download is written to the log. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get('tab') ?? '';
  const tab = REPORT_TABS[key];
  const profile = await getStaffProfile();
  if (!tab || !profile) return new NextResponse('Not found', { status: 404 });
  if (!(await getPermissions()).has('cockpit.view')) return new NextResponse('Your role does not include reports.', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const to = url.searchParams.get('to') ? readDay(url.searchParams.get('to') ?? undefined) : todayIST();
  const from = url.searchParams.get('from') ? readDay(url.searchParams.get('from') ?? undefined) : `${to.slice(0, 8)}01`;
  const centre = getFilters().centre ?? null;
  const crm = createClient().schema('crm');
  const lines: string[] = [csvCell(`Health1 Connect: ${tab.label}`), csvCell(tab.dated ? `Days: ${from} to ${to}` : 'As of now'), csvCell(centre ? 'One centre (as chosen on screen)' : 'All centres you may see'), ''];
  for (const source of tab.sources) {
    const { data, error } = await crm.rpc(source.fn, tab.dated ? { p_from: from, p_to: to, p_centre: centre } : { p_centre: centre });
    if (error) return new NextResponse('The report could not be made. Go back and try again.', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    lines.push(csvCell(source.title), source.columns.map(([, label]) => csvCell(label)).join(','));
    for (const row of (source.part ? flatten(data as Outlook, source.part) : (data ?? [])) as Record<string, unknown>[]) {
      lines.push(source.columns.map(([k, , kind]) => csvCell(kind === 'rupees' && row[k] !== null && row[k] !== undefined ? Math.round(Number(row[k]) / 100) : row[k])).join(','));
    }
    lines.push('');
  }
  await crm.rpc('log_read', { p_table: `report:${key}`, p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id, p_action: 'export' });
  return new NextResponse(`\uFEFF${lines.join('\r\n')}\r\n`, {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="health1-${key}-${from}-to-${to}.csv"`, 'Cache-Control': 'no-store' },
  });
}
