import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { PageHead } from '@/components/line/PageHead';
import { Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { Tabs } from '@/components/line/Tabs';
import { addDays, todayIST } from '@/lib/appointments';
import { dayWord } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { LEAKS, PARTS, PERIODS, share, type LeakLink, type Part } from '@/lib/leaks';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = { person_id: string; name: string; h1: string; age: number | null; sex: string | null; kind: string; id: string; what: string | null; doctor: string | null; on: string; reason: string | null };
type Data = { links: LeakLink[]; doctors: { name: string; total: number; done: number; lost: number; open: number }[] | null; rows: Row[] | null };
const HOW = ['Each bar is everything that began in this period: enquiries, tests a doctor advised, operations advised.', 'Tap a number to see those patients, and why.', 'Start with "not done yet". Those patients can still be helped.'];
const FILL: Record<Part, string> = { done: 'bg-teal-700', open: 'bg-amber-400', lost: 'bg-red-500', elsewhere: 'bg-slate-400' };
const ICON: Record<string, string> = { enquiry: 'leads', appointment: 'appointments', tests: 'tests', surgery: 'surgery', visits: 'opd', calls: 'followups' };

/** Where the hospital loses patients: for each link of the chain, how many went through, were lost and why, or can still be saved. */
export default async function LeaksPage({ searchParams }: { searchParams: { days?: string; link?: string; part?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('leak.view')) notFound();
  const days = PERIODS.some(([d]) => d === searchParams.days) ? searchParams.days! : '30';
  const link = searchParams.link && LEAKS[searchParams.link] ? searchParams.link : null;
  const part = (PARTS as string[]).includes(searchParams.part ?? '') ? (searchParams.part as Part) : 'open';
  const today = todayIST();
  const { data, error } = await createClient().schema('crm').rpc('leaks', { p_from: addDays(today, 1 - Number(days)), p_to: today, p_centre: role?.centre_id ?? getFilters().centre ?? null, p_link: link, p_part: link ? part : null });
  const d = data as Data | null;
  const to = (q: { link?: string | null; part?: Part }) => `/leaks?days=${days}${q.link ? `&link=${q.link}&part=${q.part ?? 'open'}` : ''}`;
  const one = link ? d?.links.find((l) => l.link === link) : null;
  const w = link ? LEAKS[link] : null;

  return (
    <div>
      <PageHead title={w ? w.title : 'Where we lose patients'} back={link ? <Link href={to({})} className="mb-1 inline-flex min-h-11 items-center text-base font-medium text-teal-800">‹ Where we lose patients</Link> : null}
        sub={w && one ? <>{one.total} in the last {days} days</> : 'Of everything advised or asked for, how much was done, and what happened to the rest.'} how={link ? undefined : { id: 'leaks', steps: HOW }}
        action={link ? null : <div className="flex rounded-lg border border-slate-300 p-1" role="group" aria-label="Period">{PERIODS.map(([v, label]) => <Link key={v} href={`/leaks?days=${v}`} aria-current={v === days ? 'true' : undefined} className={`flex min-h-10 items-center rounded-md px-3.5 text-base ${v === days ? 'bg-teal-700 font-semibold text-white' : 'text-slate-700'}`}>{label}</Link>)}</div>} />
      {error || !d ? <Failed /> : link && one && w ? (
        <>
          <Tabs label={w.title} current={part} tabs={PARTS.filter((p) => p !== 'elsewhere' || one.elsewhere > 0).map((p) => ({ key: p, label: w[p], href: to({ link, part: p }), n: one[p] }))} />
          {part !== 'done' && part !== 'open' && one.reasons.length > 0 ? <Reasons reasons={one.reasons} /> : null}
          {d.doctors && d.doctors.length > 1 ? <ByDoctor rows={d.doctors} w={w} /> : null}
          {(d.rows ?? []).length === 0 ? <Empty title="Nobody here" /> : (
            <ul className="mt-4 space-y-2.5">{(d.rows ?? []).map((r) => (
              <Slip key={r.id} stub={<Stub ticket={null} icon={ICON[link]} />} side={<><span className="block text-slate-700">{dayWord(r.on)}</span>{r.reason ? <span className="block text-base font-medium">{r.reason}</span> : null}</>} action={<Go href={`/people/${r.person_id}`} kind={part === 'open' ? 'main' : 'plain'}>Open</Go>}>
                <Who id={r.person_id} name={r.name} age={r.age} sex={r.sex} h1={r.h1} />
                {r.what || r.doctor ? <span className="block break-words text-base text-slate-600" data-keep-words>{[r.what, r.doctor].filter(Boolean).join(', ')}</span> : null}
              </Slip>))}</ul>
          )}
        </>
      ) : (
        <ul className="mt-6 divide-y divide-slate-200 border-y border-slate-200">
          {d.links.map((l) => <LeakBar key={l.link} l={l} href={(p) => to({ link: l.link, part: p })} />)}
        </ul>
      )}
    </div>
  );
}

function LeakBar({ l, href }: { l: LeakLink; href: (p: Part) => string }) {
  const w = LEAKS[l.link];
  if (!w) return null;
  return (
    <li className="py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4"><h2 className="text-lg font-semibold">{w.title}</h2><p className="text-base text-slate-600"><span className="font-bold text-slate-900">{l.total}</span> in all{l.total > 0 ? <>, <span className="font-bold text-slate-900">{share(l.done, l.total)}%</span> <span>{w.done}</span></> : null}</p></div>
      {l.total === 0 ? <p className="mt-1 text-base text-slate-600">None in this period.</p> : (
        <>
          <div className="mt-2.5 flex h-6 gap-0.5 overflow-hidden rounded" aria-hidden>{PARTS.filter((p) => l[p] > 0).map((p) => <span key={p} className={FILL[p]} style={{ flexGrow: l[p], flexBasis: 6 }} />)}</div>
          <ul className="mt-2 flex flex-wrap gap-x-7">
            {PARTS.filter((p) => l[p] > 0).map((p) => (
              <li key={p}><Link href={href(p)} className="inline-flex min-h-11 items-center gap-2 text-base underline-offset-4 hover:underline"><span className={`h-3.5 w-3.5 rounded-sm ${FILL[p]}`} aria-hidden /><span className="text-lg font-bold">{l[p]}</span><span>{w[p]}</span></Link></li>
            ))}
          </ul>
          {l.reasons.length > 0 ? <p className="mt-0.5 text-base text-slate-600"><span>Main reasons:</span> {l.reasons.map((r, i) => <span key={r.name}>{i > 0 ? ', ' : ''}<span>{r.name}</span> ({r.n})</span>)}</p> : null}
        </>
      )}
    </li>
  );
}

function Reasons({ reasons }: { reasons: { name: string; n: number }[] }) {
  const max = Math.max(...reasons.map((r) => r.n));
  return (
    <section className="mt-5 max-w-2xl"><h2 className="text-lg font-semibold">Why</h2>
      <ul className="mt-2 space-y-1.5">{reasons.map((r) => <li key={r.name} className="grid grid-cols-[9rem_1fr_2.5rem] items-center gap-3 text-base sm:grid-cols-[14rem_1fr_2.5rem]"><span>{r.name}</span><span className="h-4 rounded-sm bg-slate-400" style={{ width: `${Math.max(3, (100 * r.n) / max)}%` }} aria-hidden /><span className="text-right font-bold">{r.n}</span></li>)}</ul>
    </section>
  );
}

function ByDoctor({ rows, w }: { rows: { name: string; total: number; done: number; lost: number; open: number }[]; w: { done: string; lost: string; open: string } }) {
  return (
    <details className="mt-4 rounded-lg border border-slate-200 px-4">
      <summary className="flex min-h-12 cursor-pointer items-center text-base font-semibold">By doctor</summary>
      <div className="overflow-x-auto pb-3"><table className="w-full min-w-[34rem] text-left text-base">
        <thead><tr className="border-b border-slate-200 text-sm text-slate-600"><th className="py-2 pr-3 font-medium">Doctor</th><th className="px-3 text-right font-medium">In all</th><th className="px-3 text-right font-medium">{w.done}</th><th className="px-3 text-right font-medium">{w.open}</th><th className="pl-3 text-right font-medium">Lost</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.name} className="border-b border-slate-100 last:border-0"><td className="py-2.5 pr-3" data-keep-words>{r.name}</td><td className="px-3 text-right">{r.total}</td><td className="px-3 text-right">{r.done} <span className="text-slate-500">({share(r.done, r.total)}%)</span></td><td className="px-3 text-right">{r.open}</td><td className="pl-3 text-right">{r.lost}</td></tr>)}</tbody>
      </table></div>
    </details>
  );
}
