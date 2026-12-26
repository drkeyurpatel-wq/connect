import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { EarlierUploads, type UploadRow } from '@/components/hq/Uploads';
import { Panel, PanelHead } from '@/components/hq/ui';
import { place } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { ImportForm } from './ImportForm';

/** Upload a sheet of enquiries: a LeadSquared export, a list from a camp, or any sheet with a name and a mobile number. */
export default async function ImportPage() {
  const { profile, role, permissions } = await requireStaff(); if (!permissions.has('lead.import')) notFound();
  const crm = createClient().schema('crm');
  const [centres, sources, batches] = await Promise.all([
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('source').select('code, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('import_batch').select('id, file_name, created_at, rows_total, rows_new, finished_at').eq('is_call_log', false).is('deleted_at', null).order('created_at', { ascending: false }).limit(10),
  ]);
  const options = ((centres.data ?? []) as { id: string; name: string }[]).filter((c) => !role?.centre_id || c.id === role.centre_id).map((c) => ({ value: c.id, label: place(c.name) ?? c.name }));
  return (
    <>
      <SubHead back="Enquiries" backTo="/leads" title="Upload enquiries" note="From LeadSquared, a camp, or any sheet with names and mobile numbers." />
      <ImportForm centres={options} defaultCentre={options.find((c) => c.value === (role?.centre_id ?? profile.home_centre_id))?.value ?? options[0]?.value ?? ''} sources={((sources.data ?? []) as { code: string; name: string }[]).map((s) => ({ value: s.code, label: s.name }))}>
        <Panel><PanelHead title="What the file needs" /><div className="space-y-2 p-3 text-grid text-slate-700"><p>The first row holds the headings. Two are needed: <b className="font-semibold">Name</b> (or First Name and Last Name) and <b className="font-semibold">Mobile</b> (or Phone).</p><p>Also read: City, Centre or Branch, Speciality or Department, Notes, Lead Source, Lead Stage, Owner, Created On. An export of LeadSquared works as it is.</p></div></Panel>
        <Panel><PanelHead title="Nobody is added twice" /><ul className="space-y-1.5 p-3 text-grid text-slate-700"><li>Somebody on record already keeps their Health1 ID.</li><li>With an open enquiry, the new one is added to it.</li><li>The same file again adds nothing.</li></ul></Panel>
        <EarlierUploads rows={(batches.data ?? []) as UploadRow[]} base="/leads/import" />
      </ImportForm>
    </>
  );
}
