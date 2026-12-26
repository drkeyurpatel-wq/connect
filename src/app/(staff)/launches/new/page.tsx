import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { Panel } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { todayIST } from '@/lib/appointments';
import { getFilters } from '@/lib/filters';
import { plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { StartLaunchForm } from '../LaunchForms';

/** Pick the doctor and the joining day; every step gets its day from it. */
export default async function NewLaunchPage() {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('marketing.manage') && !permissions.has('cockpit.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null;
  let q = createClient().schema('crm').from('consultant').select('id, full_name, speciality:speciality_id(name)').eq('active', true).is('deleted_at', null).order('full_name').limit(1000); if (centre) q = q.eq('centre_id', centre);
  const doctors = (((await q).data ?? []) as unknown as { id: string; full_name: string; speciality: { name: string } | null }[]).map((d) => ({ id: d.id, label: [plain(d.full_name), d.speciality?.name].filter(Boolean).join(', ') }));
  return (
    <>
      <SubHead back="Doctor launches" backTo="/launches" title="Start a doctor launch" note="Every step gets its day from the joining day." />
      <Panel className="mt-3 max-w-xl p-4">
        {doctors.length > 0 ? <StartLaunchForm doctors={doctors} today={todayIST()} /> : <p className="text-grid text-slate-600">No doctor is entered at this hospital yet.</p>}
        {permissions.has('masters.manage') ? <p className="mt-3 border-t border-line pt-3 text-xs text-slate-600"><span>Not in the list?</span> <Link href="/settings/consultants" className="font-medium text-teal-800 hover:underline">Add the doctor in Settings</Link></p> : null}
      </Panel>
    </>
  );
}
