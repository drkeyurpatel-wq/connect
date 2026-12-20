import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST, formatDuration } from '@/lib/format';
import { BED_STATUS, PAYER_LABEL } from '@/lib/beds';
import { StaffShell } from '@/components/staff/StaffShell';
import { BedOutOfUseForm, BedReadyButton, PickBedForm, ReserveForm, WardAcceptButton } from '../BedForms';

type Bed = {
  id: string; centre_id: string; ward_name: string; code: string; room_type: string; status: string; status_since: string; status_note: string | null;
  admission_id: string | null; full_name: string | null; health1_id: string | null; consultant_name: string | null; payer_type: string | null;
  day_of_stay: number | null; ward_accepted_at: string | null; reserved_case_id: string | null; reserved_for_name: string | null;
  reserved_for_date: string | null; cleaning_seconds: number | null;
};

/** One bed: who is in it and the one thing to do next. */
export default async function BedPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('bed.view')) notFound();
  const canManage = permissions.has('bed.manage');
  const canAdmit = permissions.has('admission.manage');
  const crm = createClient().schema('crm');
  const { data } = await crm.from('bed_live')
    .select('id, centre_id, ward_name, code, room_type, status, status_since, status_note, admission_id, full_name, health1_id, consultant_name, payer_type, day_of_stay, ward_accepted_at, reserved_case_id, reserved_for_name, reserved_for_date, cleaning_seconds')
    .eq('id', params.id).maybeSingle();
  const bed = data as Bed | null;
  if (!bed) notFound();
  const st = BED_STATUS[bed.status];

  const [admission, cases, ready, log] = await Promise.all([
    bed.admission_id ? crm.from('admission_live').select('person_id, admission_case_id, arrived_at, admitted_at').eq('id', bed.admission_id).maybeSingle() : Promise.resolve({ data: null }),
    canManage && bed.status === 'ready'
      ? crm.from('admission_case_live').select('id, full_name, health1_id, planned_admission_on, room_type').eq('centre_id', bed.centre_id).is('closed_at', null)
          .not('planned_admission_on', 'is', null).order('planned_admission_on').limit(200)
      : Promise.resolve({ data: [] }),
    canManage && bed.status === 'occupied'
      ? crm.from('bed_live').select('id, code, ward_name, room_type').eq('centre_id', bed.centre_id).eq('status', 'ready').order('ward_order').order('code').limit(500)
      : Promise.resolve({ data: [] }),
    crm.from('bed_status_log').select('id, from_status, to_status, note, changed_at').eq('bed_id', bed.id).order('changed_at', { ascending: false }).limit(10),
  ]);
  const stay = admission.data as { person_id: string; admission_case_id: string | null; arrived_at: string; admitted_at: string | null } | null;
  if (stay) await crm.rpc('log_read', { p_table: 'admission', p_row_id: bed.admission_id, p_person_id: stay.person_id, p_centre_id: bed.centre_id });
  const caseOptions = ((cases.data ?? []) as { id: string; full_name: string; health1_id: string; planned_admission_on: string; room_type: string | null }[])
    .map((c) => ({ value: c.id, label: `${c.full_name} · coming ${formatDateIST(c.planned_admission_on)}${c.room_type ? ` · ${c.room_type}` : ''}` }));
  const readyOptions = ((ready.data ?? []) as { id: string; code: string; ward_name: string; room_type: string }[])
    .map((b) => ({ value: b.id, label: `${b.code} · ${b.ward_name} · ${b.room_type}` }));
  const history = (log.data ?? []) as { id: string; from_status: string; to_status: string; note: string | null; changed_at: string }[];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/beds" className="text-sm font-medium text-brand">‹ Beds</Link>
      <div className={`mt-2 rounded-xl border p-4 ${st.box}`}>
        <h1 className="text-xl font-semibold">Bed {bed.code}</h1>
        <p className="text-sm text-slate-700">{bed.ward_name} · {bed.room_type}</p>
        <p className="mt-2 text-base font-semibold">{st.label}{bed.status === 'cleaning' ? ` · ${formatDuration(bed.cleaning_seconds ?? 0)}` : ''}</p>
        {bed.status_note && bed.status !== 'occupied' ? <p className="break-words text-sm text-slate-700">{bed.status_note}</p> : null}
        <p className="text-sm text-slate-600">Since {formatDateTimeIST(bed.status_since)}</p>
      </div>

      {bed.status === 'occupied' && stay ? (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold">Patient</h2>
          <Link href={`/people/${stay.person_id}`} className="mt-1 block break-words text-lg font-medium text-brand">{bed.full_name}</Link>
          <p className="text-sm text-slate-700">{bed.health1_id} · {bed.consultant_name}{bed.payer_type ? ` · ${PAYER_LABEL[bed.payer_type] ?? bed.payer_type}` : ''}</p>
          <p className="text-sm text-slate-700">Day {bed.day_of_stay ?? 1} · in bed since {formatDateTimeIST(stay.admitted_at)}</p>
          {stay.admission_case_id ? <Link href={`/cases/${stay.admission_case_id}/checklist`} className="mt-2 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Paperwork list</Link> : null}
          {!bed.ward_accepted_at && canAdmit && bed.admission_id ? <div className="mt-3"><WardAcceptButton admissionId={bed.admission_id} /></div> : null}
          {bed.ward_accepted_at ? <p className="mt-2 text-sm text-slate-600">Received in ward {formatDateTimeIST(bed.ward_accepted_at)}</p> : null}
          {canManage && bed.admission_id ? (
            <div className="mt-4 border-t border-slate-200 pt-4">
              {readyOptions.length === 0 ? <p className="text-sm text-slate-600">No other bed is ready, so the patient cannot be moved right now.</p>
                : <PickBedForm admissionId={bed.admission_id} beds={readyOptions} move />}
            </div>
          ) : null}
        </section>
      ) : null}

      {bed.status === 'reserved' ? (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold">Held for</h2>
          {bed.reserved_case_id ? <Link href={`/cases/${bed.reserved_case_id}`} className="mt-1 block break-words text-lg font-medium text-brand">{bed.reserved_for_name}</Link> : null}
          {bed.reserved_for_date ? <p className="text-sm text-slate-700">Coming {formatDateIST(bed.reserved_for_date)}</p> : null}
          {canManage ? <div className="mt-3"><BedReadyButton bedId={bed.id} label="Release the hold" tone="quiet" /></div> : null}
        </section>
      ) : null}

      {canManage && bed.status === 'cleaning' ? <div className="mt-4"><BedReadyButton bedId={bed.id} label="Bed is clean and ready" /></div> : null}
      {canManage && (bed.status === 'blocked' || bed.status === 'maintenance') ? <div className="mt-4"><BedReadyButton bedId={bed.id} label="Put bed back in use" /></div> : null}

      {canManage && bed.status === 'ready' ? (
        <>
          <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-base font-semibold">Hold for a planned admission</h2>
            {caseOptions.length === 0 ? <p className="text-sm text-slate-600">No patient has an admission date booked right now.</p> : <ReserveForm bedId={bed.id} cases={caseOptions} />}
          </section>
          <details className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
            <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold">Take this bed out of use</summary>
            <div className="mt-3"><BedOutOfUseForm bedId={bed.id} /></div>
          </details>
        </>
      ) : null}

      {history.length > 0 ? (
        <section className="mt-5">
          <h2 className="text-base font-semibold">Recent changes</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {history.map((h) => (
              <li key={h.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                <span className="font-medium">{BED_STATUS[h.to_status]?.label ?? h.to_status}</span>
                <span className="text-slate-600"> · {formatDateTimeIST(h.changed_at)}{h.note ? ` · ${h.note}` : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </StaffShell>
  );
}
