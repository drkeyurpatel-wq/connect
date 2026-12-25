import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Quiet, quietLink } from '@/components/line/Group';
import { Back } from '@/components/line/HeadSlip';
import { OneTap } from '@/components/line/OneTap';
import { Go, Stub, Who } from '@/components/line/Slip';
import { PAYER_LABEL } from '@/lib/beds';
import { clock, dayMonth, dayWord, span } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { setBedStatus, wardAccept } from '../actions';
import { HoldBed, MoveBed, OutOfUse } from '../BedForms';

type Bed = {
  id: string; centre_id: string; ward_name: string; code: string; room_type: string; status: string; status_since: string; status_note: string | null; admission_id: string | null; full_name: string | null; health1_id: string | null; consultant_name: string | null; payer_type: string | null; day_of_stay: number | null; ward_accepted_at: string | null;
  reserved_case_id: string | null; reserved_for_name: string | null; reserved_for_date: string | null; cleaning_seconds: number | null;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE: Record<string, string> = { ready: 'Free', reserved: 'Kept for a patient', occupied: 'Patient in bed', cleaning: 'Being cleaned', blocked: 'Kept empty', maintenance: 'Under repair' };
const fold = 'rounded-lg border border-slate-300 bg-white p-4';

/** One bed: who is in it, and what can be done with it now. */
export default async function BedPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('bed.view') || !uuid.test(params.id)) notFound();
  const canManage = permissions.has('bed.manage'); const crm = createClient().schema('crm');
  const { data } = await crm.from('bed_live').select('id, centre_id, ward_name, code, room_type, status, status_since, status_note, admission_id, full_name, health1_id, consultant_name, payer_type, day_of_stay, ward_accepted_at, reserved_case_id, reserved_for_name, reserved_for_date, cleaning_seconds').eq('id', params.id).maybeSingle();
  const b = data as Bed | null;
  if (!b) notFound();
  const [stayRow, cases, free, log] = await Promise.all([
    b.admission_id ? crm.from('admission_live').select('person_id, admission_case_id, admitted_at').eq('id', b.admission_id).maybeSingle() : Promise.resolve({ data: null }),
    canManage && b.status === 'ready' ? crm.from('admission_case_live').select('id, full_name, planned_admission_on, room_type').eq('centre_id', b.centre_id).is('closed_at', null).not('planned_admission_on', 'is', null).order('planned_admission_on').limit(200) : Promise.resolve({ data: [] }),
    canManage && b.status === 'occupied' ? crm.from('bed_live').select('id, code, ward_name').eq('centre_id', b.centre_id).eq('status', 'ready').order('ward_order').order('code').limit(500) : Promise.resolve({ data: [] }),
    crm.from('bed_status_log').select('id, to_status, note, changed_at').eq('bed_id', b.id).order('changed_at', { ascending: false }).limit(10),
    b.admission_id ? crm.rpc('log_read', { p_table: 'admission', p_row_id: b.admission_id, p_person_id: null, p_centre_id: b.centre_id }) : Promise.resolve(null),
  ]);
  const stay = stayRow.data as { person_id: string; admission_case_id: string | null; admitted_at: string | null } | null;
  const patients = ((cases.data ?? []) as { id: string; full_name: string; planned_admission_on: string; room_type: string | null }[]).map((c) => ({ value: c.id, label: `${c.full_name}, ${dayMonth(c.planned_admission_on)}${c.room_type ? `, ${c.room_type}` : ''}` }));
  const beds = ((free.data ?? []) as { id: string; code: string; ward_name: string }[]).map((x) => ({ id: x.id, code: x.code, ward: x.ward_name }));
  const history = (log.data ?? []) as { id: string; to_status: string; note: string | null; changed_at: string }[];
  const late = b.status === 'cleaning' && (b.cleaning_seconds ?? 0) > 1800;

  return (
    <div className="max-w-3xl">
      <Back href="/beds">Beds</Back>
      <header className="slip">
        <Stub ticket={b.code} icon="beds" tone={late ? 'late' : b.status === 'cleaning' ? 'soon' : undefined} />
        <div className="min-w-0 flex-1 p-3 sm:px-5">
          <h1 className="page-title"><span>Bed</span> <span data-keep-words>{b.code}</span></h1>
          <p className="text-lg font-semibold">{STATE[b.status] ?? b.status}{b.status === 'cleaning' ? <span className={late ? 'text-red-700' : ''}>, {span((b.cleaning_seconds ?? 0) * 1000)}</span> : null}</p>
          <p className="text-base text-slate-600"><span data-keep-words>{b.ward_name}, {b.room_type}</span>, <span>since</span> {dayWord(b.status_since)}, {clock(b.status_since)}</p>
          {b.status_note && b.status !== 'occupied' ? <p className="text-base" data-keep-words>{b.status_note}</p> : null}
        </div>
      </header>

      {b.status === 'occupied' && b.admission_id ? (
        <section className="mt-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-300 bg-white p-4">
            <div className="min-w-0"><Who id={stay?.person_id ?? null} name={b.full_name} h1={b.health1_id} /><p className="text-base text-slate-600"><span data-keep-words>{b.consultant_name}</span>{b.payer_type ? <>, <span>{PAYER_LABEL[b.payer_type] ?? b.payer_type}</span></> : null}, <span>day</span> {b.day_of_stay ?? 1}</p></div>
            {!b.ward_accepted_at && permissions.has('admission.manage') ? <OneTap action={wardAccept} fields={{ admission_id: b.admission_id }}>Received in the ward</OneTap> : <Go href={`/inpatients/${b.admission_id}`}>Open the stay</Go>}
          </div>
          {canManage ? <details className={fold}><summary className="min-h-8 cursor-pointer text-lg font-semibold">Move to another bed</summary><div className="mt-4"><MoveBed admission={b.admission_id} beds={beds} /></div></details> : null}
        </section>
      ) : null}
      {b.status === 'reserved' ? (
        <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-300 bg-white p-4">
          <p className="text-lg font-semibold">{b.reserved_case_id ? <Link href={`/cases/${b.reserved_case_id}`} className="underline-offset-4 hover:underline" data-keep-words>{b.reserved_for_name}</Link> : null}{b.reserved_for_date ? <span className="block text-base font-normal text-slate-600"><span>Coming</span> {dayWord(b.reserved_for_date)}</span> : null}</p>
          {canManage ? <OneTap action={setBedStatus} fields={{ bed_id: b.id, status: 'ready' }} kind="plain">Make it free again</OneTap> : null}
        </section>
      ) : null}
      {canManage && b.status === 'cleaning' ? <div className="mt-6"><OneTap action={setBedStatus} fields={{ bed_id: b.id, status: 'ready' }} wide>Clean and ready</OneTap></div> : null}
      {canManage && (b.status === 'blocked' || b.status === 'maintenance') ? <div className="mt-6"><OneTap action={setBedStatus} fields={{ bed_id: b.id, status: 'ready' }} wide>Use this bed again</OneTap></div> : null}
      {canManage && b.status === 'ready' ? (
        <section className="mt-6 space-y-5">
          <div className={fold}><h2 className="mb-3 text-lg font-semibold">Keep it for a patient who is coming</h2>{patients.length === 0 ? <p className="text-base text-slate-600">No patient has an admission date right now.</p> : <HoldBed bed={b.id} patients={patients} />}</div>
          <details className={fold}><summary className="min-h-8 cursor-pointer text-lg font-semibold">Take it out of use</summary><div className="mt-4"><OutOfUse bed={b.id} /></div></details>
        </section>
      ) : null}
      {history.length > 0 ? (
        <details className="mt-6 text-base"><summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-teal-800">What happened with this bed</summary>
          <ol className="divide-y divide-slate-200 border-y border-slate-200">{history.map((h) => <li key={h.id} className="flex flex-wrap justify-between gap-x-6 py-2.5"><span><span className="font-medium">{STATE[h.to_status] ?? h.to_status}</span>{h.note ? <span data-keep-words>, {h.note}</span> : null}</span><span className="text-slate-600" data-keep-words>{dayWord(h.changed_at)}, {clock(h.changed_at)}</span></li>)}</ol></details>
      ) : null}
      {stay?.admission_case_id && (permissions.has('checklist.work') || permissions.has('case.view')) ? <Quiet><Link href={`/cases/${stay.admission_case_id}/checklist`} className={quietLink}>Papers for the admission</Link></Quiet> : null}
    </div>
  );
}
