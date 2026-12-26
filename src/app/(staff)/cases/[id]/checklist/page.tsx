import { notFound } from 'next/navigation';
import { DayWords, RoomBack, RoomHead, Stat, Until } from '@/components/hq/Room';
import { Chip, cx, Meter, Panel, PanelHead } from '@/components/hq/ui';
import { clock } from '@/lib/due';
import { plain } from '@/lib/line';
import { PAPER_GROUPS, placeOf, type Paper, type PapersPage } from '@/lib/papers';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { ChecklistSync, PaperGroup, PaperLine } from '../../ChecklistForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Everything that must be ready before the patient comes in: my desk's part first, then what the other desks still have to do. Works without a network. */
export default async function ChecklistPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').rpc('papers_page', { p_case: params.id });
  const d = data as PapersPage | null;
  if (!d) notFound();
  const c = d.case; const s = d.papers; const ok = (i: Paper) => i.status === 'done' || i.status === 'waived'; const now = Date.now(); const late = s?.late ?? 0; const stuck = s?.stuck ?? 0; const here = c.stay === 'admitted' || c.stay === 'arrived';
  const mine = d.can.work ? d.items.filter((i) => !ok(i) && i.role_id === role?.role_id) : []; const others = d.items.filter((i) => !ok(i) && !mine.includes(i)); const ready = d.items.filter(ok);
  const list = (rows: Paper[]) => <ul className="divide-y divide-line">{rows.map((i) => <PaperLine key={i.id} i={i} caseId={c.id} staffId={profile.staff_id} mine={i.role_id === role?.role_id} can={d.can.work} place={ok(i) ? null : placeOf(i.auto, d)} />)}</ul>;
  const groups = PAPER_GROUPS.map(([code, title]) => ({ code, title, rows: others.filter((i) => i.group === code) })).filter((g) => g.rows.length > 0);
  return (
    <div>
      <RoomBack href={d.can.view ? `/cases/${c.id}` : '/'} label={d.can.view ? 'The page of the operation' : 'My work'} />
      <RoomHead who={{ id: c.person_id, name: c.name, h1: c.h1, age: c.age, sex: c.sex, language: d.head?.language ?? null, mobile: null, practice: c.practice }} what={<span data-keep-words>{c.what ?? 'Admission'}</span>} under={[plain(c.doctor)]} chart={permissions.has('person.view')} chips={c.lost ? <Chip tone="bad"><span>Not going ahead</span></Chip> : here ? <Chip tone="good"><span>Already in the hospital</span></Chip> : null}
        stats={<><Stat label="Comes in" value={c.planned_on ? <DayWords day={c.planned_on} /> : <span className="text-red-700">No date</span>} />{d.operation ? <Stat label="Operation" value={<DayWords day={d.operation.at} />} sub={<span data-keep-words>{clock(d.operation.at)}, {d.operation.theatre}</span>} /> : null}<Stat label="Bed" value={d.bed ? <span data-keep-words>{d.bed}</span> : <span>Not kept</span>} />{s ? <Stat label="Papers" value={<span data-keep-words>{s.ok} / {s.total}</span>} sub={late + stuck > 0 ? <span className="font-semibold text-red-700">{late > 0 ? <><span data-keep-words>{late}</span> <span>late</span></> : null}{late > 0 && stuck > 0 ? ', ' : ''}{stuck > 0 ? <><span data-keep-words>{stuck}</span> <span>stuck</span></> : null}</span> : null} /> : null}</>} />
      {!s ? <Panel className="mt-3 px-4 py-8 text-center text-grid text-slate-600">{c.planned_on ? 'No list of papers fits this patient. An admin sets the lists in Settings, under Pre-admission checklists.' : 'The list starts when the admission date is fixed.'}</Panel> : (
        <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="min-w-0 space-y-3">
            {d.can.work ? <ChecklistSync caseId={c.id} /> : null}
            {ready.length === d.items.length ? <p className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2.5 text-head font-semibold text-teal-900">Everything is ready.</p> : null}
            {mine.length > 0 ? <PaperGroup title="For your desk" note={<span data-keep-words>{mine.length}</span>}>{list(mine)}</PaperGroup> : null}
            {groups.length > 0 ? <PaperGroup title={mine.length > 0 ? 'With other desks' : 'Still to do'} note={<span data-keep-words>{others.length}</span>}>{groups.map((g) => <section key={g.code} id={g.code} className="scroll-mt-20 border-b border-line last:border-b-0"><h3 className="border-b border-line bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">{g.title}</h3>{list(g.rows)}</section>)}</PaperGroup> : null}
            {ready.length > 0 ? <PaperGroup title="Ready" note={<span data-keep-words>{ready.length}</span>} folded={ready.length < d.items.length}>{list(ready)}</PaperGroup> : null}
          </div>
          <Panel><PanelHead title="Who has the rest" /><div className="flex items-center gap-3 px-3 py-2.5"><Meter v={s.total ? (s.ok / s.total) * 100 : 0} tone={late + stuck > 0 ? 'bad' : 'none'} className="flex-1" /><span className="text-grid font-semibold tabular-nums" data-keep-words>{s.ok} / {s.total}</span></div>
            {s.desks.length === 0 ? <p className="border-t border-line px-3 py-3 text-grid text-slate-600">No desk has anything left.</p> : <ul className="divide-y divide-line border-t border-line text-grid">{s.desks.map((x) => <li key={x.role_id} className="flex items-baseline gap-2 px-3 py-1.5"><span className={cx('min-w-0 flex-1', x.role_id === role?.role_id && 'font-semibold')}><span>{x.desk}</span>{x.role_id === role?.role_id ? <span className="ml-1.5 inline-block whitespace-nowrap rounded bg-brand px-1 text-tiny font-semibold text-white">Your desk</span> : null}</span><b className="font-semibold tabular-nums" data-keep-words>{x.n}</b><span className="w-28 shrink-0 text-right text-xs">{x.due_at ? <Until due={x.due_at} now={now} /> : null}</span></li>)}</ul>}</Panel>
        </div>)}
    </div>
  );
}
