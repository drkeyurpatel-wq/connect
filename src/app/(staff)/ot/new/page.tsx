import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { BookForm } from '../OtForms';

/** Book a theatre or cath lab slot for an admitted patient or one with an admission date. */
export default async function OtNewPage({ searchParams }: { searchParams: { centre?: string; patient?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const allowed = permissions.has('ot.manage');
  const crm = createClient().schema('crm');
  const { data: centreRows } = await crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order');
  const centres = ((centreRows ?? []) as { id: string; name: string }[]).map((c) => ({ value: c.id, label: c.name }));
  const wanted = searchParams.centre ?? role?.centre_id ?? profile.home_centre_id ?? '';
  const centreId = centres.find((c) => c.value === wanted)?.value ?? centres[0]?.value ?? '';
  const [theatres, inpatients, cases] = allowed && centreId
    ? await Promise.all([
        crm.from('theatre').select('id, name, kind').eq('centre_id', centreId).eq('active', true).is('deleted_at', null).order('display_order').order('name'),
        crm.from('inpatient_live').select('id, full_name, bed_code, admission_case_id').eq('centre_id', centreId).order('full_name').limit(1000),
        crm.from('admission_case_live').select('id, full_name, planned_admission_on').eq('centre_id', centreId).is('closed_at', null).not('planned_admission_on', 'is', null).order('planned_admission_on').limit(500),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const theatreOptions = ((theatres.data ?? []) as { id: string; name: string; kind: string }[]).map((t) => ({ value: t.id, label: `${t.name}${t.kind === 'cath_lab' ? ' (cath lab)' : ''}` }));
  const patientOptions = [
    ...((inpatients.data ?? []) as { id: string; full_name: string; bed_code: string | null }[]).map((p) => ({ value: `a:${p.id}`, label: `${p.full_name} · bed ${p.bed_code ?? '—'}` })),
    ...((cases.data ?? []) as { id: string; full_name: string; planned_admission_on: string }[]).map((c) => ({ value: `c:${c.id}`, label: `${c.full_name} · coming ${formatDateIST(c.planned_admission_on)}` })),
  ];
  const preset = patientOptions.some((p) => p.value === searchParams.patient) ? searchParams.patient ?? '' : '';

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/ot" className="text-sm font-medium text-brand">‹ Theatre and cath lab</Link>
      <h1 className="mt-2 page-title">Book a case</h1>
      {!allowed ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot book theatre slots. Ask the OT coordinator.</p>
      ) : (
        <>
          {centres.length > 1 ? (
            <form className="mt-3 flex flex-wrap items-end gap-2">
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Centre</span>
                <select name="centre" defaultValue={centreId} className="h-12 rounded-lg border border-slate-300 bg-white px-3 text-base">
                  {centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </label>
              <button type="submit" className="h-12 rounded-lg border border-slate-400 bg-white px-5 text-base font-semibold">Change</button>
            </form>
          ) : null}
          {theatreOptions.length === 0 ? (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No theatre or cath lab is set up at this centre yet. An admin adds them in Settings, under Theatres and cath labs.</p>
          ) : patientOptions.length === 0 ? (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No patient is admitted or has an admission date at this centre, so there is nobody to book a slot for.</p>
          ) : <BookForm key={centreId} patients={patientOptions} theatres={theatreOptions} today={todayIST()} preset={preset} />}
        </>
      )}
    </StaffShell>
  );
}
