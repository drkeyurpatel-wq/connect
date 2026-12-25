import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { buildRoad, dueText, nowSummary, type JourneyStep } from '@/lib/journey-road';
import { StaffShell } from '@/components/staff/StaffShell';
import { JourneyRoad } from './JourneyRoad';

// The right a role needs to open each step's screen. Without it the step still shows as done, with its time, but no link.
const NEED: Record<string, string> = { enquiry: 'lead.view', first_call: 'lead.view', booked: 'appointment.view', confirmed: 'appointment.view', arrived: 'opd.view', consult: 'opd.view',
  tests: 'opd.view', followup_visit: 'opd.view', surgery_plan: 'case.view', insurance: 'cashless.view', preop_call: 'case.view', admitted: 'bed.view', ot: 'ot.view', discharge: 'bed.view', followup: 'followup.view' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One patient's journey as a milestone road: where they are now, five landmarks with the days between, details on tap. */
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
  const steps = ((data ?? []) as JourneyStep[]).map((s) => ({ ...s, href: s.href && (!NEED[s.key] || permissions.has(NEED[s.key])) ? s.href : null }));
  const road = buildRoad(steps);
  const { where, next } = nowSummary(steps, road);
  const first = steps.find((s) => s.at)?.at;
  const days = first ? Math.max(0, Math.floor((Date.now() - Date.parse(first)) / 86_400_000)) : 0;
  const plan = steps.find((s) => s.key === 'surgery_plan' && s.at)?.detail?.split('·')[0].trim();
  const doctor = /(Dr [^·]+)/.exec(steps.find((s) => s.key === 'booked')?.detail ?? '')?.[1]?.trim();
  const done = steps.filter((s) => s.at).length;
  const due = dueText(steps.find((s) => s.key === 'followup')?.detail);

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/people/${person.id}`} className="text-sm font-medium text-brand">‹ {person.full_name}</Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{person.full_name}</h1>
          <p className="text-sm text-slate-600">{[person.health1_id, plan, doctor].filter(Boolean).join(' · ')}</p>
        </div>
        {first ? <p className="text-sm text-slate-500">With Health1 since {formatDateIST(first)} · day {days + 1} · {done} of {steps.length} steps</p> : null}
      </div>

      <section className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">Now</p>
          <p className="text-lg font-semibold text-slate-900">{where}</p>
          {next ? <p className={`text-sm ${due?.includes('late') ? 'font-medium text-red-700' : 'text-slate-700'}`}>{next.key === 'followup' && due ? due : `Next: ${next.label}`}</p> : <p className="text-sm text-slate-700">Every step is done.</p>}
        </div>
        {next?.href ? <Link href={next.href} className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-brand-fg hover:bg-teal-800">Open the next step <ArrowRight className="h-4 w-4" aria-hidden /></Link> : null}
      </section>

      <JourneyRoad road={road} />
    </StaffShell>
  );
}
