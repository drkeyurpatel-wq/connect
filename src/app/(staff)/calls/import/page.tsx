import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { EarlierUploads, type UploadRow } from '@/components/hq/Uploads';
import { Panel, PanelHead } from '@/components/hq/ui';
import { place } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { CallImportForm } from './CallImportForm';

/** Upload the day's call log from the phone system. */
export default async function CallImportPage() {
  const { profile, role, permissions } = await requireStaff(); if (!permissions.has('call.import')) notFound();
  const crm = createClient().schema('crm');
  const [centres, batches] = await Promise.all([
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('import_batch').select('id, file_name, created_at, rows_total, rows_new, finished_at').eq('is_call_log', true).is('deleted_at', null).order('created_at', { ascending: false }).limit(10),
  ]);
  const options = ((centres.data ?? []) as { id: string; name: string }[]).filter((c) => !role?.centre_id || c.id === role.centre_id).map((c) => ({ value: c.id, label: place(c.name) ?? c.name }));
  return (
    <>
      <SubHead back="Calls" backTo="/calls" title="Upload the call log" note="The day's calls from the phone system." />
      <CallImportForm centres={options} defaultCentre={options.find((c) => c.value === (role?.centre_id ?? profile.home_centre_id))?.value ?? options[0]?.value ?? ''}>
        <Panel><PanelHead title="What the file needs" /><div className="space-y-2 p-3 text-grid text-slate-700"><p>Export the day&apos;s calls and save them as CSV. Three columns are needed: the <b className="font-semibold">date and time</b>, the <b className="font-semibold">phone number</b> and the <b className="font-semibold">direction</b>.</p><p>Also read: call id, status, agent, queue, talk time, waiting time.</p></div></Panel>
        <Panel><PanelHead title="What happens with each call" /><ul className="space-y-1.5 p-3 text-grid text-slate-700"><li>It is put with its patient or enquiry.</li><li>Somebody we do not know becomes a new enquiry.</li><li>A missed call that nobody returned becomes a call to make.</li><li>The same file again adds nothing.</li></ul></Panel>
        <EarlierUploads rows={(batches.data ?? []) as UploadRow[]} base="/calls/import" />
      </CallImportForm>
    </>
  );
}
