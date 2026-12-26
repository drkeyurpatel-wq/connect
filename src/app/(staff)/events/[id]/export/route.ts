import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { formatDateTimeIST } from '@/lib/format';
import { csvCell, csvFile } from '@/lib/csv';
import { everyRow } from '@/lib/paged';

export const dynamic = 'force-dynamic';

const COLUMNS: [string, string][] = [
  ['full_name', 'Name'], ['health1_id', 'Health1 ID'], ['mobile', 'Mobile'], ['status', 'Status'], ['category', 'Category'], ['organisation', 'Organisation'], ['city', 'City'],
  ['speciality', 'Speciality'], ['registration_number', 'Registration number'], ['registered_at', 'Registered on'], ['days_checked_in', 'Days checked in'],
  ['last_check_in', 'Last check-in'], ['certificate_number', 'Certificate number'],
];

/** The delegate list of one event as a file that opens in Excel. The database checks the permission and writes the download to the log. */
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return new NextResponse('Not found', { status: 404 });
  const crm = createClient().schema('crm');
  const { rows, error } = await everyRow<Record<string, unknown>>((a, b) => crm.rpc('programme_export', { p_programme: params.id }).range(a, b));
  if (error) {
    return new NextResponse(error.code === '42501' ? 'Your role is not allowed to download lists. Ask the unit head.' : 'The list could not be made. Go back and try again.',
      { status: error.code === '42501' ? 403 : 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  const body = rows.map((r) => COLUMNS.map(([key]) => csvCell(key === 'registered_at' || key === 'last_check_in' ? (r[key] ? formatDateTimeIST(String(r[key])) : null) : r[key], { phone: key === 'mobile' })));
  const { data: ev } = await crm.from('programme').select('code').eq('id', params.id).maybeSingle();
  const name = `${String((ev as { code?: string } | null)?.code ?? 'event').replace(/[^a-z0-9-]+/gi, '-')}-delegates.csv`;
  return new NextResponse(csvFile(COLUMNS.map(([, label]) => label), body), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' },
  });
}
