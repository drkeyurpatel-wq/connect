import { notFound } from 'next/navigation';
import { ChartNow } from '@/components/hq/ChartNow';
import { Announce } from '@/components/hq/Coming';
import { MiniLine, PatientLine } from '@/components/hq/Line';
import { Storyboard } from '@/components/hq/Storyboard';
import { cx, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { clock, dayWord } from '@/lib/due';
import { plain } from '@/lib/line';
import { patientLine, type ChartData } from '@/lib/patient-chart';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { AskDesk } from './AskDesk';
import { FamilyPart, HistoryPart, PapersPart, VisitsPart } from './parts';

type TabKey = 'now' | 'visits' | 'papers' | 'family' | 'history';
const TABS: [TabKey, string][] = [['now', 'Overview'], ['visits', 'Visits and stays'], ['papers', 'Papers and leaflets'], ['family', 'Family and card'], ['history', 'Full history']];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The patient chart: who and where on the left, the line across the top, what is open and what happened in the middle, the summary and the next step on the right. */
export default async function PatientPage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string; steps?: string; open?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!uuid.test(params.id) || !permissions.has('person.view')) notFound();
  const { data } = await createClient().schema('crm').rpc('chart', { p_person: params.id });
  const c = data as ChartData | null;
  if (!c) notFound();
  const p = c.person; const f = c.facts; const has = (x: string) => permissions.has(x); const live = !p.merged_into_id && !p.gone;
  const tab: TabKey = (['visits', 'papers', 'family', 'history'] as const).find((t) => t === searchParams.tab) ?? (searchParams.steps ? 'history' : 'now');
  const centre = role?.centre_id && (c.centres.includes(role.centre_id) || role.centre_id === p.centre_id) ? role.centre_id : c.centres[0] ?? p.centre_id;
  const quick = !live ? [] : [
    p.died_on ? null : has('appointment.manage') ? { href: `/appointments/new?person=${p.id}`, label: 'Book an appointment' } : null, !p.died_on && has('opd.manage') && !f.in_opd && !f.inside ? { href: `/opd/walk-in?person=${p.id}`, label: 'Check in to OPD' } : null,
    !p.died_on && has('admission.manage') && !f.inside ? { href: `/admissions/direct?person=${p.id}`, label: 'Admit now' } : null, has('person.edit') ? { href: `/people/${p.id}/edit`, label: 'Change details' } : null,
  ].filter((x): x is { href: string; label: string } => x !== null);
  const line = patientLine(c); const here = Math.max(0, line.reduce((m, s, i) => (s.state === 'late' || s.state === 'here' || (s.state === 'done' && !line.slice(i).some((x) => x.state === 'late' || x.state === 'here')) ? i : m), 0));
  const part = { id: p.id, centre: p.centre_id, language: p.language, practice: p.is_training, open: live && !p.died_on, has }; const at = (t: TabKey) => (t === 'now' ? `/people/${p.id}` : `/people/${p.id}?tab=${t}`);

  return (
    <div className="grid items-start gap-3 xl:grid-cols-[244px_minmax(0,1fr)]">
      <Storyboard c={c} quick={quick} />
      <div className="min-w-0">
        {p.merged_into_id ? <p className="mb-3 rounded-lg border border-amber-400 bg-amber-50 p-3 text-head"><span>This record was merged into another one.</span> <Link href={`/people/${p.merged_into_id}`} className="font-semibold underline underline-offset-4">Open the one that was kept</Link></p> : null}
        <Panel className="hidden overflow-x-auto px-2 pb-1.5 pt-2 sm:block"><PatientLine stops={line} /></Panel>
        <Panel className="flex items-center gap-3 px-3 py-2.5 sm:hidden"><MiniLine at={here} of={line.length} tone={line[here]?.state === 'late' ? 'bad' : 'none'} label={line[here]?.label ?? ''} />{line[here]?.sub ? <span className="ml-auto text-xs text-slate-500">{line[here].sub}</span> : null}</Panel>
        <nav aria-label="Parts of the chart" className="mt-2 flex gap-1 overflow-x-auto border-b border-line">{TABS.map(([k, l]) => <Link key={k} href={at(k)} scroll={false} aria-current={tab === k ? 'page' : undefined} className={cx('shrink-0 border-b-2 px-3 py-2.5 text-grid lg:py-2', tab === k ? 'border-brand font-semibold text-teal-900' : 'border-transparent text-slate-600 hover:text-slate-900')}>{l}</Link>)}</nav>

        {tab === 'visits' ? <VisitsPart {...part} /> : tab === 'papers' ? <PapersPart {...part} /> : tab === 'family' ? <FamilyPart {...part} /> : tab === 'history' ? <HistoryPart {...part} steps={searchParams.steps === 'all'} /> : (
          <ChartNow c={c} at={new Date().toISOString()} start={c.open.some((o) => o.may && o.id === searchParams.open) ? (searchParams.open as string) : null} ask={live && !p.died_on ? <div className="flex flex-wrap items-start gap-x-3 gap-y-2"><AskDesk person={p.id} centre={centre} />{!f.inside && (has('contact.view') || has('admission.manage')) && !c.open.some((o) => o.kind === 'emergency') ? <Announce person={p.id} centre={centre} /> : null}</div> : null} asks={c.asks.length > 0 ? (
            <Panel><PanelHead title="Questions between desks" note={<span data-keep-words>{c.asks.length}</span>} />
              <ul className="divide-y divide-line">{c.asks.map((q) => <li key={q.id} className="px-3 py-2 text-grid"><p className="font-medium" data-keep-words>{q.question}</p><p className="text-xs text-slate-600"><span data-keep-words>{plain(q.from_name)}</span> <span>asked</span> <span>{q.to_desk}</span>, <span data-keep-words>{dayWord(q.created_at)}, {clock(q.created_at)}</span></p>{q.answer ? <p className="mt-1 border-l-2 border-teal-600 pl-2.5"><span data-keep-words>{q.answer}</span> <span className="text-xs text-slate-600" data-keep-words>{plain(q.answered_by)}, {dayWord(q.answered_at)}</span></p> : <p className="text-xs font-medium text-amber-800">Not answered yet</p>}</li>)}</ul></Panel>) : null} />)}
      </div>
    </div>
  );
}
