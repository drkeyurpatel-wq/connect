import { Check } from 'lucide-react';
import { notFound } from 'next/navigation';
import { Facts } from '@/components/hq/List';
import { SubHead } from '@/components/hq/Table';
import { Chip, cx, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { todayIST } from '@/lib/appointments';
import { dayMonth, dayWord } from '@/lib/due';
import { SCORE_ROWS, launchLink, since, stepState } from '@/lib/launch';
import { plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { StepButtons, StopLaunchForm } from '../LaunchForms';

type L = { id: string; consultant_id: string; consultant_name: string; speciality_name: string | null; joining_on: string; owner_name: string | null; note: string | null; status: string; steps_total: number; steps_done: number; steps_late: number };
type S = { id: string; label: string; help: string | null; link_hint: string | null; due_on: string; done_at: string | null; note: string | null; owner_role_id: string; role: { name: string } | null };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One doctor's launch: the steps in the order of their days, each with who does it and where, and the first 90 days in numbers. */
export default async function LaunchPage({ params }: { params: { id: string } }) {
  const { profile, permissions } = await requireStaff(); if (!ID.test(params.id)) notFound(); const crm = createClient().schema('crm');
  const l = (await crm.from('consultant_launch_live').select('*').eq('id', params.id).maybeSingle()).data as L | null; if (!l) notFound();
  const [{ data: sd }, { data: score }] = await Promise.all([crm.from('launch_step').select('id, label, help, link_hint, due_on, done_at, note, owner_role_id, role:owner_role_id(name)').eq('launch_id', l.id).is('deleted_at', null).order('due_on').order('display_order'), crm.rpc('launch_scorecard', { p_launch: l.id })]);
  const steps = (sd ?? []) as unknown as S[]; const sc = (score ?? {}) as Record<string, number | string>; const today = todayIST(); const runs = permissions.has('marketing.manage') || permissions.has('cockpit.view'); const mine = new Set(profile.roles.map((r) => r.role_id)); const going = l.status === 'active';
  return (
    <>
      <SubHead back="Doctor launches" backTo="/launches" title={plain(l.consultant_name)} note={<span>{[l.speciality_name, `joins ${dayMonth(l.joining_on)}`].filter(Boolean).join(', ')}</span>}>
        <Chip tone={!going ? (l.status === 'done' ? 'good' : 'none') : Number(l.steps_late) > 0 ? 'bad' : 'info'}>{!going ? (l.status === 'done' ? 'All steps done' : 'Stopped') : Number(l.steps_late) > 0 ? `${l.steps_late} late` : 'On time'}</Chip>
        {runs && going ? <StopLaunchForm id={l.id} /> : null}
      </SubHead>
      {l.note ? <p className="mt-1 text-grid text-slate-700" data-keep-words>{l.note}</p> : null}
      <Facts items={[{ label: 'Steps done', value: <span data-keep-words>{l.steps_done} / {l.steps_total}</span>, note: l.owner_name ? <><span>run by</span> <span data-keep-words>{plain(l.owner_name)}</span></> : undefined }, { label: 'Joining day', value: <span data-keep-words>{dayMonth(l.joining_on)}</span>, note: since(l.joining_on, today) }, ...SCORE_ROWS.map(([k, label]) => ({ label, value: <span data-keep-words>{Number(sc[k] ?? 0).toLocaleString('en-IN')}</span> }))]} />
      <p id="scorecard" className="mt-1.5 scroll-mt-20 text-xs text-slate-600"><span>The numbers are for the first 90 days</span>{sc.until_on ? <>, <span>until</span> <span data-keep-words>{dayMonth(String(sc.until_on))}</span></> : null}. {permissions.has('cockpit.view') ? <Link href={`/cockpit/consultants/${l.consultant_id}`} className="font-medium text-teal-800 hover:underline">This doctor in the cockpit</Link> : null}</p>
      <Panel className="mt-3 overflow-hidden">
        <PanelHead title="Steps" note="In the order of their days" />
        <ol>{steps.map((s) => {
          const st = stepState(s.due_on, s.done_at, today); const link = launchLink(s.link_hint, l.consultant_id); const canSet = going && (runs || mine.has(s.owner_role_id));
          return (
            <li key={s.id} className="flex flex-wrap items-start gap-x-3 gap-y-1.5 border-b border-line px-3 py-2.5 last:border-0 md:flex-nowrap md:items-center">
              <span className={cx('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 md:mt-0', st === 'done' ? 'border-teal-700 bg-teal-700 text-white' : st === 'late' ? 'border-red-600' : st === 'today' ? 'border-amber-500' : 'border-slate-300')} aria-hidden>{st === 'done' ? <Check className="h-3 w-3" /> : null}</span>
              <div className={cx('min-w-0 flex-1', st !== 'done' && 'basis-60')}><p className="text-head font-semibold">{s.label}</p><p className={cx('text-xs md:hidden', st === 'late' ? 'font-semibold text-red-700' : 'text-slate-600')}><span>{st === 'done' ? 'Done' : 'Due'}</span> <span data-keep-words>{dayMonth(st === 'done' ? s.done_at! : s.due_on)}</span>{s.role ? <>, <span>{s.role.name}</span></> : null}</p>{s.help && st !== 'done' ? <p className="text-xs leading-snug text-slate-600">{s.help}</p> : null}{s.note ? <p className="text-xs text-slate-700"><span>Note:</span> <span data-keep-words>{s.note}</span></p> : null}</div>
              <p className="hidden w-28 shrink-0 text-grid md:block"><span className={cx('block', st === 'late' ? 'font-semibold text-red-700' : st === 'today' ? 'font-semibold text-amber-800' : 'text-slate-700')}>{st === 'done' ? 'Done' : dayWord(s.due_on)}</span><span className="block text-xs text-slate-500" data-keep-words>{st === 'done' ? dayMonth(s.done_at!) : st === 'late' || st === 'later' ? '' : dayMonth(s.due_on)}</span></p>
              <p className="hidden w-40 shrink-0 text-grid text-slate-700 md:block">{s.role?.name}</p>
              <div className={cx('flex flex-wrap items-center gap-1.5 md:w-[19rem] md:justify-end md:pl-0', st === 'done' ? 'ml-auto' : 'w-full pl-7')}>{link && st !== 'done' ? <Link href={link.href} className="inline-flex min-h-11 items-center px-1 text-grid font-medium text-teal-800 hover:underline md:min-h-8">{link.label}</Link> : null}{canSet ? <StepButtons id={s.id} done={st === 'done'} label={s.label} /> : null}</div>
            </li>
          );
        })}</ol>
      </Panel>
    </>
  );
}
