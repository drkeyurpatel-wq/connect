import { NextResponse, type NextRequest } from 'next/server';
import { csvCell, csvFile } from '@/lib/csv';
import { firstSort, PAYER, place, plain, readParams, stageLabel, type ListKey, type QueueData } from '@/lib/line';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const day = (v: string | null) => (v ? new Date(Date.parse(v.length === 10 ? `${v}T00:00:00+05:30` : v)).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', ...(v.length > 10 ? { hour: '2-digit', minute: '2-digit' } : {}) }) : '');

/** The list as it is filtered on screen, as a file for Excel. The database checks the right to download and writes it to the log. */
export async function GET(request: NextRequest) {
  const get = (k: string) => request.nextUrl.searchParams.get(k); const p = readParams(get); const list = (get('list') ?? '') as ListKey; const id = (v: string | null) => (v && uuid.test(v) ? v : null); const s = p.sort ? { sort: p.sort, up: p.up } : firstSort(list);
  const { data, error } = await createClient().schema('crm').rpc('queue', { p: { ...p, ...s, stop: list, doctor: id(p.doctor), staff: id(p.staff), speciality: id(p.speciality), centre: id(get('centre')), role: id(get('role')), export: true } });
  if (error || !data) return new NextResponse(error?.code === '42501' ? 'Your role does not include downloads.' : 'The file could not be made. Go back and try again.', { status: error?.code === '42501' ? 403 : 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const c = (v: unknown) => csvCell(v);
  const file = csvFile(['Risk', 'Patient', 'Health1 ID', 'Age', 'Hospital', 'For', 'Doctor', 'Where', 'Next step', 'Desk', 'Person', 'Due', 'Late', 'Date', 'Who pays', 'Value in rupees', 'Why'],
    (data as QueueData).rows.map((r) => [c(r.risk), c(r.name), c(r.h1), c(r.age), c(place(r.centre)), c(r.what), c(plain(r.doctor)), c(stageLabel(r.stop, r.stage)), c(r.title ?? r.state), c(r.desk), c(plain(r.staff)), c(day(r.due)), c(r.late ? 'Yes' : ''), c(day(r.at ?? r.plan_on)), c(r.payer ?? PAYER[r.payer_type ?? ''] ?? ''), c(r.value ? Math.round(r.value / 100) : ''), c(r.why)]));
  return new NextResponse(file, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="health1-${/^[a-z]+$/.test(list) ? list : 'list'}.csv"`, 'Cache-Control': 'no-store' } });
}
