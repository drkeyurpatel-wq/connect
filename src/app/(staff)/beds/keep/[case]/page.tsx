import { notFound } from 'next/navigation';
import { DayWords, RoomBack, RoomHead, Stat, type RoomPerson } from '@/components/hq/Room';
import { Chip, Panel, PanelHead } from '@/components/hq/ui';
import { clock, dayMonth, daysFrom } from '@/lib/due';
import { plain, PAYER } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { KeepDesk, type FreeOne } from './KeepDesk';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Soon = FreeOne & { on: string; leaving: boolean };
type Keep = { id: string; what: string | null; doctor: string | null; planned: string | null; room: string | null; closed: boolean; practice: boolean; days: number | null; payer: string | null; head: Omit<RoomPerson, 'mobile'>; operation: { at: string; theatre: string } | null; kept: { id: string; code: string; ward: string } | null; beds: FreeOne[]; soon: Soon[]; same_day: { n: number; same: number; kept: number } | null };

/** Keeps a free bed for one patient who is coming in: the beds of the room the family asked for first, and what becomes free before that day. */
export default async function KeepBedPage({ params }: { params: { case: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('bed.manage') || !uuid.test(params.case)) notFound();
  const { data } = await createClient().schema('crm').rpc('bed_keep_page', { p_case: params.case });
  const c = data as Keep | null;
  if (!c) notFound();
  const fits = (b: FreeOne) => b.room.toLowerCase() === (c.room ?? '').toLowerCase(); const soon = c.soon.filter((b) => b.id !== c.kept?.id); const day = c.same_day;
  return (
    <div>
      <RoomBack href="/beds" label="Beds" />
      <RoomHead who={{ ...c.head, mobile: null, practice: c.practice }} what={<span data-keep-words>{c.what ?? 'Admission'}</span>} under={[plain(c.doctor)]} chart={permissions.has('person.view')} chips={c.kept ? <Chip tone="good"><span>Bed kept</span> <span data-keep-words>{c.kept.code}, {c.kept.ward}</span></Chip> : null}
        stats={<><Stat label="Comes in" value={c.planned ? <DayWords day={c.planned} /> : <span className="text-red-700">No date</span>} /><Stat label="Room asked for" value={c.room ? <span>{c.room}</span> : <span>Not said</span>} />{c.days ? <Stat label="Stays" value={<><span data-keep-words>{c.days}</span> <span>{c.days === 1 ? 'day' : 'days'}</span></>} /> : null}{c.operation ? <Stat label="Operation" value={<DayWords day={c.operation.at} />} sub={<span data-keep-words>{clock(c.operation.at)}, {c.operation.theatre}</span>} /> : null}{c.payer ? <Stat label="Who pays" value={<span>{PAYER[c.payer] ?? c.payer}</span>} /> : null}</>} />
      {c.closed || !c.planned ? <Panel className="mt-3 border-amber-300 bg-amber-50 p-4 text-head text-amber-950">{c.closed ? 'This patient is no longer waiting for an admission.' : 'A bed is kept once the admission date is fixed.'}</Panel> : (
        <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <KeepDesk caseId={c.id} beds={c.beds} wants={c.room} kept={c.kept?.code ?? null} />
          <div className="space-y-3">
            {day ? <Panel><PanelHead title="Also coming in that day" /><dl className="divide-y divide-line text-grid"><Row k="Patients" v={day.n} /><Row k="Want the same room" v={day.same} tone={day.same + 1 > c.beds.filter(fits).length + soon.filter(fits).length} /><Row k="Have a bed kept" v={day.kept} /></dl></Panel> : null}
            <Panel><PanelHead title="Free before then" note={soon.length > 0 ? <span data-keep-words>{soon.length}</span> : null} />
              {soon.length === 0 ? <p className="px-3 py-4 text-grid text-slate-600">No other patient goes home before that day.</p> : <><ul className="max-h-96 divide-y divide-line overflow-y-auto text-grid" tabIndex={0} aria-label="Free before then">{soon.map((b) => <li key={b.id} className="flex items-center gap-2 px-3 py-1.5"><b className="w-16 shrink-0 font-semibold tabular-nums" data-keep-words>{b.code}</b><span className="min-w-0 flex-1 truncate text-slate-600">{b.room}</span>{fits(b) ? <Chip tone="good"><span>fits</span></Chip> : null}<span className="w-24 shrink-0 text-right">{b.leaving ? <span className="font-medium text-teal-800">going now</span> : daysFrom(b.on) < 0 ? <span className="text-amber-800"><span>was due</span> <span data-keep-words>{dayMonth(b.on)}</span></span> : <DayWords day={b.on} small />}</span></li>)}</ul><p className="border-t border-line px-3 py-2 text-xs text-slate-600">A bed can be kept as soon as it is clean and free.</p></>}</Panel>
          </div>
        </div>)}
    </div>
  );
}
const Row = ({ k, v, tone }: { k: string; v: number; tone?: boolean }) => <div className="flex justify-between gap-3 px-3 py-1.5"><dt className="text-slate-600">{k}</dt><dd className={`font-semibold tabular-nums ${tone ? 'text-red-700' : ''}`} data-keep-words>{v}</dd></div>;
