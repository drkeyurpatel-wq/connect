import { Download } from 'lucide-react';
import { notFound } from 'next/navigation';
import { Find, Pager } from '@/components/hq/List';
import { PeriodBar } from '@/components/hq/PeriodBar';
import { PatientCell, SubHead, Table, type TCol } from '@/components/hq/Table';
import { btn, cx } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { todayIST } from '@/lib/appointments';
import { BEHIND, type BehindData, type BehindRow } from '@/lib/behind';
import { clock, dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { formatRupeesShort } from '@/lib/format';
import { place, plain, sexAge } from '@/lib/line';
import { addressOf, pageOf, textOf } from '@/lib/paged';
import { periodParts, readPeriod } from '@/lib/period';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { TOPIC } from '@/lib/topics';
import { kindHref } from '@/lib/work';

const uuid = (v?: string) => (v && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(v) ? v : null);
type Search = { of?: string; about?: string; by?: string; centre?: string; doctor?: string; theatre?: string; tab?: string; days?: string; from?: string; to?: string; q?: string; page?: string };

/** The patients behind one number of the cockpit or of a report: the same rows the number was counted from. */
export default async function BehindPage({ searchParams: s }: { searchParams: Search }) {
  const { role, permissions, consultantId } = await requireStaff(); const w = BEHIND[s.of ?? '']; const doctor = uuid(s.doctor); if (!w || !(permissions.has('cockpit.view') || (doctor && consultantId === doctor))) notFound();
  const today = todayIST(); const period = readPeriod(s, today); const parts = w.now ? {} : periodParts(period); const page = pageOf(s.page); const q = textOf(s.q); const tab = s.tab && /^[a-z]{2,12}$/.test(s.tab) ? s.tab : null;
  const about = s.of === 'voices' && TOPIC[s.about ?? ''] ? s.about! : null; const by = s.of === 'voices' && ['grievance', 'survey', 'review'].includes(s.by ?? '') ? s.by! : null;
  const picked = role?.centre_id ?? getFilters().centre ?? null; const centre = picked ?? uuid(s.centre); const keep = { of: s.of, centre: picked ? null : centre, doctor, theatre: uuid(s.theatre), tab, about, by };
  const { data, error } = await createClient().schema('crm').rpc('behind', { p: { of: s.of, from: period.from, to: period.to, centre, doctor, theatre: uuid(s.theatre), q, page, about, by } }); const d = data as BehindData | null; const mixed = s.of?.startsWith('complaints') || s.of === 'voices';
  const boss = permissions.has('cockpit.view'); const back: [string, string] = tab === 'huddle' ? ['Daily huddle', '/huddle'] : tab === 'command' ? ['Command centre', '/'] : tab ? ['Reports', addressOf('/reports', { tab, ...periodParts(period) })] : !boss ? ['My numbers', addressOf('/cockpit', periodParts(period))] : ['Cockpit', addressOf('/cockpit', periodParts(period))];
  const cols: TCol<BehindRow>[] = [
    { key: 'who', label: mixed ? 'From' : 'Patient', w: 19, cell: (r) => <PatientCell name={plain(r.name) || 'Name not given'} h1={r.h1 ?? ''} age={sexAge(r.age, r.sex)} /> },
    { key: 'what', label: w.what, w: s.of === 'voices' ? 44 : 30, cell: (r) => <span className="line-clamp-2" data-keep-words title={r.what ?? undefined}>{r.what ?? '–'}</span> },
    { key: 'state', label: w.state, w: s.of === 'voices' ? 15 : 18, cell: (r) => <span className="line-clamp-2">{r.state ?? '–'}</span> },
    ...(doctor || s.of === 'leads' || mixed ? [] : [{ key: 'doctor', label: 'Doctor', w: 15, cell: (r: BehindRow) => <span data-keep-words>{plain(r.doctor) || '–'}</span> }]),
    ...(d?.place ? [] : [{ key: 'place', label: 'Hospital', w: 11, cell: (r: BehindRow) => <span data-keep-words>{place(r.place)}</span> }]),
    { key: 'at', label: w.when, w: 11, cell: (r) => <span className="whitespace-nowrap tabular-nums" data-keep-words>{dayMonth(r.at)}{/T18:30:00/.test(r.at) ? '' : <span className="text-slate-500">, {clock(r.at)}</span>}</span> },
    ...(d?.money ? [{ key: 'money', label: 'Cost', w: 9, right: true, cell: (r: BehindRow) => <span className="tabular-nums" data-keep-words>{r.money ? formatRupeesShort(r.money) : '–'}</span> }] : []),
  ];
  const where = [d?.doctor ? plain(d.doctor) : null, d?.theatre ?? null, d?.place ? place(d.place) : 'all hospitals'].filter(Boolean).join(', ');
  return (
    <div>
      <SubHead back={back[0]} backTo={back[1]} title={about ? `Complaints about ${TOPIC[about].toLowerCase()}` : w.title} note={<span data-keep-words>{d ? `${d.found.toLocaleString('en-IN')} ` : ''}{d ? <span data-words>{d.found === 1 ? w.one : w.many}</span> : null}{d ? ', ' : ''}{where}{w.now ? <>, <span data-words>right now</span></> : `, ${dayMonth(period.from)} – ${dayMonth(period.to)}`}</span>}>
        {w.now ? null : <PeriodBar path="/cockpit/list" period={period} today={today} keep={{ ...keep, q: q || null }} />}
        {permissions.has('export.bulk') ? <a href={addressOf('/cockpit/list/export', { ...keep, ...parts, q: q || null })} className={cx(btn(), 'h-11 md:h-8')}><Download className="h-3.5 w-3.5" aria-hidden /><span>Download</span></a> : null}
      </SubHead>
      <div className="mt-3 flex justify-end"><Find path="/cockpit/list" q={q} label="Name, number or words" keep={{ ...keep, ...parts }} /></div>
      {error || !d ? <div className="mt-3"><Failed /></div> : <>
        <Table rows={d.rows} cols={cols} href={(r) => (r.kind === 'grievance' ? `/grievances/${r.id}` : r.kind === 'review' ? `/marketing/reviews/${r.id}` : kindHref(r.kind, r.id) ?? (r.pid ? `/people/${r.pid}` : null))} none={q ? 'Nobody fits this search.' : 'Nobody in these days.'} />
        <Pager page={d.page} size={d.size} total={d.found} to={(p) => addressOf('/cockpit/list', { ...keep, ...parts, q: q || null, page: p > 1 ? p : null })} /></>}
    </div>
  );
}
