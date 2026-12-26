import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { CameAfterAll } from '@/components/hq/CameAfterAll';
import { DayWords, RoomBack, RoomHead, Stat } from '@/components/hq/Room';
import { NothingNow, StepAside, StepLink, WhyAside } from '@/components/hq/StepAside';
import { Chip, cx, Panel, PanelHead, type Tone } from '@/components/hq/ui';
import { beside } from '@/lib/beside';
import { clock, dayMonth, daysFrom, lasts } from '@/lib/due';
import { DAYCARE_STATUS } from '@/lib/daycare';
import { plain } from '@/lib/line';
import type { LineStop } from '@/lib/patient-chart';
import { mayOpen } from '@/lib/rights';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type S = {
  id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; chair_name: string; consultant_name: string | null; series_id: string; cycle_no: number; cycles_total: number; purpose: string;
  starts_at: string; ends_at: string; status: string; arrived_at: string | null; started_at: string | null; ended_at: string | null; note: string | null; is_late: boolean; confirmed_at: string | null; moved_at: string | null;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const COLS = 'id, centre_id, person_id, full_name, health1_id, chair_name, consultant_name, series_id, cycle_no, cycles_total, purpose, starts_at, ends_at, status, arrived_at, started_at, ended_at, note, is_late, confirmed_at, moved_at';
const gone = (s: S) => s.status === 'cancelled' || s.status === 'no_show'; const toneOf = (s: S): Tone => (s.status === 'no_show' || s.is_late ? 'bad' : s.status === 'done' || s.status === 'arrived' || s.status === 'in_chair' ? 'good' : 'none');
const word = (s: S) => (s.is_late ? 'Late' : s.status === 'booked' && s.confirmed_at ? 'Confirmed' : DAYCARE_STATUS[s.status]?.label ?? 'Closed'); const dayOf = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10);

/** One day-care session: where it stands, its next step, and the whole course it belongs to. */
export default async function DaycareSessionPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff();
  if (!uuid.test(params.id) || !permissions.has('daycare.view')) notFound();
  const crm = createClient().schema('crm');
  const [{ data }, { data: ts }, by] = await Promise.all([
    crm.from('daycare_session_live').select(COLS).eq('id', params.id).maybeSingle(),
    crm.from('task_live').select('id, due_at').eq('subject_type', 'daycare_session').eq('subject_id', params.id).eq('status', 'open').order('due_at').limit(1),
    beside('daycare', params.id),
    crm.rpc('log_read', { p_table: 'daycare_session', p_row_id: params.id, p_person_id: null, p_centre_id: null }),
  ]);
  const s = data as S | null;
  if (!s) notFound();
  const { data: course } = await crm.from('daycare_session_live').select(COLS).eq('series_id', s.series_id).order('cycle_no').order('starts_at').limit(100);
  const has = (p: string) => permissions.has(p); const all = (course ?? []) as S[]; const task = ((ts ?? []) as { id: string }[])[0]; const can = has('daycare.manage'); const live = ['booked', 'arrived', 'in_chair'].includes(s.status);
  // A session that was missed and booked again keeps its number: on the line only the one that counts stands.
  const counts = Array.from(new Map(all.filter((x) => !gone(x) || !all.some((y) => y.cycle_no === x.cycle_no && !gone(y))).map((x) => [x.cycle_no, x])).values()); const again = gone(s) ? all.find((x) => x.cycle_no === s.cycle_no && x.id !== s.id && !gone(x)) : undefined;
  const at = counts.findIndex((x) => x.cycle_no === s.cycle_no); const from = Math.max(0, Math.min(at - 3, counts.length - 6));
  const line: LineStop[] = counts.slice(from, from + 6).map((x) => ({ key: x.id, label: `Session ${x.cycle_no}`, sub: dayMonth(x.starts_at), state: x.id === s.id && live ? (x.is_late ? 'late' : 'here') : gone(x) ? (x.id === s.id ? 'late' : 'skip') : x.status === 'done' ? 'done' : 'next', gap: null }));
  const inChair = s.started_at && s.ended_at ? Math.round((Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60_000) : null; const done = all.filter((x) => x.status === 'done').length;

  return (
    <div>
      <RoomBack {...(mayOpen('/daycare', has) ? { href: `/daycare?date=${dayOf(s.starts_at)}`, label: 'Day-care' } : { href: '/', label: 'My work' })} />
      <RoomHead who={{ id: s.person_id, name: s.full_name, h1: s.health1_id, age: by.age, sex: by.sex, language: by.language, mobile: by.phone }} chart={mayOpen('/people/x', has)} here={by.here} line={line} lineLabel="The course"
        what={<><span data-keep-words>{s.purpose}</span>{s.cycles_total > 1 ? <>, <span>session</span> <span data-keep-words>{s.cycle_no} / {s.cycles_total}</span></> : null}</>} under={[plain(s.consultant_name)]} chips={<Chip tone={toneOf(s)}><span>{word(s)}</span></Chip>}
        stats={<><Stat label="Day" value={<DayWords day={s.starts_at} />} sub={<span data-keep-words>{clock(s.starts_at)} - {clock(s.ends_at)}</span>} /><Stat label="Chair" value={<span data-keep-words>{s.chair_name}</span>} />
          {inChair ? <Stat label="In the chair" value={<span>{lasts(inChair)}</span>} /> : <Stat label="Planned" value={<span>{lasts((Date.parse(s.ends_at) - Date.parse(s.starts_at)) / 60_000)}</span>} />}{s.cycles_total > 1 ? <Stat label="Course" value={<span data-keep-words>{done} / {s.cycles_total}</span>} sub={<span>done</span>} /> : null}</>} />

      <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_348px]">
        <div className="min-w-0 space-y-3 max-xl:order-2">
          {s.note ? <Panel><PanelHead title="Note" /><p className="whitespace-pre-line break-words px-3 py-2.5 text-grid" data-keep-words>{s.note}</p></Panel> : null}
          <Panel className="overflow-hidden"><PanelHead title={s.cycles_total > 1 ? 'The whole course' : 'This session'} note={s.cycles_total > 1 ? <><span data-keep-words>{done}</span> <span>of</span> <span data-keep-words>{s.cycles_total}</span> <span>done</span></> : undefined} />
            <ul className="divide-y divide-line text-grid">{all.map((x) => { const real = x.started_at && x.ended_at ? Math.round((Date.parse(x.ended_at) - Date.parse(x.started_at)) / 60_000) : null; const row = (
              <><span className="w-6 shrink-0 text-right tabular-nums text-slate-600" data-keep-words>{x.cycle_no}</span><span className="w-[136px] shrink-0 font-medium tabular-nums" data-keep-words>{dayMonth(x.starts_at)}, {clock(x.starts_at)}</span><span className="hidden min-w-0 flex-1 truncate text-slate-700 sm:block" data-keep-words>{[x.chair_name, plain(x.consultant_name)].filter(Boolean).join(', ')}</span>
                <span className="hidden w-36 shrink-0 text-slate-600 md:block">{real ? <><span>in the chair</span> <span>{lasts(real)}</span></> : null}</span><span className="ml-auto w-32 shrink-0 text-right"><Chip tone={toneOf(x)}><span>{word(x)}</span></Chip></span></>);
              return <li key={x.id}>{x.id === s.id ? <span aria-current="true" className="flex items-center gap-3 bg-teal-50 px-3 py-2">{row}</span> : <Link href={`/daycare/${x.id}`} className={cx('flex items-center gap-3 px-3 py-2 hover:bg-slate-50', gone(x) && 'text-slate-600')}>{row}</Link>}</li>; })}</ul></Panel>
        </div>
        <div className="min-w-0 space-y-3 max-xl:order-1">
          {live ? <StepAside id={`daycare:${s.id}`} /> : task ? <StepAside id={`task:${task.id}`} /> : again ? <><NothingNow /><StepLink href={`/daycare/${again.id}`} quiet>Open the new day</StepLink></>
            : gone(s) && can && s.cycles_total > 1 ? <><NothingNow /><StepLink href={`/daycare/new?person=${s.person_id}&again=${s.id}`} quiet>Book this session again</StepLink></> : <NothingNow />}
          {s.status === 'no_show' && can && !again && daysFrom(s.starts_at) === 0 ? <CameAfterAll what="session" id={s.id} /> : null}
          <WhyAside risk={by.risk} reasons={by.reasons} steps={by.steps} person={s.person_id} phone={by.phone} />
        </div>
      </div>
    </div>
  );
}
