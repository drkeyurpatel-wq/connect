import { notFound } from 'next/navigation';
import { AliveLine, DiedLine } from '@/components/hq/Died';
import { SubHead } from '@/components/hq/Table';
import { Panel, PanelHead, TWO } from '@/components/hq/ui';
import { todayIST } from '@/lib/appointments';
import { dayMonth } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { DetailsForm, MobileForm } from '../PersonForms';

const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
/** A patient's details and main mobile number are changed. */
export default async function PersonEdit({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff(); if (!permissions.has('person.edit') || !ID.test(params.id)) notFound(); const crm = createClient().schema('crm');
  const { data } = await crm.from('person').select('id, centre_id, health1_id, full_name, date_of_birth, dob_estimated, gender, city, area, pincode, preferred_language, mobile_masked, died_on, merged_into_id, deleted_at').eq('id', params.id).maybeSingle();
  const p = data as (Record<string, string | null> & { id: string; centre_id: string; full_name: string; health1_id: string }) | null; const guess = Boolean((data as { dob_estimated?: boolean } | null)?.dob_estimated); if (!p || p.deleted_at || p.merged_into_id) notFound();
  await crm.rpc('log_read', { p_table: 'person', p_row_id: p.id, p_person_id: p.id, p_centre_id: p.centre_id });
  const current = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === 'string' ? v : '']));
  return (
    <>
      <SubHead back={p.full_name} backTo={`/people/${p.id}`} title="Change details" note={<><span data-keep-words>{p.health1_id}</span>. <span>The Health1 ID never changes.</span></>} />
      <div className={TWO}>
        <div className="min-w-0"><DetailsForm personId={p.id} current={guess ? { ...current, date_of_birth: '' } : current} estimated={guess ? current.date_of_birth : undefined} today={todayIST()} /></div>
        <aside className="space-y-3">
          <Panel><PanelHead title="Mobile number" note={p.mobile_masked ? <span data-keep-words>{p.mobile_masked}</span> : <span>none on record</span>} /><div className="p-3"><p className="mb-2.5 text-grid text-slate-700">The number from before stays on the record as a second one.</p><MobileForm personId={p.id} /></div></Panel>
          <Panel><div className="p-3">{p.died_on ? <><p className="text-head font-semibold"><span>Died on</span> <span data-keep-words>{dayMonth(p.died_on)}</span></p><p className="mb-3 mt-1 text-grid text-slate-700">Nobody calls or books for this patient any more.</p>{permissions.has('person.merge') ? <AliveLine person={p.id} /> : null}</> : <DiedLine person={p.id} />}</div></Panel>
        </aside>
      </div>
    </>
  );
}
