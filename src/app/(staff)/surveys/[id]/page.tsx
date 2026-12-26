import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { BrainCircuit, MessageCircle } from 'lucide-react';
import { AlsoOpen } from '@/components/hq/AlsoOpen';
import { RoomBack, RoomHead, Stat } from '@/components/hq/Room';
import { CopyButton } from '@/components/hq/Side';
import { StepAside } from '@/components/hq/StepAside';
import { Troubles } from '@/components/hq/Troubles';
import { btn, Chip, cx, Of, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { waLink } from '@/lib/ai';
import { clock, dayMonth, daysFrom, dueOf, lasts } from '@/lib/due';
import { MOMENT, OUTCOME, reviewAsk, scoreLook, type FeedbackPageData } from '@/lib/feedback';
import { G_CATEGORY, G_STATUS } from '@/lib/grievance';
import { place, plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const When = ({ v }: { v: string }) => <span data-keep-words>{dayMonth(v)}, {clock(v)}</span>;
/** Nights by the calendar of the hospital: in on the 22nd and out on the 26th are four. */
const nights = (from: string, to: string) => daysFrom(dayIn(to)) - daysFrom(dayIn(from)); const dayIn = (v: string) => new Date(Date.parse(v) + 19_800_000).toISOString().slice(0, 10);

/** How long each thing took, beside how long it should take. Late ones stand out. */
function Took({ rows }: { rows: { key: string; name: React.ReactNode; on?: string; took: number; target: number | null }[] }) {
  return (
    <table className="w-full text-grid"><thead><tr className="border-b border-line bg-slate-50 text-left text-xs text-slate-600"><th className="px-3 py-1.5 font-medium">What</th>{rows.some((r) => r.on) ? <th className="px-2 font-medium max-sm:hidden">When</th> : null}<th className="px-2 text-right font-medium">Took</th><th className="px-3 text-right font-medium">Planned</th></tr></thead>
      <tbody className="divide-y divide-line">{rows.map((r) => <tr key={r.key}><td className="px-3 py-1.5 font-medium">{r.name}{r.on ? <span className="block text-xs font-normal text-slate-600 sm:hidden" data-keep-words>{dayMonth(r.on)}, {clock(r.on)}</span> : null}</td>{r.on ? <td className="whitespace-nowrap px-2 text-slate-600 max-sm:hidden" data-keep-words>{dayMonth(r.on)}, {clock(r.on)}</td> : null}<td className={cx('whitespace-nowrap px-2 text-right tabular-nums', r.target && r.took > r.target ? 'font-semibold text-red-700' : '')} data-keep-words>{lasts(r.took)}</td><td className="whitespace-nowrap px-3 text-right tabular-nums text-slate-600" data-keep-words>{r.target ? lasts(r.target) : '–'}</td></tr>)}</tbody></table>
  );
}

/** One piece of feedback: what the patient gave and said, what the stay itself shows, the call when the patient is unhappy, and the review link when happy. */
export default async function SurveyPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff(); if (!uuid.test(params.id) || (!permissions.has('survey.view') && !permissions.has('survey.take'))) notFound();
  const { data } = await createClient().schema('crm').rpc('survey_page', { p_id: params.id }); const d = data as FeedbackPageData | null;
  // A desk that only writes feedback down comes here after saving.
  if (!d) { if (permissions.has('survey.view')) notFound(); return <Panel className="mx-auto mt-6 max-w-md p-5 text-center"><h1 className="text-lg font-semibold">Feedback saved</h1><p className="mt-1 text-head text-slate-700">Thank the patient.</p><Link href="/" className={cx(btn('main', 'md'), 'mt-4')}>My work</Link></Panel>; }
  const { survey: s, person: p, stay, recovery: r } = d; const low = s.score <= 6; const due = r?.status === 'open' ? dueOf(r.due_at) : null; const repeated = s.tags.filter((t) => t.low > 1);
  // The entry this feedback itself led to stands under "What was done".
  const troubles = d.troubles.filter((t) => !t.id || t.id !== r?.grievance?.id);
  const ask = s.review_url && (!low || r?.outcome === 'settled') ? reviewAsk(p.language, s.review_url) : null; const qr = ask && s.review_url ? await QRCode.toString(s.review_url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }) : null;
  return (
    <div>
      <RoomBack href="/surveys" label="Feedback" />
      <RoomHead who={{ id: p.id, name: p.name, h1: p.h1, age: p.age, sex: p.sex, language: p.language, mobile: p.phone, practice: p.practice }} chart={permissions.has('person.view')} here={p.here} what={<><span>Gave</span> <Of a={s.score} b={10} className={low ? 'text-red-700' : ''} /></>} under={[stay?.procedure, place(s.centre), p.city]}
        chips={<>{r?.status === 'open' ? <Chip tone="bad">Waits for a call</Chip> : r?.outcome === 'grievance' ? <Chip tone="warn">In the grievance register</Chip> : r?.outcome === 'not_reached' ? <Chip tone="warn">Could not be reached</Chip> : r ? <Chip tone="good">Called</Chip> : null}{p.tier ? <Chip tone="info"><span data-keep-words>{p.tier}</span></Chip> : null}</>}
        stats={<><Stat label="Asked" value={<span data-keep-words>{dayMonth(s.at)}</span>} sub={<span>{MOMENT[s.moment] ?? s.moment}</span>} /><Stat label="Doctor" value={s.doctor ? <span data-keep-words>{plain(s.doctor)}</span> : '–'} />
          {stay?.from ? <Stat label="Stay" value={<span data-keep-words>{dayMonth(stay.from)}{stay.to ? ` – ${dayMonth(stay.to)}` : ''}</span>} sub={<>{stay.ward ? <span data-keep-words>{stay.ward}</span> : null}{stay.to ? <>{stay.ward ? ', ' : null}{nights(stay.from, stay.to) > 0 ? <><span data-keep-words>{nights(stay.from, stay.to)}</span> <span>{nights(stay.from, stay.to) === 1 ? 'night' : 'nights'}</span></> : <span>the same day</span>}</> : null}</>} /> : null}
          {r ? <Stat label="Call" value={r.closed_at ? <span data-keep-words>{dayMonth(r.closed_at)}</span> : due ? due.tone === 'late' ? <span className="text-red-700"><span data-keep-words>{due.time}</span> <span>late</span></span> : <><span>{due.word}</span> <span data-keep-words>{due.time}</span></> : '–'} sub={r.closed_at ? <span data-keep-words>{r.closed_by ? plain(r.closed_by) : clock(r.closed_at)}</span> : r.tries ? <><span data-keep-words>{r.tries}</span> <span>tried</span></> : <span>not tried yet</span>} /> : null}</>} />
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3">
          <Panel><PanelHead title="What the patient said" note={s.by ? <><span>written down by</span> <span data-keep-words>{plain(s.by)}</span></> : 'on the phone link'} />
            <div className="p-3"><p className="flex flex-wrap items-center gap-1.5"><Chip tone={scoreLook(s.score)}><span className="tabular-nums" data-keep-words>{s.score}</span></Chip>{s.tags.map((t) => <Chip key={t.code}><span>{t.name}</span></Chip>)}</p>
              {s.comment ? <p className="mt-2 whitespace-pre-wrap break-words text-name leading-relaxed" data-keep-words>“{s.comment}”</p> : <p className="mt-2 text-grid text-slate-600">No words were written down.</p>}</div></Panel>
          {d.troubles.length > 0 || (low && repeated.length > 0) ? (
            <section className="rounded-lg border border-ai-200 bg-ai-50 p-3"><h2 className="mb-2 flex items-center gap-1.5 text-head font-semibold text-ai-800"><BrainCircuit className="h-4 w-4 shrink-0" aria-hidden /><span>What the stay shows</span></h2>
              {troubles.length > 0 ? <Troubles rows={troubles} most={8} /> : <p className="text-grid text-slate-700">Nothing late and no complaint was written down during this stay.</p>}
              {low && repeated.length > 0 ? <p className="mt-2.5 border-t border-ai-200 pt-2.5 text-grid">{repeated.map((t) => <span key={t.code} className="block"><b className="font-semibold">{t.name}</b>: <b className="font-semibold tabular-nums" data-keep-words>{t.low}</b> <span>unhappy patients at this hospital in 90 days</span></span>)}</p> : null}</section>) : null}
          {stay && ((stay.left?.steps.length ?? 0) > 0 || stay.requests.length > 0) ? (
            <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
              {(stay.left?.steps.length ?? 0) > 0 ? <Panel><PanelHead title="Going home, step by step" note={stay.left?.fit_at && stay.left.left_at ? <><span>from the doctor’s yes</span>: <span data-keep-words>{lasts((Date.parse(stay.left.left_at) - Date.parse(stay.left.fit_at)) / 60_000)}</span></> : null} /><Took rows={stay.left!.steps.map((x, i) => ({ key: `${i}`, name: <span>{x.name}</span>, took: x.took, target: x.target }))} /></Panel> : null}
              {stay.requests.length > 0 ? <Panel><PanelHead title="Asked for from the bed" /><Took rows={stay.requests.map((x) => ({ key: x.id, name: <><span>{x.name}</span>{x.note ? <span className="block text-xs font-normal text-slate-600" data-keep-words>{x.note}</span> : null}</>, on: x.at, took: x.took, target: x.target }))} /></Panel> : null}
            </div>) : null}
          {r?.status === 'closed' ? (
            <Panel><PanelHead title="What was done" note={<span data-keep-words>{[r.closed_by ? plain(r.closed_by) : null, r.closed_at ? `${dayMonth(r.closed_at)}, ${clock(r.closed_at)}` : null].filter(Boolean).join(', ')}</span>} />
              <div className="space-y-1.5 p-3 text-head"><p className="font-semibold">{OUTCOME[r.outcome ?? 'settled']}</p>{r.note ? <p className="break-words" data-keep-words>“{r.note}”</p> : null}
                {r.grievance ? <Link href={`/grievances/${r.grievance.id}`} className={cx(btn('plain', 'md'), 'mt-1')}><span data-keep-words>{r.grievance.ref}</span><Chip tone={r.grievance.status === 'closed' ? 'none' : 'info'}><span>{G_STATUS[r.grievance.status] ?? r.grievance.status}</span></Chip></Link> : null}</div></Panel>) : null}
          {ask && qr ? (
            <Panel><PanelHead title="Ask for a Google review" note="A happy patient is glad to help" />
              <div className="flex flex-wrap items-start gap-4 p-3"><div className="qr-box w-32 shrink-0 rounded-md border border-line bg-white p-2" role="img" aria-label="Code that opens the review page" dangerouslySetInnerHTML={{ __html: qr }} />
                <div className="min-w-[14rem] flex-1"><p className="rounded-md bg-slate-50 px-3 py-2 text-grid" data-keep-words>{ask}</p><div className="mt-2 flex flex-wrap items-center gap-2">{p.phone ? <a href={waLink(p.phone, ask)} target="_blank" rel="noreferrer" className={btn('main', 'md')}><MessageCircle className="h-4 w-4" aria-hidden /><span>Send on WhatsApp</span></a> : null}<CopyButton text={ask} /></div></div></div></Panel>) : null}
        </div>
        <div className="min-w-0 space-y-3">
          {r?.task && r.mine ? <StepAside id={`task:${r.task}`} /> : r?.status === 'open' ? <Panel className="p-3 text-grid"><p className="font-semibold">The patient waits for a call</p><p className="text-slate-600"><span>{r.desk}</span>{r.staff ? <span data-keep-words>, {plain(r.staff)}</span> : null}{due ? <span className={due.tone === 'late' ? 'font-semibold text-red-700' : ''}>, {due.tone === 'late' ? <><span data-keep-words>{due.time}</span> <span>late</span></> : <><span>{due.word}</span> <span data-keep-words>{due.time}</span></>}</span> : null}</p></Panel> : null}
          {d.before.length > 0 ? <Panel><PanelHead title="Said before" /><ul className="divide-y divide-line">{d.before.map((b) => <li key={b.id}><Link href={b.kind === 'survey' ? `/surveys/${b.id}` : `/grievances/${b.id}`} className="block px-3 py-1.5 text-grid hover:bg-slate-50"><span className="flex justify-between gap-2"><b className="font-medium">{b.kind === 'survey' ? <><span>Gave</span> <Of a={b.score ?? '–'} b={10} /></> : <><span>Grievance</span>: <span>{G_CATEGORY[b.what ?? ''] ?? b.what}</span></>}</b><span className="text-xs text-slate-600" data-keep-words>{dayMonth(b.at)}</span></span>{b.note ? <span className="line-clamp-2 text-xs text-slate-600" data-keep-words>{b.note}</span> : null}</Link></li>)}</ul></Panel> : null}
          <Panel><PanelHead title="Open for this patient" /><div className="px-2 pb-2">{d.open.length > 0 ? <AlsoOpen rows={d.open} person={p.id} /> : <p className="px-1 py-3 text-grid text-slate-600">Nothing is open for this patient.</p>}</div></Panel>
          {stay ? <Link href={`/inpatients/${stay.id}`} className={cx(btn('plain', 'md'), 'w-full')}>Open the stay</Link> : null}
        </div>
      </div>
    </div>
  );
}
