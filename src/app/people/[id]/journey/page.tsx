import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';

type Step = { key: string; label: string; at: string | null; detail: string | null; href: string | null };
// The right a role needs to open each step's screen. Without it the step still shows as done, with its time, but no link.
const NEED: Record<string, string> = { enquiry: 'lead.view', first_call: 'lead.view', booked: 'appointment.view', confirmed: 'appointment.view', arrived: 'opd.view', consult: 'opd.view',
  tests: 'opd.view', followup_visit: 'opd.view', surgery_plan: 'case.view', insurance: 'cashless.view', preop_call: 'case.view', admitted: 'bed.view', ot: 'ot.view', discharge: 'bed.view', followup: 'followup.view' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One patient's whole journey, first enquiry to last follow-up call. Done steps are ticked with their time; each opens its screen. */
export default async function JourneyMapPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id) || !permissions.has('person.view')) notFound();
  const crm = createClient().schema('crm');
  const { data: p } = await crm.from('person').select('id, full_name, health1_id, centre_id').eq('id', params.id).is('deleted_at', null).maybeSingle();
  const person = p as { id: string; full_name: string; health1_id: string; centre_id: string } | null;
  if (!person) notFound();
  const [{ data }] = await Promise.all([
    crm.rpc('journey_map', { p_person: person.id }),
    crm.rpc('log_read', { p_table: 'person', p_row_id: person.id, p_person_id: person.id, p_centre_id: person.centre_id }),
  ]);
  const steps = ((data ?? []) as Step[]);
  const done = steps.filter((s) => s.at).length;
  const lastDone = steps.reduce((i, s, n) => (s.at ? n : i), -1);
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/people/${person.id}`} className="text-sm font-medium text-brand">‹ {person.full_name}</Link>
      <h1 className="mt-2 page-title">Journey</h1>
      <p className="text-sm text-slate-600">{person.full_name} · {person.health1_id} · {done} of {steps.length} steps done</p>
      <div className="mt-2 h-2 w-full max-w-xl overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-brand" style={{ width: `${Math.round((done / Math.max(steps.length, 1)) * 100)}%` }} /></div>
      <ol className="mt-5 max-w-2xl">
        {steps.map((s, i) => {
          const isDone = !!s.at; const isNext = !isDone && i === lastDone + 1;
          const body = (
            <span className="flex gap-3">
              <span className="flex flex-col items-center">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${isDone ? 'bg-brand text-brand-fg' : isNext ? 'border-2 border-brand bg-white text-brand' : 'border border-slate-300 bg-white text-slate-400'}`}>{isDone ? '✓' : i + 1}</span>
                {i < steps.length - 1 ? <span className={`w-0.5 flex-1 ${isDone ? 'bg-brand' : 'bg-slate-200'}`} /> : null}
              </span>
              <span className="pb-5">
                <span className={`block text-base font-semibold ${isDone ? '' : isNext ? 'text-brand' : 'text-slate-500'}`}>{s.label}{isNext ? ' (next)' : ''}</span>
                {s.at ? <span className="block text-sm text-slate-600">{formatDateTimeIST(s.at)}</span> : <span className="block text-sm text-slate-400">Not yet</span>}
                {s.detail ? <span className="block text-sm text-slate-700">{s.detail}</span> : null}
              </span>
            </span>
          );
          const canOpen = !NEED[s.key] || permissions.has(NEED[s.key]);
          return <li key={s.key}>{s.href && canOpen && (isDone || isNext) ? <Link href={s.href} className="block rounded-lg hover:bg-teal-50">{body}</Link> : body}</li>;
        })}
      </ol>
    </StaffShell>
  );
}
