import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { PAYER_LABEL } from '@/lib/beds';
import { ageFrom, dayLine, flagNames, type StayRow } from '@/lib/stay';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { AutoRefresh } from '@/components/shared/AutoRefresh';

type Row = StayRow & {
  id: string; centre_id: string; full_name: string; health1_id: string; date_of_birth: string | null; consultant_name: string; speciality_name: string | null;
  payer_type: string | null; bed_code: string | null; ward_id: string | null; ward_name: string | null; plan_text: string | null; plan_is_today: boolean | null;
  pending_tasks: number; late_tasks: number; is_training: boolean;
};

type Experience = { admission_id: string; open_requests: number; last_round_score: number | null; round_done_today: boolean };

/** The live patient board: every admitted patient, today's plan, what is pending and any flags. */
export default async function InpatientsPage({ searchParams }: { searchParams: { show?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('bed.view');
  const filters = getFilters();
  const centre = filters.centre ?? role?.centre_id ?? profile.home_centre_id ?? null;
  const flaggedOnly = searchParams.show === 'flagged';
  let rows: Row[] = [];
  const experience = new Map<string, Experience>();
  if (canView) {
    const crm = createClient().schema('crm');
    let q = crm.from('inpatient_live')
      .select('id, centre_id, full_name, health1_id, date_of_birth, consultant_name, speciality_name, payer_type, bed_code, ward_id, ward_name, plan_text, plan_is_today, pending_tasks, late_tasks, is_training, day_of_stay, expected_stay_days, expected_discharge_on, long_stay, no_discharge_date, no_plan_today, manual_flags')
      .order('ward_order').order('ward_name').order('bed_code').limit(2000);
    if (filters.centre) q = q.eq('centre_id', filters.centre);
    if (filters.speciality) q = q.eq('speciality_id', filters.speciality);
    if (filters.consultant) q = q.eq('consultant_id', filters.consultant);
    const { data } = await q;
    rows = (data ?? []) as Row[];
    if (rows.length > 0) {
      const { data: ex } = await crm.from('stay_experience_live').select('admission_id, open_requests, last_round_score, round_done_today').in('admission_id', rows.map((r) => r.id));
      for (const e of (ex ?? []) as Experience[]) experience.set(e.admission_id, e);
    }
    if (rows.length > 0) await crm.rpc('log_read', { p_table: 'admission', p_row_id: null, p_person_id: null, p_centre_id: centre });
  }
  const flagged = rows.filter((r) => flagNames(r).length > 0);
  const shown = flaggedOnly ? flagged : rows;
  const wards = Array.from(new Map(shown.map((r) => [r.ward_id ?? '', r.ward_name ?? 'No ward'])).entries());

  return (
    <StaffShell profile={profile} activeRole={role}>
      <AutoRefresh seconds={10} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">In-patients</h1>
        {canView ? <Link href="/inpatients/handover" className="ml-auto flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Shift handover</Link> : null}
        {canView && centre ? <Link href={`/inpatients/wall?centre=${centre}`} className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Wall screen</Link> : null}
      </div>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include in-patients.</p>
      ) : (
        <>
          <div className="mt-3"><FilterBar fields={['centre', 'speciality', 'consultant']} path="/inpatients" /></div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Link href="/inpatients" className={`rounded-xl border border-slate-200 bg-white p-3 ${flaggedOnly ? '' : 'ring-2 ring-brand'}`}>
              <span className="block text-2xl font-semibold">{rows.length}</span><span className="block text-sm">Patients admitted</span>
            </Link>
            <Link href="/inpatients?show=flagged" className={`rounded-xl border border-red-200 bg-red-50 p-3 ${flaggedOnly ? 'ring-2 ring-brand' : ''}`}>
              <span className="block text-2xl font-semibold">{flagged.length}</span><span className="block text-sm">With a flag</span>
            </Link>
          </div>
          {shown.length === 0 ? (
            <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{flaggedOnly ? 'No patient has a flag right now.' : 'No patient is admitted right now.'}</p>
          ) : wards.map(([wardId, wardName]) => (
            <section key={wardId} className="mt-5">
              <h2 className="text-base font-semibold">{wardName}</h2>
              <ul className="mt-2 space-y-2">
                {shown.filter((r) => (r.ward_id ?? '') === wardId).map((r) => {
                  const flags = flagNames(r);
                  const age = ageFrom(r.date_of_birth);
                  const ex = experience.get(r.id);
                  return (
                    <li key={r.id}>
                      <Link href={`/inpatients/${r.id}`} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4">
                        <span className="flex h-12 min-w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 px-2 text-base font-semibold">{r.bed_code ?? '—'}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-base font-medium">{r.full_name}{age ? <span className="font-normal text-slate-600"> · {age}</span> : null}{r.is_training ? <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}</span>
                          <span className="block text-sm text-slate-700">{r.consultant_name}{r.speciality_name ? ` · ${r.speciality_name}` : ''}{r.payer_type ? ` · ${PAYER_LABEL[r.payer_type] ?? r.payer_type}` : ''}</span>
                          <span className={`block text-sm ${r.long_stay ? 'font-semibold text-red-800' : 'text-slate-700'}`}>{dayLine(r)}</span>
                          <span className="mt-1 block break-words text-sm text-slate-800">{r.plan_is_today && r.plan_text ? r.plan_text : <span className="text-slate-500">No plan entered today</span>}</span>
                          <span className="mt-2 flex flex-wrap gap-1">
                            {r.pending_tasks > 0 ? <span className={`rounded px-2 py-1 text-xs font-medium ${r.late_tasks > 0 ? 'bg-red-100 text-red-900' : 'bg-amber-100 text-amber-900'}`}>{r.pending_tasks} pending{r.late_tasks > 0 ? ` · ${r.late_tasks} late` : ''}</span> : null}
                            {ex && ex.open_requests > 0 ? <span className="rounded bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900">{ex.open_requests} {ex.open_requests === 1 ? 'request' : 'requests'}</span> : null}
                            {ex && ex.last_round_score !== null ? <span className={`rounded px-2 py-1 text-xs font-medium ${ex.last_round_score <= 3 ? 'bg-red-100 text-red-900' : 'bg-emerald-100 text-emerald-900'}`}>Round {ex.last_round_score} of 5</span> : null}
                            {ex && !ex.round_done_today ? <span className="rounded bg-slate-200 px-2 py-1 text-xs font-medium">No round today</span> : null}
                            {flags.map((f) => <span key={f} className="rounded bg-red-100 px-2 py-1 text-xs font-medium text-red-900">{f}</span>)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </StaffShell>
  );
}
