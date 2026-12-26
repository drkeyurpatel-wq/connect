import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { formatDateTimeIST } from '@/lib/format';
import { csvCell, csvFile } from '@/lib/csv';
import { everyRow } from '@/lib/paged';
import { G_CATEGORY, G_CHANNEL, G_RELATION, G_SEVERITY, G_STATUS } from '@/lib/grievance';

export const dynamic = 'force-dynamic';

const COLUMNS: [string, string][] = [
  ['ref_no', 'Reference'], ['centre_name', 'Centre'], ['received_at', 'Received'], ['complainant', 'Complainant'], ['health1_id', 'Health1 ID'],
  ['complainant_relation', 'Who'], ['channel', 'How it came'], ['category', 'About'], ['severity', 'Severity'], ['detail', 'Grievance'],
  ['acknowledged_at', 'Acknowledged'], ['hours_to_acknowledge', 'Hours to acknowledge'], ['owner_name', 'Handled by'], ['root_cause', 'Root cause'],
  ['corrective_action', 'Corrective action'], ['preventive_action', 'Preventive action'], ['resolution_note', 'Resolution'], ['resolved_at', 'Resolved'],
  ['days_open', 'Days to resolve'], ['resolved_in_time', 'Resolved in time'], ['complainant_informed', 'Complainant told'], ['complainant_satisfied', 'Satisfied'],
  ['reviewed_at', 'Reviewed'], ['reviewed_by_name', 'Reviewed by'], ['review_note', 'Review note'], ['status', 'Status'],
];
const NAMES: Record<string, Record<string, string>> = { complainant_relation: G_RELATION, channel: G_CHANNEL, category: G_CATEGORY, severity: G_SEVERITY, status: G_STATUS };
const DATES = new Set(['received_at', 'acknowledged_at', 'resolved_at', 'reviewed_at']);

/** The grievance register for one month as a file that opens in Excel. The database checks the rights and writes the download to the log. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const month = /^\d{4}-\d{2}$/.test(url.searchParams.get('month') ?? '') ? url.searchParams.get('month')! : null;
  const centre = /^[0-9a-f-]{36}$/i.test(url.searchParams.get('centre') ?? '') ? url.searchParams.get('centre') : null;
  const from = month ? `${month}-01` : null;
  const to = month ? new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10) : null;
  const crm = createClient().schema('crm'); const { rows, error } = await everyRow<Record<string, unknown>>((a, b) => crm.rpc('grievance_export', { p_centre: centre, p_from: from, p_to: to }).order('received_at').order('id').range(a, b));
  if (error) {
    return new NextResponse(error.code === '42501' ? 'Your role is not allowed to download the register. Ask the unit head.' : 'The register could not be made. Go back and try again.',
      { status: error.code === '42501' ? 403 : 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  const body = rows.map((r) => COLUMNS.map(([key]) => {
    const v = r[key];
    if (DATES.has(key)) return csvCell(v ? formatDateTimeIST(String(v)) : null);
    if (NAMES[key]) return csvCell(v ? NAMES[key][String(v)] ?? v : null);
    if (typeof v === 'boolean') return csvCell(v ? 'Yes' : 'No');
    if (key === 'complainant_satisfied') return csvCell(v === 'yes' ? 'Yes' : v === 'no' ? 'No' : v ? 'Not known' : null);
    return csvCell(v);
  }));
  return new NextResponse(csvFile(COLUMNS.map(([, label]) => label), body), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="grievance-register-${month ?? 'all'}.csv"`, 'Cache-Control': 'no-store' },
  });
}
