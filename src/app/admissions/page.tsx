import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST, formatDuration, formatTimeIST } from '@/lib/format';
import { addDays, todayIST } from '@/lib/appointments';
import { ADMISSION_TYPE } from '@/lib/beds';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { ArrivedButton, PickBedForm, WardAcceptButton } from '../beds/BedForms';

type Stay = {
  id: string; centre_id: string; full_name: string; health1_id: string; admission_case_id: string | null; consultant_name: string; admission_type: string;
  status: string; arrived_at: string; admitted_at: string | null; ward_accepted_at: string | null; current_bed_id: string | null; bed_code: string | null;
  ward_name: string | null; arrival_to_bed_seconds: number; is_training: boolean;
};
type Expected = { id: string; centre_id: string; full_name: string; health1_id: string; consultant_name: string; procedure_name: string | null; planned_admission_on: string; room_type: string | null; is_training: boolean };
type Summary = { admission_case_id: string; items_total: number; items_ok: number; items_blocked: number; items_late: number; readiness_percent: number };
type ReadyBed = { id: string; centre_id: string; code: string; ward_name: string; room_type: string; status: string; reserved_case_id: string | null };

function Practice() {
  return <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span>;
}

/** The admission desk's day: who is expected, who has arrived and needs a bed, and who the ward still has to receive. */
export default async function AdmissionsPage() {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('bed.view');
  const canAdmit = permissions.has('admission.manage');
  const filters = getFilters();
  const today = todayIST();
  const tomorrow = addDays(today, 1);
  let stays: Stay[] = []; let expected: Expected[] = []; let summaries: Summary[] = []; let beds: ReadyBed[] = [];
  if (canView) {
    const crm = createClient().schema('crm');
    let sq = crm.from('admission_live')
      .select('id, centre_id, full_name, health1_id, admission_case_id, consultant_name, admission_type, status, arrived_at, admitted_at, ward_accepted_at, current_bed_id, bed_code, ward_name, arrival_to_bed_seconds, is_training')
      .in('status', ['arrived', 'admitted']).order('arrived_at').limit(500);
    let eq = crm.from('admission_case_live').select('id, centre_id, full_name, health1_id, consultant_name, procedure_name, planned_admission_on, room_type, is_training')
      .is('closed_at', null).not('planned_admission_on', 'is', null).lte('planned_admission_on', tomorrow).order('planned_admission_on').limit(500);
    let bq = crm.from('bed_live').select('id, centre_id, code, ward_name, room_type, status, reserved_case_id').in('status', ['ready', 'reserved']).order('ward_order').order('code').limit(1000);
    if (filters.centre) { sq = sq.eq('centre_id', filters.centre); eq = eq.eq('centre_id', filters.centre); bq = bq.eq('centre_id', filters.centre); }
    const [s, e, b] = await Promise.all([sq, eq, bq]);
    stays = ((s.data ?? []) as Stay[]).filter((x) => x.status === 'arrived' || !x.ward_accepted_at || (x.admitted_at ?? '') >= `${today}T00:00:00+05:30`);
    const arrivedCases = new Set(((s.data ?? []) as Stay[]).map((x) => x.admission_case_id));
    expected = ((e.data ?? []) as Expected[]).filter((x) => !arrivedCases.has(x.id));
    beds = (b.data ?? []) as ReadyBed[];
    if (expected.length > 0) {
      const { data } = await crm.from('checklist_summary').select('admission_case_id, items_total, items_ok, items_blocked, items_late, readiness_percent').in('admission_case_id', expected.map((x) => x.id));
      summaries = (data ?? []) as Summary[];
    }
    if (stays.length + expected.length > 0) {
      await crm.rpc('log_read', { p_table: 'admission', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
    }
  }
  const waiting = stays.filter((x) => x.status === 'arrived');
  const toReceive = stays.filter((x) => x.status === 'admitted' && !x.ward_accepted_at);
  const doneToday = stays.filter((x) => x.status === 'admitted' && x.ward_accepted_at);
  const bedsFor = (centreId: string, caseId: string | null) => beds
    .filter((b) => b.centre_id === centreId && (b.status === 'ready' || (caseId !== null && b.reserved_case_id === caseId)))
    .map((b) => ({ value: b.id, label: `${b.code} · ${b.ward_name} · ${b.room_type}${b.status === 'reserved' ? ' · held for this patient' : ''}` }));

  return (
    <StaffShell profile={profile} activeRole={role}>
      <AutoRefresh seconds={10} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Arrivals</h1>
        {canView ? <Link href="/beds" className="ml-auto flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Beds</Link> : null}
        {canAdmit ? <Link href="/admissions/direct" className="flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Emergency or direct</Link> : null}
      </div>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include admissions.</p>
      ) : (
        <>
          <div className="mt-3"><FilterBar fields={['centre']} path="/admissions" /></div>

          <h2 className="mt-5 text-base font-semibold">Arrived, waiting for a bed ({waiting.length})</h2>
          {waiting.length === 0 ? <p className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Nobody is waiting for a bed.</p> : (
            <ul className="mt-2 space-y-2">
              {waiting.map((x) => {
                const options = bedsFor(x.centre_id, x.admission_case_id);
                const held = beds.find((b) => x.admission_case_id !== null && b.reserved_case_id === x.admission_case_id)?.id;
                const late = x.arrival_to_bed_seconds > 1800;
                return (
                  <li key={x.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="break-words text-base font-medium">{x.full_name}{x.is_training ? <Practice /> : null}</p>
                    <p className="text-sm text-slate-700">{x.consultant_name} · {ADMISSION_TYPE[x.admission_type] ?? x.admission_type}</p>
                    <p className={`text-sm ${late ? 'font-semibold text-red-800' : 'text-slate-700'}`}>Arrived {formatTimeIST(x.arrived_at)} · waiting {formatDuration(x.arrival_to_bed_seconds)}{late ? ' · late' : ''}</p>
                    {canAdmit ? (
                      <div className="mt-3">
                        {options.length === 0 ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">No bed is ready. Ask the room coordinator.</p>
                          : <PickBedForm admissionId={x.id} beds={options} heldBed={held} />}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          <h2 className="mt-6 text-base font-semibold">In bed, ward to receive ({toReceive.length})</h2>
          {toReceive.length === 0 ? <p className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">The ward has received every patient.</p> : (
            <ul className="mt-2 space-y-2">
              {toReceive.map((x) => (
                <li key={x.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
                  <Link href={x.current_bed_id ? `/beds/${x.current_bed_id}` : '/beds'} className="min-w-0 flex-1">
                    <span className="block break-words text-base font-medium">{x.full_name}{x.is_training ? <Practice /> : null}</span>
                    <span className="block text-sm text-slate-700">Bed {x.bed_code} · {x.ward_name} · {x.consultant_name}</span>
                    <span className="block text-sm text-slate-700">Arrival to bed: {formatDuration(x.arrival_to_bed_seconds)}</span>
                  </Link>
                  {canAdmit ? <WardAcceptButton admissionId={x.id} /> : null}
                </li>
              ))}
            </ul>
          )}

          <h2 className="mt-6 text-base font-semibold">Expected today and tomorrow ({expected.length})</h2>
          {expected.length === 0 ? <p className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No planned admission is expected.</p> : (
            <ul className="mt-2 space-y-2">
              {expected.map((x) => {
                const sm = summaries.find((y) => y.admission_case_id === x.id);
                const held = beds.find((b) => b.reserved_case_id === x.id);
                const overdue = x.planned_admission_on < today;
                const red = sm ? sm.items_blocked + sm.items_late > 0 : false;
                return (
                  <li key={x.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
                    <Link href={`/cases/${x.id}`} className="min-w-0 flex-1">
                      <span className="block break-words text-base font-medium">{x.full_name}{x.is_training ? <Practice /> : null}</span>
                      <span className="block text-sm text-slate-700">{x.consultant_name}{x.procedure_name ? ` · ${x.procedure_name}` : ''}</span>
                      <span className={`block text-sm ${overdue ? 'font-semibold text-red-800' : 'text-slate-700'}`}>
                        {x.planned_admission_on === today ? 'Today' : x.planned_admission_on === tomorrow ? 'Tomorrow' : `Was due ${formatDateIST(x.planned_admission_on)}`}
                        {held ? ` · bed ${held.code} held` : ' · no bed held yet'}
                      </span>
                      {sm ? <span className={`block text-sm ${red ? 'font-semibold text-red-800' : 'text-slate-700'}`}>{sm.items_ok} of {sm.items_total} ready ({sm.readiness_percent}%){sm.items_blocked ? ` · ${sm.items_blocked} stuck` : ''}{sm.items_late ? ` · ${sm.items_late} late` : ''}</span> : null}
                    </Link>
                    {canAdmit && x.planned_admission_on <= today ? <ArrivedButton caseId={x.id} /> : null}
                  </li>
                );
              })}
            </ul>
          )}

          {doneToday.length > 0 ? (
            <>
              <h2 className="mt-6 text-base font-semibold">Admitted today ({doneToday.length})</h2>
              <ul className="mt-2 space-y-2">
                {doneToday.map((x) => (
                  <li key={x.id}>
                    <Link href={x.current_bed_id ? `/beds/${x.current_bed_id}` : '/beds'} className="block rounded-xl border border-slate-200 bg-white p-4">
                      <span className="block break-words text-base font-medium">{x.full_name}{x.is_training ? <Practice /> : null}</span>
                      <span className="block text-sm text-slate-700">Bed {x.bed_code} · {x.ward_name} · arrival to bed {formatDuration(x.arrival_to_bed_seconds)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      )}
    </StaffShell>
  );
}
