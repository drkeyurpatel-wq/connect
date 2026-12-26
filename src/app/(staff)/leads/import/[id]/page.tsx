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
type Batch = { file_name: string; created_at: string; rows_total: number; rows_new: number; rows_repeat: number; rows_seen_before: number; rows_refused: number; problems: { row: string; why: string }[]; finished_at: string | null; is_old_data: boolean; is_training: boolean; source: { name: string } | null; centre: { name: string } | null };

/** What one upload did: how many new enquiries, how many were known already, and which rows could not be used. */
export default async function ImportResultPage({ params, searchParams }: { params: { id: string }; searchParams: { skipped?: string; first?: string } }) {
  const { permissions } = await requireStaff(); if (!permissions.has('lead.import') || !uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').from('import_batch').select('id, file_name, created_at, rows_total, rows_new, rows_repeat, rows_seen_before, rows_refused, problems, finished_at, is_old_data, is_training, source:source_id(name), centre:centre_id(name)').eq('id', params.id).eq('is_call_log', false).is('deleted_at', null).maybeSingle();
  const b = data as unknown as Batch | null; if (!b) notFound();
  const skipped = leftOut(searchParams.first); const count = Number(searchParams.skipped ?? 0) || 0; const some = (v: number) => <span data-keep-words>{v.toLocaleString('en-IN')}</span>; const bad = [...skipped, ...b.problems];
  return (
    <>
      <SubHead back="Upload enquiries" backTo="/leads/import" title={b.file_name} note={<span data-keep-words>{[`${dayMonth(b.created_at)}, ${clock(b.created_at)}`, place(b.centre?.name ?? null), b.source?.name].filter(Boolean).join(', ')}</span>}>{b.is_old_data ? <Chip>Old enquiries</Chip> : null}{b.is_training ? <Chip>Practice</Chip> : null}<Link href="/leads" className={btn('main', 'md')}>See the enquiries</Link></SubHead>
      {b.finished_at ? null : <p role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-grid text-amber-950">This upload stopped part-way. Upload the same file again to carry on; nothing is added twice.</p>}
      <Facts items={[
        { label: 'New enquiries', value: some(b.rows_new), note: 'on the call centre’s list', href: '/leads' }, { label: 'Had an open enquiry', value: some(b.rows_repeat), note: 'the new one was added to it' },
        { label: 'Uploaded before', value: some(b.rows_seen_before), note: 'nothing was added again' }, { label: 'Not used', value: some(count + b.rows_refused), note: 'see the reasons below', tone: count + b.rows_refused > 0 ? 'warn' : undefined }]} />
      {bad.length > 0 || count > 0 ? <Panel className="mt-3"><PanelHead title="Left out" note="Correct these rows in the sheet and upload them as a new file." /><LeftOut rows={bad} total={Math.max(count + b.rows_refused, bad.length)} /></Panel> : null}
    </>
  );
}
