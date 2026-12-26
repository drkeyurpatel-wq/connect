import { notFound } from 'next/navigation';
import { AlertTriangle, FlaskConical, HeartPulse, ShieldCheck, Stethoscope } from 'lucide-react';
import { PrintButton } from '@/components/shared/PrintButton';
import Link from '@/components/shared/Link';
import { Bar, Facts } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { SubHead } from '@/components/hq/Table';
import { Chip, cx, Panel } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { todayIST } from '@/lib/appointments';
import { clock, dayMonth, daysFrom, dayWord } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { HO_VIEWS, INSURER_SAY, inView, needsLook, OT_SAY, type Handover, type HandoverRow, type HoView } from '@/lib/handover';
import { plain, sexAge } from '@/lib/line';
import { addressOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { shortTitle } from '@/lib/task-title';

const Item = ({ icon: Icon, bad, children }: { icon: typeof HeartPulse; bad?: boolean; children: React.ReactNode }) => <li className={cx('flex gap-1.5', bad && 'font-medium text-red-700')}><Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /><span className="min-w-0">{children}</span></li>;

/** What the next shift has to do or to watch: the operation, tests, the insurer, other doctors, then the open work with its desk. */
function Waiting({ r }: { r: HandoverRow }) {
  const critical = r.tests.filter((t) => t.critical); const seen = r.tests.filter((t) => t.status === 'reported' && !t.critical); const due = r.tests.filter((t) => t.status !== 'reported'); const names = (l: HandoverRow['tests']) => l.map((t) => t.name).join(', ');
  if (!r.operation && r.tests.length === 0 && r.asked.length === 0 && !r.insurer && r.work.length === 0) return <span className="text-slate-500">Nothing is waiting</span>;
  return (
    <ul className="space-y-0.5 leading-snug">
      {critical.length > 0 ? <Item icon={AlertTriangle} bad><span>Critical report</span>: <span data-keep-words>{names(critical)}</span></Item> : null}
      {r.operation ? <Item icon={HeartPulse}><span className={r.operation.status === 'out' ? '' : 'font-medium'}>{OT_SAY[r.operation.status] ?? 'Operation'}</span> <span data-keep-words>{dayWord(r.operation.at)}, {clock(r.operation.at)}, {r.operation.theatre}</span></Item> : null}
      {seen.length > 0 ? <Item icon={FlaskConical}><span>Report for the doctor</span>: <span data-keep-words>{names(seen)}</span></Item> : null}
      {due.length > 0 ? <Item icon={FlaskConical}><span>Test still to come</span>: <span data-keep-words>{names(due)}</span></Item> : null}
      {r.asked.length > 0 ? <Item icon={Stethoscope}><span>Waiting for the opinion of</span> <span>{r.asked.join(', ')}</span></Item> : null}
      {r.insurer ? <Item icon={ShieldCheck} bad={r.insurer.status === 'refused'}><span>{INSURER_SAY[r.insurer.status]}</span></Item> : null}
      {r.work.slice(0, 4).map((w, i) => <li key={i} className={cx('flex gap-1.5', w.late && 'font-medium text-red-700')}><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden /><span className="min-w-0"><span>{shortTitle(w.title)}</span>{w.desk ? <span className={w.late ? '' : 'text-slate-600'}>, <span>{w.desk}</span></span> : null}{w.late ? <>, <span>late</span></> : null}</span></li>)}
      {r.work.length > 4 ? <li className="text-slate-600"><span>and</span> <span data-keep-words>{r.work.length - 4}</span> <span>more</span></li> : null}
    </ul>
  );
}

/** Shift handover: every patient in bed on one line, to read out or to print when the shift changes. */
export default async function HandoverPage({ searchParams: s }: { searchParams: { ward?: string; show?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('bed.view')) notFound();
  const crm = createClient().schema('crm'); const centre = role?.centre_id ?? getFilters().centre ?? null; const today = todayIST();
  const [{ data, error }, at1] = await Promise.all([crm.rpc('handover', { p_centre: centre }), role?.centre_name || !centre ? null : crm.from('centre').select('name').eq('id', centre).maybeSingle()]); const d = data as Handover | null; const place = role?.centre_name ?? at1?.data?.name ?? 'All hospitals';
  const head = <SubHead back="Patients in bed" backTo="/inpatients" title="Shift handover" note="Read each patient out when the shift changes">{d && d.rows.length > 0 ? <PrintButton label="Print" kind="plain" /> : null}</SubHead>;
  if (error || !d) return <>{head}<Failed /></>;
  const ward = d.wards.some((w) => w.id === s.ward) ? s.ward! : 'all'; const here = ward === 'all' ? d.rows : d.rows.filter((r) => r.ward_id === ward); const show = (HO_VIEWS.find(([k]) => k === s.show)?.[0] ?? 'all') as HoView; const rows = here.filter((r) => inView(r, show, today));
  const at = (x: { ward?: string; show?: string }) => { const w = x.ward ?? ward; const v = x.show ?? show; return addressOf('/inpatients/handover', { ward: w === 'all' ? null : w, show: v === 'all' ? null : v }); }; const count = (v: HoView) => here.filter((r) => inView(r, v, today)).length; const noPlan = here.filter((r) => !r.plan).length; const late = here.reduce((n, r) => n + r.work.filter((w) => w.late).length, 0);
  return (
    <>
      {head}
      <p className="mt-1 hidden text-grid print:block"><span data-keep-words>{[place, d.wards.find((w) => w.id === ward)?.name].filter(Boolean).join(', ')}, {dayMonth(d.at)}, {clock(d.at)}</span>. <span data-keep-words>{rows.length}</span> <span>{rows.length === 1 ? 'patient' : 'patients'}</span></p>
      <div className="print:hidden">
        <Facts items={[{ label: 'In bed', value: <span data-keep-words>{here.length}</span>, note: ward === 'all' ? <><span data-keep-words>{d.wards.length}</span> <span>wards</span></> : <span data-keep-words>{d.wards.find((w) => w.id === ward)?.name}</span> }, { label: 'No plan for today', value: <span data-keep-words>{noPlan}</span>, note: 'the doctor’s plan is missing', tone: noPlan > 0 ? 'bad' : undefined }, { label: 'Late work', value: <span data-keep-words>{late}</span>, note: 'over its target time', tone: late > 0 ? 'bad' : undefined },
          { label: 'Operation ahead', value: <span data-keep-words>{count('ot')}</span>, note: 'booked or in theatre', href: at({ show: 'ot' }), on: show === 'ot' }, { label: 'Going home', value: <span data-keep-words>{count('home')}</span>, note: 'today', href: at({ show: 'home' }), on: show === 'home' }]} />
        <Bar><Seg label="Who" current={show} items={HO_VIEWS.map(([key, label]) => ({ key, label, href: at({ show: key }), n: count(key) }))} />{d.wards.length > 1 ? <Seg label="Wards" current={ward} items={[{ key: 'all', label: 'All wards', href: at({ ward: 'all' }) }, ...d.wards.map((w) => ({ key: w.id, label: w.name, href: at({ ward: w.id }), n: w.n }))]} /> : null}</Bar>
      </div>
      {rows.length === 0 ? <Panel className="mt-3 px-4 py-8 text-center text-grid text-slate-600">{here.length === 0 ? 'Nobody is in bed right now.' : 'No patient fits.'}</Panel> : (
        <Panel className="mt-3 overflow-hidden print:mt-2 print:border-0">
          <div className="hidden grid-cols-[4.5rem_minmax(0,1.15fr)_9rem_minmax(0,1fr)_minmax(0,1.35fr)] gap-x-4 border-b border-line bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 md:grid print:grid"><span>Bed</span><span>Patient</span><span>Stay</span><span>Plan for today</span><span>Waiting, and with whom</span></div>
          <ul className="divide-y divide-line">{rows.map((r) => (
            <li key={r.id} className="grid grid-cols-1 break-inside-avoid gap-x-4 gap-y-1.5 px-3 py-2.5 text-grid md:grid-cols-[4.5rem_minmax(0,1.15fr)_9rem_minmax(0,1fr)_minmax(0,1.35fr)] md:py-2 print:grid-cols-[4.5rem_minmax(0,1.15fr)_9rem_minmax(0,1fr)_minmax(0,1.35fr)]">
              <p className="text-head font-semibold tabular-nums" data-keep-words>{r.bed ?? '–'}</p>
              <div className="min-w-0 leading-snug"><p><Link href={`/inpatients/${r.id}`} className="font-semibold hover:underline" data-keep-words>{plain(r.name)}</Link> <span className="text-slate-600" data-keep-words>{sexAge(r.age, r.sex)}</span></p><p className="text-slate-600" data-keep-words>{[r.what, plain(r.doctor)].filter(Boolean).join(', ')}</p>
                {r.flags.length > 0 || r.emergency ? <p className="mt-0.5 flex flex-wrap gap-1">{r.flags.map((f) => <Chip key={f} tone="bad"><span>{f}</span></Chip>)}{r.emergency ? <Chip tone="warn"><span>Came as an emergency</span></Chip> : null}</p> : null}</div>
              <p className="leading-snug"><span>Day</span> <b className="font-semibold tabular-nums" data-keep-words>{r.day}</b>{r.days ? <span className="text-slate-600"> <span>of</span> <span data-keep-words>{r.days}</span></span> : null}<span className="block">{r.leaving ? <b className="font-semibold text-teal-800">Going home now</b> : !r.goes ? <span className="font-medium text-red-700">No day for going home</span> : daysFrom(r.goes) < 0 ? <span className="font-medium text-red-700"><span>was to go home on</span> <span data-keep-words>{dayMonth(r.goes)}</span></span> : <><span>goes home</span> <span data-keep-words>{dayWord(r.goes)}</span></>}</span></p>
              <p className="min-w-0 whitespace-pre-line break-words leading-snug">{r.plan ? <span data-keep-words>{r.plan}</span> : <span className="font-medium text-red-700">No plan for today</span>}</p>
              <div className="min-w-0"><Waiting r={r} /></div>
            </li>))}</ul>
        </Panel>)}
      {needsLook.length > 0 && show === 'look' && rows.length > 0 ? <p className="mt-2 text-xs text-slate-600 print:hidden">No plan, a flag, a critical report, late work, or no day for going home.</p> : null}
    </>
  );
}
