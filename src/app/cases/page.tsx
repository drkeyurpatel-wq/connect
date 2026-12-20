import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST, formatRupees, formatRupeesShort } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Row = {
  id: string; full_name: string; health1_id: string; consultant_name: string; procedure_name: string | null; counsellor_name: string | null;
  urgency: string; stage_code: string; stage_name: string; days_open: number; estimate_amount_paise: number | null; planned_admission_on: string | null;
  colour: 'green' | 'amber' | 'red' | 'none'; next_task: string | null; discount_waiting: boolean; is_training: boolean; lost_reason_name: string | null; lost_to: string | null;
};
const STAGES = [['ADVISED', 'Advised'], ['ESTIMATE_SHARED', 'Estimate shared'], ['DECIDING', 'Deciding'], ['DATE_BOOKED', 'Date booked']] as const;
const VIEWS = [{ key: 'open', label: 'All open' }, { key: 'mine', label: 'Mine' }, { key: 'lost', label: 'Lost' }] as const;
const urgent: Record<string, string> = { emergency: 'bg-red-600 text-white', urgent: 'bg-amber-100 text-amber-900', planned: 'bg-slate-100 text-slate-700' };
const URGENCY: Record<string, string> = { emergency: 'Emergency', urgent: 'Urgent', planned: 'Planned' };

/** Advised admissions as a pipeline: one group per stage, with how many and how much. */
export default async function CasesPage({ searchParams }: { searchParams: { view?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('case.view');
  const view = VIEWS.find((v) => v.key === searchParams.view)?.key ?? 'open';
  const filters = getFilters();
  let rows: Row[] = [];
  let failed = false;
  if (canView) {
    const crm = createClient().schema('crm');
    let query = crm.from('admission_case_live')
      .select('id, full_name, health1_id, consultant_name, procedure_name, counsellor_name, urgency, stage_code, stage_name, days_open, estimate_amount_paise, planned_admission_on, colour, next_task, discount_waiting, is_training, lost_reason_name, lost_to')
      .order('advised_at', { ascending: false }).limit(500);
    query = view === 'lost' ? query.not('lost_reason_name', 'is', null) : query.is('closed_at', null);
    if (view === 'mine') query = query.eq('counsellor_staff_id', profile.staff_id);
    if (filters.centre) query = query.eq('centre_id', filters.centre);
    if (filters.speciality) query = query.eq('speciality_id', filters.speciality);
    if (filters.consultant) query = query.eq('consultant_id', filters.consultant);
    const { data, error } = await query;
    failed = Boolean(error);
    rows = (data ?? []) as Row[];
    if (rows.length > 0) await crm.rpc('log_read', { p_table: 'admission_case', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  const ready = new Map<string, { readiness_percent: number; items_late: number; items_blocked: number; admit_on: string }>();
  if (rows.length > 0 && view !== 'lost') {
    const { data: sums } = await createClient().schema('crm').from('checklist_summary')
      .select('admission_case_id, readiness_percent, items_late, items_blocked, admit_on').in('admission_case_id', rows.map((r) => r.id));
    for (const x of (sums ?? []) as { admission_case_id: string; readiness_percent: number; items_late: number; items_blocked: number; admit_on: string }[]) ready.set(x.admission_case_id, x);
  }
  const soon = new Date(Date.now() + 5.5 * 3600_000 + 2 * 86400_000).toISOString().slice(0, 10);
  const notReady = rows.filter((r) => { const x = ready.get(r.id); return x && x.admit_on <= soon && (x.items_late > 0 || x.items_blocked > 0); });
  const card = (r: Row) => (
    <li key={r.id}>
      <Link href={`/cases/${r.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-brand">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="break-words text-base font-medium">{r.full_name}</span>
          <span className="text-sm text-slate-600">{r.health1_id}</span>
          <span className={`rounded px-2 py-0.5 text-xs font-semibold ${urgent[r.urgency]}`}>{URGENCY[r.urgency]}</span>
          {r.is_training ? <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}
          <span className="ml-auto text-base font-semibold">{r.estimate_amount_paise !== null ? formatRupees(r.estimate_amount_paise) : 'No estimate yet'}</span>
        </div>
        <div className="mt-0.5 text-sm text-slate-700">{r.procedure_name ?? 'Advice details not filled in'} · {r.consultant_name}</div>
        <div className="mt-0.5 text-xs text-slate-500">
          {view === 'lost' ? `${r.lost_reason_name ?? 'Closed'}${r.lost_to ? `: ${r.lost_to}` : ''}` : (
            <>
              {r.days_open === 0 ? 'Advised today' : `${r.days_open} ${r.days_open === 1 ? 'day' : 'days'} since advice`} · {r.counsellor_name ?? 'No counsellor yet'}
              {r.planned_admission_on ? ` · admission on ${formatDateIST(`${r.planned_admission_on}T12:00:00+05:30`)}` : ''}
              {r.discount_waiting ? ' · discount waiting for the unit head' : ''}
            </>
          )}
        </div>
        {ready.has(r.id) ? (
          <div className={`mt-1 text-sm ${ready.get(r.id)!.items_late + ready.get(r.id)!.items_blocked > 0 ? 'font-semibold text-red-800' : 'text-slate-700'}`}>
            Ready for admission: {ready.get(r.id)!.readiness_percent}%
            {ready.get(r.id)!.items_late > 0 ? ` · ${ready.get(r.id)!.items_late} late` : ''}{ready.get(r.id)!.items_blocked > 0 ? ` · ${ready.get(r.id)!.items_blocked} stuck` : ''}
          </div>
        ) : null}
        {view !== 'lost' && r.next_task ? (
          <div className={`mt-1 text-sm ${r.colour === 'red' ? 'font-semibold text-red-800' : r.colour === 'amber' ? 'font-semibold text-amber-800' : 'text-slate-700'}`}>
            {r.colour === 'red' ? 'Late: ' : ''}{r.next_task}
          </div>
        ) : null}
      </Link>
    </li>
  );

  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="text-xl font-semibold">Advised admissions</h1>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include admission cases.</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            {VIEWS.map((v) => (
              <Link key={v.key} href={`/cases?view=${v.key}`} className={`flex h-11 items-center rounded-lg px-4 text-sm font-medium ${v.key === view ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white'}`}>{v.label}</Link>
            ))}
          </div>
          <div className="mt-3"><FilterBar fields={['centre', 'speciality', 'consultant']} path="/cases" /></div>
          {failed ? <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">The list could not be loaded. Try again.</p> : null}
          {rows.length === 0 && !failed ? (
            <p className="mt-4 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
              {view === 'lost' ? 'No case has been closed as lost.' : 'No open cases. A case opens by itself when an OPD visit ends with "Admission advised" or "Procedure or surgery advised".'}
            </p>
          ) : view === 'lost' ? <ul className="mt-4 space-y-2">{rows.map(card)}</ul> : (<>
            {notReady.length > 0 ? (
              <section className="mt-5 rounded-xl border border-red-300 bg-red-50 p-3">
                <h2 className="text-base font-semibold text-red-900">Admission in the next 2 days and not ready · {notReady.length}</h2>
                <ul className="mt-2 space-y-2">{notReady.map(card)}</ul>
              </section>
            ) : null}
            {
            STAGES.map(([code, name]) => {
              const group = rows.filter((r) => r.stage_code === code);
              const value = group.reduce((sum, r) => sum + (r.estimate_amount_paise ?? 0), 0);
              return (
                <section key={code} className="mt-5">
                  <h2 className="text-base font-semibold">{name} <span className="font-normal text-slate-600">· {group.length}{value > 0 ? ` · ${formatRupeesShort(value)}` : ''}</span></h2>
                  {group.length === 0 ? <p className="mt-2 text-sm text-slate-500">None.</p> : <ul className="mt-2 space-y-2">{group.map(card)}</ul>}
                </section>
              );
            })}
          </>)}
        </>
      )}
    </StaffShell>
  );
}
