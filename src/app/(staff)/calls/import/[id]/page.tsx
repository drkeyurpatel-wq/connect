import { notFound } from 'next/navigation';
import { Facts } from '@/components/hq/List';
import { LeftOut } from '@/components/hq/SheetBox';
import { SubHead } from '@/components/hq/Table';
import { leftOut } from '@/components/hq/Uploads';
import { btn, Chip, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { clock, dayMonth } from '@/lib/due';
import { place } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Batch = { id: string; file_name: string; created_at: string; rows_total: number; rows_new: number; rows_repeat: number; rows_seen_before: number; problems: { row: string; why: string }[]; finished_at: string | null; is_training: boolean; centre: { name: string } | null };

/** What one call-log upload did. */
export default async function CallImportResultPage({ params, searchParams }: { params: { id: string }; searchParams: { skipped?: string; first?: string } }) {
  const { permissions } = await requireStaff(); if (!permissions.has('call.import') || !uuid.test(params.id)) notFound(); const crm = createClient().schema('crm');
  const [{ data }, { data: counted }] = await Promise.all([crm.from('import_batch').select('id, file_name, created_at, rows_total, rows_new, rows_repeat, rows_seen_before, problems, finished_at, is_training, centre:centre_id(name)').eq('id', params.id).eq('is_call_log', true).is('deleted_at', null).maybeSingle(), crm.rpc('call_log_numbers', { p_batch: params.id })]);
  const b = data as unknown as Batch | null; if (!b) notFound();
  const n = (counted ?? { waiting: 0, several: 0, no_agent: 0 }) as { waiting: number; several: number; no_agent: number }; const skipped = leftOut(searchParams.first); const count = Number(searchParams.skipped ?? 0) || 0; const some = (v: number) => <span data-keep-words>{v.toLocaleString('en-IN')}</span>; const bad = [...skipped, ...b.problems];
  return (
    <>
      <SubHead back="Upload the call log" backTo="/calls/import" title={b.file_name} note={<span data-keep-words>{[`${dayMonth(b.created_at)}, ${clock(b.created_at)}`, place(b.centre?.name ?? null)].filter(Boolean).join(', ')}</span>}>{b.is_training ? <Chip>Practice</Chip> : null}<Link href={`/calls?upload=${b.id}`} className={btn('main', 'md')}>See these calls</Link></SubHead>
      {b.finished_at ? null : <p role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-grid text-amber-950">This upload stopped part-way. Upload the same file again to carry on; nothing is added twice.</p>}
      <Facts items={[
        { label: 'Calls added', value: some(b.rows_new), note: 'with their patient or enquiry', href: `/calls?upload=${b.id}` }, { label: 'New enquiries', value: some(b.rows_repeat), note: 'from people we did not know' },
        { label: 'Still to call back', value: some(n.waiting), note: 'missed, each is a call to make', tone: n.waiting > 0 ? 'bad' : undefined }, { label: 'Several people on the number', value: some(n.several), note: 'put with whoever was here last' },
        { label: 'Agent not known', value: some(n.no_agent), note: 'write their phone name in Settings, Staff', tone: n.no_agent > 0 ? 'warn' : undefined }, { label: 'Uploaded before', value: some(b.rows_seen_before), note: 'nothing was added again' }]} />
      {bad.length > 0 || count > 0 ? <Panel className="mt-3"><PanelHead title="Left out" note="The direction or the time could not be read, or the call was in the file twice." /><LeftOut rows={bad} total={Math.max(count + b.problems.length, bad.length)} /></Panel> : null}
    </>
  );
}
