import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { CheckCircle2, Circle, AlertCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { SCORE_ROWS, launchLink, stepState } from '@/lib/launch';
import { StaffShell } from '@/components/staff/StaffShell';
import { StepButtons, StopLaunchForm } from '../LaunchForms';

type L = { id: string; centre_id: string; consultant_id: string; consultant_name: string; speciality_name: string | null; joining_on: string; owner_name: string | null; note: string | null; status: string; steps_total: number; steps_done: number; steps_late: number };
type S = { id: string; label: string; help: string | null; link_hint: string | null; due_on: string; done_at: string | null; note: string | null; owner_role_id: string; role: { name: string } | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One doctor's launch: the steps by due day, each with where to do it, and the first-90-day scorecard. */
export default async function LaunchPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('consultant_launch_live').select('*').eq('id', params.id).maybeSingle();
  const l = data as L | null;
  if (!l) notFound();
  const [{ data: sd }, { data: score }] = await Promise.all([
    crm.from('launch_step').select('id, label, help, link_hint, due_on, done_at, note, owner_role_id, role:owner_role_id(name)').eq('launch_id', l.id).is('deleted_at', null).order('due_on').order('display_order'),
    crm.rpc('launch_scorecard', { p_launch: l.id }),
  ]);
  const steps = (sd ?? []) as unknown as S[];
  const sc = (score ?? {}) as Record<string, number | string>;
  const today = todayIST();
  const runs = permissions.has('marketing.manage') || permissions.has('cockpit.view');
  const mine = new Set(profile.roles.map((r) => r.role_id));
  const pct = l.steps_total ? Math.round((l.steps_done / l.steps_total) * 100) : 0;
  const tone = { done: 'text-emerald-600', late: 'text-red-600', today: 'text-amber-600', later: 'text-slate-300' } as const;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/launches" className="text-sm font-medium text-brand">‹ Doctor launches</Link>
      <div className="mt-2 mb-6">
        <h1 className="page-title">{l.consultant_name}</h1>
        <p className="mt-1 text-sm text-slate-600">{l.speciality_name ?? 'Speciality not set'} · joins {formatDateIST(`${l.joining_on}T12:00:00+05:30`)}{l.owner_name ? ` · run by ${l.owner_name}` : ''}{l.status !== 'active' ? ` · ${l.status === 'done' ? 'all steps done' : 'stopped'}` : ''}</p>
        {l.note ? <p className="mt-1 text-sm">{l.note}</p> : null}
        <div className="mt-3 flex max-w-md items-center gap-3"><span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-teal-600" style={{ width: `${pct}%` }} /></span><span className="text-xs font-medium text-slate-600">{l.steps_done} of {l.steps_total}{Number(l.steps_late) ? ` · ${l.steps_late} late` : ''}</span></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card overflow-hidden lg:col-span-2">
          <h2 className="border-b border-slate-200 px-5 py-4 text-base font-semibold">Launch steps</h2>
          <ol className="divide-y divide-slate-100">
            {steps.map((s) => {
              const st = stepState(s.due_on, s.done_at, today); const Icon = st === 'done' ? CheckCircle2 : st === 'late' ? AlertCircle : Circle;
              const link = launchLink(s.link_hint, l.consultant_id);
              const canSet = l.status === 'active' && (runs || mine.has(s.owner_role_id));
              return (
                <li key={s.id} className="flex gap-3 px-5 py-4">
                  <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${tone[st]}`} aria-hidden />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="flex flex-wrap items-baseline gap-x-2"><span className={`text-sm font-semibold ${st === 'done' ? 'text-slate-500 line-through' : 'text-slate-900'}`}>{s.label}</span>
                      <span className={`text-xs ${st === 'late' ? 'font-semibold text-red-700' : st === 'today' ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>{st === 'done' ? `done ${formatDateTimeIST(s.done_at!)}` : `${st === 'late' ? 'was due' : 'due'} ${formatDateIST(`${s.due_on}T12:00:00+05:30`)}`}</span>
                      <span className="text-xs text-slate-500">· {s.role?.name}</span></p>
                    {s.help ? <p className="text-sm text-slate-600">{s.help}</p> : null}
                    {s.note ? <p className="text-sm">Note: {s.note}</p> : null}
                    <div className="flex flex-wrap items-center gap-3">
                      {link && st !== 'done' ? <Link href={link.href} className="text-sm font-medium text-brand">{link.label} ›</Link> : null}
                    </div>
                    {canSet ? <StepButtons id={s.id} done={st === 'done'} /> : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
        <div className="space-y-6">
          <section id="scorecard" className="card scroll-mt-20 p-5">
            <h2 className="text-base font-semibold">First 90 days</h2>
            <p className="mt-0.5 text-xs text-slate-500">Day {String(sc.days_in ?? 0)} of 90 · {formatDateIST(`${l.joining_on}T12:00:00+05:30`)} to {sc.until_on ? formatDateIST(`${sc.until_on}T12:00:00+05:30`) : ''}</p>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              {SCORE_ROWS.map(([k, label]) => <div key={k} className="rounded-lg border border-slate-200 p-3"><dt className="text-xs text-slate-600">{label}</dt><dd className="mt-1 text-2xl font-bold tabular-nums">{Number(sc[k] ?? 0)}</dd></div>)}
            </dl>
            <Link href="/cockpit/consultants" className="mt-4 inline-block text-sm font-medium text-brand">Compare with other doctors ›</Link>
          </section>
          {runs && l.status === 'active' ? <section className="card p-5"><h2 className="mb-2 text-base font-semibold">Stop this launch</h2><StopLaunchForm id={l.id} /></section> : null}
        </div>
      </div>
    </StaffShell>
  );
}
