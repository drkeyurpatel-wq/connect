import { notFound } from 'next/navigation';
import { ArrowRight, Check, Circle, CircleDashed } from 'lucide-react';
import { SubHead } from '@/components/hq/Table';
import { btn, Chip, cx, Meter, Panel, PanelHead } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import Link from '@/components/shared/Link';
import { getFilters } from '@/lib/filters';
import { place } from '@/lib/line';
import { textOf } from '@/lib/paged';
import { laterSteps, neededSteps, openSteps, type Ready, type ReadyStep } from '@/lib/ready';
import { getActiveRole, requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const MARK = { done: { I: Check, c: 'bg-emerald-600 text-white', w: 'Done' }, part: { I: CircleDashed, c: 'bg-amber-100 text-amber-800', w: 'Partly done' }, open: { I: Circle, c: 'bg-slate-100 text-slate-500', w: 'Not yet' } };
function Steps({ steps }: { steps: ReadyStep[] }) {
  return (
    <ul className="divide-y divide-line">{steps.map((s) => { const m = MARK[s.state]; return (
      <li key={s.key} className="flex items-start gap-3 px-3 py-2.5">
        <span className={cx('mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full', m.c)}><m.I className="h-3.5 w-3.5" aria-hidden /><span className="sr-only">{m.w}</span></span>
        <span className="min-w-0 flex-1 text-grid"><span className="block font-semibold">{s.label}</span><span className={cx('block', s.state === 'done' ? 'text-slate-600' : s.state === 'part' ? 'font-medium text-amber-800' : 'font-medium text-slate-900')}>{s.says}</span>{s.why && s.state !== 'done' ? <span className="block text-xs text-slate-600">{s.why}</span> : null}</span>
        <Link href={s.href} className={cx(btn(s.state === 'done' ? 'quiet' : 'plain'), 'max-lg:h-11')}>{s.state === 'done' ? 'Open' : 'Set up'}</Link>
      </li>); })}</ul>
  );
}

/** What each hospital still needs before its first patient. The way through Settings, in the order in which it is best done. */
export default async function ReadyPage({ searchParams }: { searchParams: { hospital?: string } }) {
  const { profile, permissions } = await requireStaff(); if (!permissions.has('masters.manage') && !permissions.has('staff.manage')) notFound();
  const role = getActiveRole(profile); const { data, error } = await createClient().schema('crm').rpc('hospital_ready', { p_centre: role?.centre_id ?? null }); const all = (data ?? []) as Ready[];
  const picked = textOf(searchParams.hospital) || getFilters().centre || ''; const one = all.length === 1 ? all[0] : all.find((h) => h.id === picked) ?? null; const done = (h: Ready) => { const s = neededSteps(h); return { of: s.length, n: s.filter((x) => x.state === 'done').length }; };
  if (one) {
    const n = done(one);
    return (
      <div className="max-w-6xl">
        <SubHead back={all.length > 1 ? 'All hospitals' : 'Settings'} backTo={all.length > 1 ? '/settings/ready?hospital=all' : '/settings'} title="Is the hospital ready?" note={<span data-keep-words>{one.name}</span>}>{n.n === n.of ? <Chip tone="good">Ready for patients</Chip> : <Chip tone="warn">{`${n.n} of ${n.of} done`}</Chip>}</SubHead>
        {one.practice > 0 ? <p role="note" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-grid text-amber-950">Practice data is still in this hospital: <span data-keep-words>{one.practice}</span> doctors and sign-ins that are not real. It has to be taken out before real patients are entered.</p> : null}
        <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
          <Panel><PanelHead title="Needed before the first patient" note="Best done in this order" /><Steps steps={neededSteps(one)} /></Panel>
          <Panel><PanelHead title="Good to have" note="The app works without these" /><Steps steps={laterSteps(one)} /></Panel>
        </div>
        <p className="mt-3 text-grid text-slate-600">Faster than typing: fill in the setup sheet for the hospital and have it loaded in one go.</p>
      </div>
    );
  }
  return (
    <div className="max-w-6xl">
      <SubHead back="Settings" backTo="/settings" title="Is every hospital ready?" note={<span>What each hospital still needs before its first patient.</span>} />
      {error ? <Failed /> : <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{all.map((h) => { const n = done(h); const left = openSteps(h); return (
        <Panel key={h.id}><Link href={`/settings/ready?hospital=${h.id}`} className="block rounded-lg px-3 py-3 hover:bg-slate-50">
          <span className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-name font-semibold" data-keep-words>{place(h.name)}</span>{n.n === n.of ? <Chip tone="good">Ready for patients</Chip> : <Chip tone={n.n === 0 ? 'bad' : 'warn'}>{`${n.n} of ${n.of} done`}</Chip>}</span>
          <Meter v={(n.n / n.of) * 100} tone={n.n === n.of ? 'good' : n.n === 0 ? 'bad' : 'warn'} className="my-2 w-full" />
          <span className="block text-grid text-slate-700">{left.length === 0 ? 'Everything that is needed is there.' : <><span className="text-slate-500">Still needed</span>: {left.map((s, i) => <span key={s.key}>{i > 0 ? ', ' : ''}<span>{s.label}</span></span>)}</>}</span>
          {h.practice > 0 ? <span className="mt-1 block text-xs font-medium text-amber-800">Practice data is still in</span> : null}
          <span className="mt-2 flex items-center gap-1 text-grid font-medium text-teal-800"><span>Open</span><ArrowRight className="h-3.5 w-3.5" aria-hidden /></span>
        </Link></Panel>); })}</div>}
    </div>
  );
}
