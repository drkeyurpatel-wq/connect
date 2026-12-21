import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Row = { id: string; person_id: string; full_name: string; health1_id: string; consultant_name: string | null; bed_code: string | null; ward_id: string | null; ward_name: string | null; ward_order: number | null; day_of_stay: number; plan_text: string | null; plan_is_today: boolean; expected_discharge_on: string | null; long_stay: boolean; no_discharge_date: boolean; no_plan_today: boolean; manual_flags: string[] | null };
type Task = { person_id: string; title: string; colour: string };

/** Shift handover: every in-patient of a ward with today's plan and what is still pending, to read out or print at the change of shift. */
export default async function HandoverPage({ searchParams }: { searchParams: { ward?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('bed.view');
  const filters = getFilters();
  const crm = createClient().schema('crm');
  let rows: Row[] = []; const pending = new Map<string, Task[]>(); const waiting = new Map<string, string[]>();
  if (can) {
    let q = crm.from('inpatient_live').select('id, person_id, full_name, health1_id, consultant_name, bed_code, ward_id, ward_name, ward_order, day_of_stay, plan_text, plan_is_today, expected_discharge_on, long_stay, no_discharge_date, no_plan_today, manual_flags').order('ward_order').order('bed_code').limit(500);
    if (filters.centre) q = q.eq('centre_id', filters.centre);
    if (searchParams.ward && /^[0-9a-f-]{36}$/i.test(searchParams.ward)) q = q.eq('ward_id', searchParams.ward);
    rows = ((await q).data ?? []) as Row[];
    if (rows.length > 0) {
      const [t, o] = await Promise.all([
        crm.from('task_live').select('person_id, title, colour').in('person_id', rows.map((r) => r.person_id)).eq('status', 'open').order('due_at', { nullsFirst: false }).limit(1000),
        crm.from('cross_consult').select('admission_id, speciality:to_speciality_id(name)').in('admission_id', rows.map((r) => r.id)).eq('status', 'open').is('deleted_at', null),
      ]);
      for (const x of (t.data ?? []) as Task[]) pending.set(x.person_id, [...(pending.get(x.person_id) ?? []), x]);
      for (const x of (o.data ?? []) as unknown as { admission_id: string; speciality: { name: string } | null }[]) waiting.set(x.admission_id, [...(waiting.get(x.admission_id) ?? []), x.speciality?.name ?? 'opinion']);
    }
  }
  const wards = Array.from(new Map(rows.filter((r) => r.ward_id).map((r) => [r.ward_id as string, r.ward_name ?? 'Ward'])).entries());
  const day = (d: string | null) => (d ? formatDateIST(`${d}T12:00:00+05:30`) : null);
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/inpatients" className="text-sm font-medium text-brand print:hidden">‹ In-patients</Link>
      <h1 className="mt-2 text-xl font-semibold">Shift handover</h1>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include in-patients.</p> : (
        <>
          <div className="mt-3 print:hidden"><FilterBar fields={['centre']} path="/inpatients/handover" /></div>
          {wards.length > 1 || searchParams.ward ? (
            <nav className="mt-3 flex flex-wrap gap-2 print:hidden" aria-label="Ward">
              <Link href="/inpatients/handover" className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${!searchParams.ward ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>All wards</Link>
              {wards.map(([id, name]) => <Link key={id} href={`/inpatients/handover?ward=${id}`} className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${searchParams.ward === id ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>{name}</Link>)}
            </nav>
          ) : null}
          <p className="mt-3 text-sm">{rows.length} {rows.length === 1 ? 'patient' : 'patients'}. Read each one out at the change of shift. Use the print option of your browser to print this list.</p>
          {rows.length === 0 ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No in-patients here.</p> : (
            <ul className="mt-4 space-y-2">
              {rows.map((r) => {
                const tasks = pending.get(r.person_id) ?? [];
                const flags = [r.long_stay ? 'Staying longer than expected' : null, r.no_discharge_date ? 'No expected discharge date' : null, r.no_plan_today ? 'No plan for today' : null, ...(r.manual_flags ?? [])].filter(Boolean) as string[];
                return (
                  <li key={r.id} className="break-inside-avoid rounded-xl border border-slate-200 bg-white p-4">
                    <Link href={`/inpatients/${r.id}`} className="block break-words text-base font-semibold">{r.bed_code ?? 'No bed'} · {r.full_name} <span className="font-normal text-slate-600">{r.health1_id}</span></Link>
                    <p className="text-sm text-slate-700">{r.ward_name ?? ''}{r.consultant_name ? ` · ${r.consultant_name}` : ''} · day {r.day_of_stay}{r.expected_discharge_on ? ` · expected to go ${day(r.expected_discharge_on)}` : ''}</p>
                    <p className="mt-1 whitespace-pre-line break-words text-sm"><span className="font-medium">Plan{r.plan_is_today ? ' today' : ' (not updated today)'}:</span> {r.plan_text ?? 'none written'}</p>
                    {flags.length > 0 ? <p className="mt-1 text-sm text-red-800">{flags.join(' · ')}</p> : null}
                    {(waiting.get(r.id) ?? []).length > 0 ? <p className="mt-1 text-sm text-amber-900">Waiting for opinion: {(waiting.get(r.id) ?? []).join(', ')}</p> : null}
                    {tasks.length === 0 ? <p className="mt-1 text-sm text-slate-600">Nothing pending.</p> : (
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                        {tasks.slice(0, 12).map((t, i) => <li key={i} className={t.colour === 'red' ? 'text-red-800' : ''}>{t.title}{t.colour === 'red' ? ' (late)' : ''}</li>)}
                        {tasks.length > 12 ? <li>and {tasks.length - 12} more</li> : null}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
