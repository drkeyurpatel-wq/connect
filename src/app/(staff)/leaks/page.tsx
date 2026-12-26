import { Download, Sparkles, X } from 'lucide-react';
import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { ByPanel, EndBar, FILL, n, rupees, Weeks } from '@/components/hq/Leaks';
import { Bar, Facts, Find, ListHead, Pager } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, SubHead, Table, type TCol } from '@/components/hq/Table';
import { btn, cx, Panel, PanelHead, Risk } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { ICONS } from '@/components/staff/icons';
import { dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { heat, LEAKS, PARTS, PERIODS, share, standsOut, type Detail, type LeakRow, type Out, type Overview, type Part } from '@/lib/leaks';
import { place, plain, sexAge, stageLabel } from '@/lib/line';
import { addressOf, pageOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { kindHref } from '@/lib/work';

type Search = { days?: string; link?: string; part?: string; hospital?: string; doctor?: string; speciality?: string; side?: string; reason?: string; q?: string; page?: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Where patients are lost on the way: each step for every hospital, and down to the doctor, the source, the reason and the patients. */
export default async function LeaksPage({ searchParams: s }: { searchParams: Search }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('leak.view')) notFound();
  const days = PERIODS.some(([d]) => d === s.days) ? s.days! : '30'; const link = s.link && LEAKS[s.link] ? s.link : null; const centre = role?.centre_id ?? getFilters().centre ?? null;
  const id = (v?: string) => (v && uuid.test(v) ? v : null);
  const ask = { days, centre, link, part: (PARTS as string[]).includes(s.part ?? '') ? s.part : 'open', hospital: id(s.hospital), doctor: id(s.doctor), speciality: id(s.speciality), side: s.side?.slice(0, 120) || null, reason: s.reason?.slice(0, 120) || null, q: textOf(s.q), page: pageOf(s.page), size: SIZE };
  const { data, error } = await createClient().schema('crm').rpc('leakage', { p: ask });
  if (error || !data) return <div><ListHead title="Where we lose patients" /><div className="mt-3"><Failed /></div></div>;
  return link ? <OneStep d={data as Detail} ask={{ ...ask, link }} many={!centre} may={permissions.has('export.bulk')} /> : <Every d={data as Overview} days={days} />;
}

const Period = ({ days, to }: { days: string; to: (days: string) => string }) => <Seg label="Period" current={days} items={PERIODS.map(([key, label]) => ({ key, label, href: to(key) }))} />;

/** Every step of the way, for all hospitals. */
function Every({ d, days }: { d: Overview; days: string }) {
  const to = (link: string, part: Part, hospital?: string) => addressOf('/leaks', { days, link, part, hospital });
  const usual = new Map(d.links.map((l) => [l.link, share(l.lost + l.elsewhere, l.total)])); const top = Math.max(1, ...d.reasons.map((r) => r.n)); const some = d.links.filter((l) => l.total > 0); const out = standsOut(d);
  return (
    <div>
      <ListHead title="Where we lose patients" note={<span>Everything that began from <span data-keep-words>{dayMonth(d.from)}</span> to today, and how it ended. Each number opens its patients.</span>}><Period days={days} to={(v) => addressOf('/leaks', { days: v })} /></ListHead>
      {out.hospitals.length + out.doctors.length > 0 ? (
        <Panel className="mt-3 border-ai-200 bg-ai-50">
          <PanelHead title="What stands out" tone="ai" icon={Sparkles} note="Worked out from our own numbers: who loses clearly more than all together" />
          <div className="grid gap-x-6 px-1 py-1 lg:grid-cols-2">{[out.hospitals, out.doctors].filter((l) => l.length > 0).map((l, i) => <ul key={i}>{l.map((o) => <Outlier key={o.key} o={o} href={addressOf('/leaks', { days, link: o.link, part: 'lost', hospital: o.hospital, doctor: o.doctor })} />)}</ul>)}</div>
        </Panel>
      ) : null}
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Colours">{([['done', 'Done here'], ['open', 'Can still be saved'], ['lost', 'Lost'], ['elsewhere', 'Went elsewhere']] as [Part, string][]).map(([p, label]) => <li key={p} className="flex items-center gap-1.5"><span className={cx('h-2.5 w-2.5 rounded-sm', FILL[p])} aria-hidden /><span>{label}</span></li>)}</ul>

      <Panel className="mt-1.5 overflow-hidden">
        <table className="block w-full border-collapse text-left text-grid lg:table">
          <thead className="hidden lg:table-header-group"><tr className="border-b border-line bg-slate-50 text-xs text-slate-600">{['Step', 'In all', 'How it ended', 'Done here', 'Can still be saved', 'Lost', 'Main reasons', 'Over time'].map((h, i) => <th key={h} className={cx('h-8 px-3 font-medium', [1, 3, 4, 5].includes(i) && 'text-right')}>{h}</th>)}</tr></thead>
          <tbody className="block lg:table-row-group">{d.links.map((l) => {
            const w = LEAKS[l.link]; const Icon = ICONS[w.icon]; const gone = l.lost + l.elsewhere;
            if (l.total === 0) return <tr key={l.link} className="block border-b border-line px-3 py-2.5 last:border-0 lg:table-row lg:p-0"><td className="block font-semibold lg:table-cell lg:h-12 lg:px-3">{w.title}</td><td colSpan={7} className="block text-slate-600 lg:table-cell lg:px-3">None in this period.</td></tr>;
            return (
              <tr key={l.link} className="block border-b border-line px-3 py-3 last:border-0 hover:bg-slate-50 lg:table-row lg:p-0">
                <td className="flex items-center gap-2 lg:table-cell lg:h-14 lg:px-3"><Link href={to(l.link, 'open')} className="inline-flex items-center gap-2 font-semibold hover:underline">{Icon ? <Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden /> : null}<span>{w.title}</span></Link></td>
                <td className="flex justify-between lg:table-cell lg:px-3 lg:text-right"><span className="text-xs text-slate-500 lg:hidden">In all</span><span className="tabular-nums">{n(l.total)}</span></td>
                <td className="block py-1.5 lg:table-cell lg:w-[22%] lg:px-3 lg:py-0"><EndBar of={l} /></td>
                <Num label="Done here" href={to(l.link, 'done')} value={l.done} total={l.total} words={w.done} strong tone="text-teal-800" />
                <Num label="Can still be saved" href={to(l.link, 'open')} value={l.open} total={l.total} words={w.open} money={rupees(l.open_money)} tone={l.open > 0 ? 'text-amber-800' : ''} />
                <Num label="Lost" href={to(l.link, 'lost')} value={gone} total={l.total} words={l.elsewhere > 0 ? `${n(l.elsewhere)} ${w.elsewhere}` : w.lost} money={rupees(l.lost_money)} tone={gone > 0 ? 'text-red-700' : ''} />
                <td className="block pt-1 text-xs text-slate-600 lg:table-cell lg:max-w-[17rem] lg:px-3 lg:py-1.5">{l.reasons.length === 0 ? <span className="hidden lg:inline">–</span> : l.reasons.map((r) => <Link key={r.name} href={`${to(l.link, 'lost')}&reason=${encodeURIComponent(r.name)}`} className="flex justify-between gap-3 hover:underline"><span className="truncate">{r.name}</span><span className="tabular-nums">{n(r.n)}</span></Link>)}</td>
                <td className="hidden lg:table-cell lg:px-3"><Weeks weeks={l.weeks} step={d.step} to={d.to} from={d.from} link={l.link} /></td>
              </tr>);
          })}</tbody>
        </table>
      </Panel>

      <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_24rem]">
        {d.hospitals.length > 1 ? (
          <Panel className="overflow-hidden">
            <PanelHead title="Lost, hospital by hospital" note="Share of patients lost at each step. Red is worse than the network." />
            <div className="overflow-x-auto"><table className="w-full min-w-[38rem] text-left text-grid">
              <thead><tr className="border-b border-line text-xs text-slate-600"><th className="h-8 px-3 font-medium">Hospital</th>{some.map((l) => <th key={l.link} className="px-2 text-right font-medium">{LEAKS[l.link].short}</th>)}{d.money ? <th className="px-3 text-right font-medium">Operations lost</th> : null}</tr></thead>
              <tbody>
                <tr className="border-b border-line bg-slate-50 font-semibold"><td className="h-9 px-3">All hospitals</td>{some.map((l) => <td key={l.link} className="px-2 text-right tabular-nums">{usual.get(l.link)}%</td>)}{d.money ? <td className="px-3 text-right tabular-nums" data-keep-words>{rupees(d.hospitals.reduce((a, h) => a + (h.lost_money ?? 0), 0)) ?? '–'}</td> : null}</tr>
                {d.hospitals.map((h) => (
                  <tr key={h.id} className="border-b border-line last:border-0"><td className="h-10 whitespace-nowrap px-3 font-medium" data-keep-words>{place(h.name)}</td>
                    {some.map((l) => { const c = h.links[l.link]; if (!c || c[0] === 0) return <td key={l.link} className="px-2 text-right text-slate-500">–</td>; const lost = share(c[3], c[0]); const dark = heat(lost, usual.get(l.link) ?? 0);
                      return <td key={l.link} className="p-0.5"><Link href={to(l.link, 'lost', h.id)} title={`${n(c[0])} in all, ${n(c[1])} ${LEAKS[l.link].done}, ${n(c[2])} ${LEAKS[l.link].open}, ${n(c[3])} lost`} className={cx('block rounded px-1.5 py-1.5 text-right tabular-nums hover:ring-1 hover:ring-inset hover:ring-slate-400', dark > 0 && 'font-semibold text-red-900')} style={dark > 0 ? { background: `rgba(220, 38, 38, ${(0.08 + dark * 0.24).toFixed(2)})` } : undefined}>{lost}%</Link></td>; })}
                    {d.money ? <td className="px-3 text-right tabular-nums" data-keep-words>{rupees(h.lost_money) ?? '–'}</td> : null}</tr>))}
              </tbody>
            </table></div>
          </Panel>
        ) : d.surgeons.length > 0 ? (
          <Panel className="overflow-hidden">
            <PanelHead title="Operations advised, doctor by doctor" note="The doctors with the most patients" />
            <div className="overflow-x-auto"><table className="w-full min-w-[34rem] text-left text-grid">
              <thead><tr className="border-b border-line text-xs text-slate-600">{['Doctor', 'Advised', 'How it ended', 'Admitted', 'Still deciding', 'Lost'].map((h, i) => <th key={h} className={cx('h-8 px-3 font-medium', i !== 0 && i !== 2 && 'text-right')}>{h}</th>)}{d.money ? <th className="px-3 text-right font-medium">Operations lost</th> : null}</tr></thead>
              <tbody>{d.surgeons.map((x) => { const go = (part: Part) => addressOf('/leaks', { days, link: 'surgery', part, doctor: x.id }); return (
                <tr key={x.id} className="border-b border-line last:border-0 hover:bg-slate-50"><td className="h-10 px-3 font-medium" data-keep-words><Link href={go('open')} className="hover:underline">{plain(x.name)}</Link></td><td className="px-3 text-right tabular-nums">{n(x.total)}</td><td className="w-[26%] px-3"><EndBar of={{ done: x.done, open: x.open, lost: x.lost, elsewhere: 0 }} /></td>
                  <td className="px-3 text-right"><Link href={go('done')} className="font-medium tabular-nums text-teal-800 hover:underline">{share(x.done, x.total)}%</Link></td><td className="px-3 text-right"><Link href={go('open')} className={cx('tabular-nums hover:underline', x.open > 0 && 'font-medium text-amber-800')}>{n(x.open)}</Link></td>
                  <td className="px-3 text-right"><Link href={go('lost')} className={cx('tabular-nums hover:underline', x.lost > 0 && 'font-medium text-red-700')}>{share(x.lost, x.total)}%</Link></td>{d.money ? <td className="px-3 text-right tabular-nums" data-keep-words>{rupees(x.money) ?? '–'}</td> : null}</tr>); })}</tbody>
            </table></div>
          </Panel>
        ) : null}
        <Panel className={cx('overflow-hidden', d.hospitals.length > 1 || d.surgeons.length > 0 ? '' : 'xl:col-span-2')}>
          <PanelHead title="The biggest reasons" note="All steps together" />
          {d.reasons.length === 0 ? <p className="p-3 text-grid text-slate-600">No reason was written down in this period.</p> : (
            <ul className="py-1">{d.reasons.map((r) => (
              <li key={`${r.link}|${r.name}`}><Link href={`${to(r.link, 'lost')}&reason=${encodeURIComponent(r.name)}`} className="block px-3 py-1.5 text-grid hover:bg-slate-50">
                <span className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate"><span className="font-medium">{r.name}</span> <span className="text-xs text-slate-500">{LEAKS[r.link].short}</span></span><span className="shrink-0 tabular-nums">{r.money ? <span className="mr-2 text-xs text-slate-500" data-keep-words>{rupees(r.money)}</span> : null}<b className="font-semibold">{n(r.n)}</b></span></span>
                <span className="mt-1 block h-1 rounded-full bg-red-600/70" style={{ width: `${Math.max(2, (100 * r.n) / top)}%` }} aria-hidden /></Link></li>))}</ul>)}
        </Panel>
      </div>
    </div>
  );
}

function Outlier({ o, href }: { o: Out; href: string }) {
  return (
    <li><Link href={href} className="block rounded-md px-2 py-1.5 text-grid hover:bg-white"><b className="font-semibold" data-keep-words>{plain(place(o.who))}</b>{o.at ? <span className="text-slate-600" data-keep-words> ({place(o.at)})</span> : null} <span>loses</span> <b className="font-semibold tabular-nums text-red-700">{o.lost}%</b> <span>of {LEAKS[o.link].people}</span>, <span>all together</span> <span className="tabular-nums">{o.usual}%</span>. <span className="text-slate-700">That is <b className="font-semibold tabular-nums">{o.more}</b> more than usual{o.money ? <span data-keep-words>, about {rupees(o.money)}</span> : null}.</span></Link></li>
  );
}

function Num({ label, href, value, total, words, money, strong, tone }: { label: string; href: string; value: number; total: number; words: string; money?: string | null; strong?: boolean; tone?: string }) {
  return (
    <td className="flex items-baseline justify-between gap-4 py-0.5 lg:table-cell lg:px-3 lg:text-right"><span className="text-xs text-slate-500 lg:hidden">{label}</span>
      {value === 0 ? <span className="text-slate-500">–</span> : <Link href={href} title={words} className="inline-block text-right hover:underline"><b className={cx('font-semibold tabular-nums', tone)}>{strong ? `${share(value, total)}%` : n(value)}</b><span className="ml-1.5 text-xs tabular-nums text-slate-500 lg:ml-0 lg:block">{strong ? n(value) : `${share(value, total)}%`}{money ? <span data-keep-words>, {money}</span> : null}</span></Link>}</td>
  );
}

type Ask = { days: string; link: string; part?: string; hospital: string | null; doctor: string | null; speciality: string | null; side: string | null; reason: string | null; q: string; page: number };
/** One step: how it ended, where and with whom, why, and the patients themselves. */
function OneStep({ d, ask, many, may }: { d: Detail; ask: Ask; many: boolean; may: boolean }) {
  const w = LEAKS[ask.link]; const part = ask.part as Part; const to = (over: Partial<Record<keyof Ask, string | number | null>>) => addressOf('/leaks', { days: ask.days, link: ask.link, part, hospital: ask.hospital, doctor: ask.doctor, speciality: ask.speciality, side: ask.side, reason: ask.reason, q: ask.q, page: null, ...over });
  const one = d.one; const word: Record<Part, string> = { done: w.done, open: w.open, lost: w.lost, elsewhere: w.elsewhere }; const money: Record<Part, number | null> = { done: one.done_money, open: one.open_money, lost: one.lost_money, elsewhere: one.elsewhere_money };
  const names = { hospital: d.by.hospital, doctor: d.by.doctor, speciality: d.by.speciality, side: d.by.side } as const; const on = (Object.keys(names) as (keyof typeof names)[]).filter((k) => ask[k]);
  const reasons = d.reasons.filter((r) => part === 'open' || part === 'done' || r.part === part); const top = Math.max(1, ...reasons.map((r) => r.n));
  const cols: TCol<LeakRow>[] = [
    { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={plain(r.name)} h1={r.h1} age={sexAge(r.age, r.sex)} /> },
    { key: 'w', label: ask.link === 'enquiry' ? 'What for' : 'What', cell: (r) => <span><span data-keep-words>{r.what ?? r.side ?? '–'}</span>{r.side && r.what && r.side !== r.what ? <span className="block text-xs text-slate-500">{r.side}</span> : null}</span> },
    ...(ask.link === 'enquiry' ? [] : [{ key: 'd', label: 'Doctor', cell: (r: LeakRow) => <span data-keep-words>{plain(r.doctor) || '–'}{many ? <span className="block text-xs text-slate-500">{place(r.place)}</span> : null}</span> }]),
    ...(ask.link === 'enquiry' && many ? [{ key: 'h', label: 'Hospital', cell: (r: LeakRow) => <span data-keep-words>{place(r.place)}</span> }] : []),
    ...(part === 'open' ? [{ key: 's', label: 'Now', cell: (r: LeakRow) => <span>{r.stop && r.stage ? stageLabel(r.stop, r.stage) : '–'}{r.late ? <span className="block text-xs font-semibold text-red-700">Late</span> : null}</span> }] : []),
    ...(part === 'lost' || part === 'elsewhere' ? [{ key: 'y', label: 'Why', cell: (r: LeakRow) => (r.reason ? <span>{r.reason}</span> : <span className="text-slate-500">Not written down</span>) }] : []),
    ...(['enquiry', 'surgery'].includes(ask.link) ? [{ key: 'a', label: 'With', desk: true, cell: (r: LeakRow) => <span data-keep-words>{plain(r.with) || '–'}</span> }] : []),
    { key: 'o', label: ask.link === 'surgery' ? 'Advised' : ask.link === 'appointment' ? 'On' : ask.link === 'visits' || ask.link === 'calls' ? 'Due' : 'Began', right: true, cell: (r) => <span data-keep-words>{dayMonth(r.on)}</span> },
    ...(d.money && ask.link === 'surgery' ? [{ key: 'm', label: 'Cost', right: true, cell: (r: LeakRow) => <span data-keep-words>{rupees(r.money) ?? '–'}</span> }] : []),
    ...(part === 'open' ? [{ key: 'r', label: 'Risk', right: true, cell: (r: LeakRow) => (r.risk === null ? '–' : <Risk v={r.risk} />) }] : []),
  ];
  return (
    <div>
      <SubHead back="Where we lose patients" backTo={addressOf('/leaks', { days: ask.days })} title={w.title} note={<span><span data-keep-words>{dayMonth(d.from)}</span> <span>until today</span></span>}><Period days={ask.days} to={(v) => to({ days: v })} /></SubHead>
      {on.length > 0 ? <div className="mt-2 flex flex-wrap gap-1.5">{on.map((k) => <Link key={k} href={to({ [k]: null })} className={cx(btn(), 'border-teal-700 bg-teal-50 text-teal-900')}><span data-keep-words>{plain(place(names[k]?.find((x) => x.id === ask[k])?.name ?? ''))}</span><X className="h-3.5 w-3.5" aria-label="Take this filter off" /></Link>)}</div> : null}
      <Facts items={[{ label: 'In all', value: n(one.total) }, ...PARTS.filter((p) => p !== 'elsewhere' || one.elsewhere > 0).map((p) => ({
        label: word[p][0].toUpperCase() + word[p].slice(1), value: n(one[p]), tone: one[p] > 0 && p === 'lost' ? ('bad' as const) : one[p] > 0 && p === 'open' ? ('warn' as const) : undefined, href: to({ part: p, reason: null }), on: p === part,
        note: <span><span className="tabular-nums">{share(one[p], one.total)}%</span>{money[p] ? <span data-keep-words>, {rupees(money[p])}</span> : null}</span> }))]} />
      <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0">
          <Bar>
            {ask.reason ? <Link href={to({ reason: null })} className={cx(btn(), 'border-teal-700 bg-teal-50 text-teal-900')}><span>{ask.reason}</span><X className="h-3.5 w-3.5" aria-label="Take this filter off" /></Link> : part === 'open' && one.open > 0 ? <Link href={w.list} className={btn()}>Open the work list</Link> : null}
            {may && d.found > 0 ? <a href={to({}).replace('/leaks', '/leaks/export')} className={btn('quiet')}><Download className="h-4 w-4" aria-hidden /><span>Download</span></a> : null}
            <Find path="/leaks" q={ask.q} label="Name, Health1 ID or words" keep={{ days: ask.days, link: ask.link, part, hospital: ask.hospital, doctor: ask.doctor, speciality: ask.speciality, side: ask.side, reason: ask.reason }} />
          </Bar>
          <Table rows={d.rows} cols={cols} href={(r) => kindHref(r.kind === 'review' || r.kind === 'referral' ? 'followup' : r.kind, r.id) ?? `/people/${r.pid}`} none={ask.q || ask.reason ? 'Nobody fits this search.' : 'Nobody here.'} />
          <Pager page={ask.page} size={d.size} total={d.found} to={(p) => to({ page: p })} />
        </div>
        <aside className="space-y-3">
          <Panel><PanelHead title="Over time" note={d.step === 1 ? 'day by day' : `every ${d.step} days`} /><div className="p-3"><Weeks weeks={d.weeks} step={d.step} to={d.to} from={d.from} link={ask.link} h={96} wide /></div></Panel>
          {reasons.length > 0 ? (
            <Panel className="overflow-hidden"><PanelHead title="Why" note="when it was lost" /><ul className="py-1">{reasons.map((r) => { const is = ask.reason === r.name; return (
              <li key={r.name}><Link href={to({ reason: is ? null : r.name, part: r.part })} aria-current={is ? 'true' : undefined} className={cx('block px-3 py-1.5 text-grid', is ? 'bg-teal-50 font-semibold' : 'hover:bg-slate-50')}><span className="flex justify-between gap-3"><span className="truncate">{r.name}</span><span className="tabular-nums">{n(r.n)}</span></span><span className="mt-1 block h-1 rounded-full bg-red-600/70" style={{ width: `${Math.max(2, (100 * r.n) / top)}%` }} aria-hidden /></Link></li>); })}</ul></Panel>) : null}
          {many ? <ByPanel title="By hospital" rows={d.by.hospital ?? []} chosen={ask.hospital} to={(v) => to({ hospital: v })} link={ask.link} /> : null}
          <ByPanel title="By doctor" rows={d.by.doctor ?? []} chosen={ask.doctor} to={(v) => to({ doctor: v })} link={ask.link} />
          <ByPanel title={w.side} rows={d.by.side ?? []} chosen={ask.side} to={(v) => to({ side: v })} link={ask.link} />
          <ByPanel title="By speciality" rows={d.by.speciality ?? []} chosen={ask.speciality} to={(v) => to({ speciality: v })} link={ask.link} />
        </aside>
      </div>
    </div>
  );
}
