import { notFound } from 'next/navigation';
import { ConciergeBell, Smile } from 'lucide-react';
import Link from '@/components/shared/Link';
import { DayWords, RoomBack, RoomHead, Stat } from '@/components/hq/Room';
import { Table } from '@/components/hq/Table';
import { btn, Chip, INK, Panel, PanelHead } from '@/components/hq/ui';
import { clock, dayMonth, daysFrom, dayWord } from '@/lib/due';
import { scoreLook } from '@/lib/feedback';
import { plain } from '@/lib/line';
import { mayOpen } from '@/lib/rights';
import { LINK_KIND, MOMENT_WORD, type StayLink, type StayLinks } from '@/lib/stay-links';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { LinkForm } from './LinkForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the patient opens on their own phone: the code beside the bed for requests, and the feedback page. No sign-in. Shows whether they opened it and what came back. */
export default async function PatientLinks({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').rpc('stay_links_page', { p_admission: params.id });
  const a = data as StayLinks | null;
  if (!a) notFound();
  const inBed = a.status === 'admitted'; const has = (p: string) => permissions.has(p); const live = (p: string) => a.links.find((l) => l.purpose === p && l.live) ?? null;
  const state = (l: StayLink | null) => <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-grid">{l ? <><Chip tone="good"><span>Working</span></Chip><span className="text-slate-600"><span>made</span> <span data-keep-words>{dayWord(l.at)}, {clock(l.at)}</span></span>{l.uses > 0 ? <span><span>opened</span> <b className="font-semibold tabular-nums" data-keep-words>{l.uses}</b> <span>{l.uses === 1 ? 'time' : 'times'}</span></span> : <span className="text-amber-800">not opened yet</span>}</> : <Chip><span>None is working</span></Chip>}</p>;
  return (
    <div>
      <RoomBack href={`/inpatients/${a.id}?part=family`} label="The stay" />
      <RoomHead who={{ ...a.head, mobile: a.mobile, practice: a.practice }} what={<span data-keep-words>{a.what ?? 'Admission'}</span>} under={[plain(a.doctor)]} chart={has('person.view')}
        stats={<>{a.bed ? <Stat label={inBed ? 'Bed' : 'Was in bed'} value={<span data-keep-words>{a.bed}</span>} sub={<span data-keep-words>{a.ward}</span>} /> : null}{inBed ? <Stat label="Day" value={<span data-keep-words>{a.day}</span>} /> : null}{a.left ? <Stat label="Went home" value={<DayWords day={a.left} />} /> : <Stat label={a.goes && daysFrom(a.goes) < 0 ? 'Was to go home' : 'Goes home'} value={a.goes ? <DayWords day={a.goes} /> : <span className="text-amber-800">No day fixed</span>} />}<Stat label="Asked from the bed" value={<span data-keep-words>{a.requests.n}</span>} sub={a.requests.open > 0 ? <span className="font-medium text-amber-800"><span data-keep-words>{a.requests.open}</span> <span>open</span></span> : null} />{a.marks[0] ? <Stat label="Feedback" value={<span className={INK[scoreLook(a.marks[0].score)]} data-keep-words>{a.marks[0].score} / 10</span>} /> : null}</>} />
      <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
        <Panel><PanelHead title="Code beside the bed" icon={ConciergeBell} /><div className="space-y-3 p-3"><p className="text-grid text-slate-600">The patient scans it to ask for cleaning, a nurse, food or a repair, or about the bill. It stops when the patient goes home.</p>{state(live('bedside'))}
          {a.may.ask ? <LinkForm admissionId={a.id} purpose="bedside" label="Make the code" again={Boolean(live('bedside'))} phone={a.mobile} language={a.head.language} /> : <p className="text-grid">{inBed ? 'The ward makes this.' : 'The patient is not in bed any more.'}</p>}</div></Panel>
        <Panel><PanelHead title="Feedback page" icon={Smile} /><div className="space-y-3 p-3"><p className="text-grid text-slate-600">The patient gives a mark from 0 to 10. When it is 6 or less, the unit head is asked to call. It works for 14 days.</p>{state(live('survey'))}
          {a.died ? <><p className="text-grid">The patient has died. The family is not asked for a mark. If they are unhappy about something, write it down as a grievance.</p>{mayOpen('/grievances/new', has) ? <Link href={`/grievances/new?person=${a.head.id}`} className={btn('plain')}>Write down a grievance</Link> : null}</> : a.may.mark ? <LinkForm admissionId={a.id} purpose="survey" label="Make the page" given={a.given} again={Boolean(live('survey'))} phone={a.mobile} language={a.head.language} /> : <p className="text-grid">The patient coordinator makes this.</p>}
          {a.marks.length > 0 ? <ul className="divide-y divide-line border-t border-line text-grid">{a.marks.map((m) => <li key={m.id} className="flex items-center gap-3 py-1.5"><span className="flex-1">{MOMENT_WORD[m.moment] ?? m.moment}</span><Link href={`/surveys/${m.id}`} className="font-medium text-teal-800 underline-offset-4 hover:underline"><span className={INK[scoreLook(m.score)]} data-keep-words>{m.score} / 10</span></Link><span className="text-xs text-slate-600" data-keep-words>{dayMonth(m.at)}</span></li>)}</ul> : null}</div></Panel>
      </div>
      {a.links.length > 0 ? <div className="mt-3"><Table none="" rows={a.links} cols={[
        { key: 'kind', label: 'Made before', cell: (l) => <span className="font-medium"><span>{LINK_KIND[l.purpose]}</span>{l.moment ? <span className="font-normal text-slate-600">, <span>{MOMENT_WORD[l.moment] ?? l.moment}</span></span> : null}</span> },
        { key: 'at', label: 'When', cell: (l) => <span data-keep-words>{dayWord(l.at)}, {clock(l.at)}</span> }, { key: 'by', label: 'By', cell: (l) => <span data-keep-words>{plain(l.by)}</span> },
        { key: 'state', label: 'State', cell: (l) => <Chip tone={l.live ? 'good' : 'none'}><span>{l.live ? 'Working' : 'Stopped'}</span></Chip> }, { key: 'uses', label: 'Opened', right: true, cell: (l) => <span data-keep-words>{l.uses}{l.used ? `, ${dayMonth(l.used)}` : ''}</span> },
      ]} /></div> : null}
    </div>
  );
}
