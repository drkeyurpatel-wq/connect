'use client';

import { useEffect, useState } from 'react';
import { useFormState } from 'react-dom';
import { BrainCircuit, Check } from 'lucide-react';
import Link from '@/components/shared/Link';
import { Problem, Save } from '@/components/line/pick';
import { AlsoOpen } from '@/components/hq/AlsoOpen';
import { RoomBack, RoomHead, Stat, Until } from '@/components/hq/Room';
import { Field, field, Pills } from '@/components/hq/step-parts';
import { Troubles } from '@/components/hq/Troubles';
import { useNow } from '@/components/hq/live';
import { btn, Chip, cx, Panel, PanelHead } from '@/components/hq/ui';
import { clock, dayMonth } from '@/lib/due';
import { G_CATEGORY, G_CHANNEL, G_RELATION, G_SATISFIED, G_SEVERITY, G_STATUS, grievanceWay, severityChip, type GrievancePageData } from '@/lib/grievance';
import { place, plain } from '@/lib/line';
import { grievanceStep, type GState } from './actions';
import { area, Before } from './GrievanceForms';

const At = ({ v }: { v: string }) => <span data-keep-words>{dayMonth(v)}, {clock(v)}</span>;
/** How long there still is: days while it is far, hours on the last day. */
const Left = ({ at, now }: { at: string; now: number }) => { const days = Math.floor((Date.parse(at) - now) / 86_400_000); return days >= 1 ? <span><span>in</span> <span data-keep-words>{days}</span> <span>{days === 1 ? 'day' : 'days'}</span></span> : <Until due={at} now={now} />; };
/** Yes, no, or not known: as buttons, with the answer sent along in the form. */
function Pick({ name, label, options, start = '' }: { name: string; label: string; options: Record<string, string>; start?: string }) { const [v, set] = useState(start); return <div><Pills label={label} options={options} value={v} onPick={set} /><input type="hidden" hidden name={name} value={v} /></div>; }

/** One grievance on one screen: what was said, what we found and did, who has it, and what was found when the same kind came up before. */
export function GrievanceRoom({ d }: { d: GrievancePageData }) {
  const { g } = d; const now = useNow(d.at, 30); const [state, action] = useFormState<GState, FormData>(grievanceStep, {}); const active = g.status === 'acknowledged' || g.status === 'investigating'; const serious = g.severity !== 'minor'; const p = d.person;
  useEffect(() => { if (state.saved) window.dispatchEvent(new Event('h1:changed')); }, [state]);
  const late = (g.status === 'open' && g.ack_due && Date.parse(g.ack_due) < now) || (active && g.target_at && Date.parse(g.target_at) < now); const others = d.people.filter((x) => x.id !== g.owner_id);
  const keep = <input type="hidden" hidden name="id" value={g.id} />;
  return (
    <div>
      <RoomBack href="/grievances" label="Grievance register" />
      <RoomHead who={{ id: p?.id ?? '', name: p?.name ?? g.who ?? '', h1: p?.h1 ?? null, age: p?.age ?? null, sex: p?.sex ?? null, language: p?.language ?? null, mobile: g.phone, practice: p?.practice }} chart={Boolean(p)} here={p?.here}
        what={<><span>{G_CATEGORY[g.category] ?? g.category}</span> <span className="font-normal text-slate-600" data-keep-words>{g.ref}</span></>} under={[g.who && p ? g.who : null, place(g.centre), p?.city]}
        chips={<><Chip tone={severityChip(g.severity)}>{G_SEVERITY[g.severity]}</Chip>{late ? <Chip tone="bad">Late</Chip> : null}<Chip tone={g.status === 'closed' ? 'good' : 'none'}>{G_STATUS[g.status]}</Chip>{p?.tier ? <Chip tone="info"><span data-keep-words>{p.tier}</span></Chip> : null}{!p && g.relation ? <Chip>{G_RELATION[g.relation] ?? g.relation}</Chip> : null}</>}
        stats={<><Stat label="Received" value={<span data-keep-words>{dayMonth(g.received_at)}</span>} sub={<><span data-keep-words>{clock(g.received_at)}</span>, <span>{G_CHANNEL[g.channel]}</span></>} />
          <Stat label="Acknowledged" value={g.ack_at ? <span data-keep-words>{dayMonth(g.ack_at)}</span> : <span className={late ? 'text-red-700' : ''}>Not yet</span>} sub={g.ack_at ? <span data-keep-words>{clock(g.ack_at)}{g.ack_by ? `, ${plain(g.ack_by)}` : ''}</span> : g.ack_due ? <Until due={g.ack_due} now={now} /> : null} />
          <Stat label={g.resolved_at ? 'Resolved' : 'Resolve by'} value={g.resolved_at ?? g.target_at ? <span data-keep-words>{dayMonth((g.resolved_at ?? g.target_at)!)}</span> : <span className="text-slate-500">Not set</span>} sub={g.resolved_at ? <span data-keep-words>{clock(g.resolved_at)}{g.resolved_by ? `, ${plain(g.resolved_by)}` : ''}</span> : g.target_at ? <Left at={g.target_at} now={now} /> : null} />
          <Stat label="With" value={g.owner ? <span data-keep-words>{plain(g.owner)}</span> : <span className="text-slate-500">Nobody yet</span>} /></>}
        line={grievanceWay(g, now)} />
      {state.saved ? <p role="status" className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-grid font-medium"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-white" aria-hidden><Check className="h-3 w-3" strokeWidth={3} /></span>{state.saved}</p> : null}
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-3">
          <Panel><PanelHead title="What was said" /><p className="whitespace-pre-wrap break-words px-3 py-3 text-head leading-relaxed" data-keep-words>{g.detail}</p>
            <p className="border-t border-line px-3 py-2 text-xs text-slate-600"><span>Written down by</span> <span data-keep-words>{g.received_by ? plain(g.received_by) : '–'}</span>{g.stay ? <>, <Link href={`/inpatients/${g.stay}`} className="font-medium text-teal-800 hover:underline">during this stay</Link></> : null}</p></Panel>
          {active && d.manage && !g.ward ? (
            <form action={action}>{keep}
              <Panel><PanelHead title="What we found, and what was done" note={serious ? 'The cause and what was done are needed' : null} />
                <div className="grid gap-3 p-3 md:grid-cols-3">
                  <Field label="Why did it happen?"><textarea name="root_cause" defaultValue={g.cause ?? ''} rows={3} maxLength={2000} placeholder="The cause, not the person" className={area} /></Field>
                  <Field label="What was done for them?"><textarea name="corrective_action" defaultValue={g.fix ?? ''} rows={3} maxLength={2000} className={area} /></Field>
                  <Field label="What stops it from happening again?"><textarea name="preventive_action" defaultValue={g.prevent ?? ''} rows={3} maxLength={2000} className={area} /></Field></div>
                <div className="space-y-3 border-t border-line p-3"><Field label="How was it resolved?"><textarea name="resolution_note" rows={2} maxLength={2000} className={area} /></Field>
                  <div className="flex flex-wrap gap-x-8 gap-y-3"><Pick name="complainant_informed" label="Were they told the outcome?" options={{ yes: 'Yes', no: 'No' }} /><Pick name="complainant_satisfied" label="Are they satisfied?" options={{ yes: 'Yes', no: 'No', not_known: 'Not known' }} start="not_known" /></div></div>
                <div className="flex flex-wrap items-center gap-2 border-t border-line p-3"><Problem error={state.error} /><Save name="step" value="resolve">Resolved</Save><Save name="step" value="investigate" kind="plain">Save for now</Save><span className="text-xs text-slate-600">{serious ? 'The unit head or the Medical Director reviews it and closes it.' : 'It is closed with that.'}</span></div></Panel>
            </form>
          ) : g.cause || g.fix || g.prevent || g.outcome ? (
            <Panel><PanelHead title="What we found, and what was done" /><dl className="divide-y divide-line text-grid">{([['Why it happened', g.cause], ['What was done for them', g.fix], ['What stops it from happening again', g.prevent], ['How it was resolved', g.outcome]] as const).filter(([, v]) => v).map(([l, v]) => <div key={l} className="grid grid-cols-1 gap-x-4 px-3 py-2 sm:grid-cols-[13rem_minmax(0,1fr)]"><dt className="text-slate-600">{l}</dt><dd className="whitespace-pre-wrap break-words font-medium" data-keep-words>{v}</dd></div>)}
              {g.informed !== null && g.resolved_at ? <div className="grid grid-cols-1 gap-x-4 px-3 py-2 sm:grid-cols-[13rem_minmax(0,1fr)]"><dt className="text-slate-600">Told the outcome</dt><dd className="font-medium"><span>{g.informed ? 'Yes' : 'No'}</span>, <span>{G_SATISFIED[g.satisfied ?? 'not_known']}</span></dd></div> : null}</dl></Panel>
          ) : null}
          {d.before.length > 0 || (p && d.open.length > 0) ? <div className={cx('grid items-start gap-3', d.before.length > 0 && p && d.open.length > 0 && 'md:grid-cols-2')}>
            {d.before.length > 0 ? <Panel><PanelHead title="Said before" note={<span data-keep-words>{d.before.length}</span>} /><Before rows={d.before} /></Panel> : null}
            {p && d.open.length > 0 ? <Panel><PanelHead title="Open for this patient" /><div className="px-2 pb-2"><AlsoOpen rows={d.open} person={p.id} /></div></Panel> : null}</div> : null}
        </div>
        <div className="min-w-0 space-y-3">
          {g.status === 'open' && d.manage ? (
            <Panel><PanelHead title="Tell them who looks into it" /><form action={action} className="space-y-3 p-3">{keep}<input type="hidden" hidden name="step" value="acknowledge" />
              <p className="text-grid text-slate-700">Call or meet them, say sorry for the trouble, and say by when they hear from us.</p>
              <Pick name="severity" label="How serious is it?" options={G_SEVERITY} start={g.severity} />
              <Field label="Who looks into it?"><select name="owner_staff_id" defaultValue="" className={field} data-keep-words><option value="" data-words>Me</option>{d.people.filter((x) => x.id !== d.me).map((x) => <option key={x.id} value={x.id}>{plain(x.name)}, {x.roles}</option>)}</select></Field>
              <Problem error={state.error} /><Save wide>They know who has it</Save></form></Panel>) : null}
          {g.ward && (active || g.status === 'open') ? <Panel className="space-y-2 p-3 text-grid"><p className="font-semibold">Raised on the ward</p><p className="text-slate-700">It is closed on the patient’s stay, and then here by itself.</p>{g.stay ? <Link href={`/inpatients/${g.stay}`} className={cx(btn('main', 'md'), 'w-full')}>Open the stay</Link> : null}</Panel> : null}
          {g.status === 'resolved' ? d.close ? (
            <Panel><PanelHead title="Review" /><form action={action} className="space-y-3 p-3">{keep}
              <p className="text-grid text-slate-700">Is the cause right, does the plan stop it, and were they told?</p>
              <Field label="Note"><textarea name="review_note" rows={2} maxLength={2000} className={area} /></Field><Problem error={state.error} />
              <div className="flex flex-wrap gap-2"><Save name="step" value="close">Close it</Save><Save name="step" value="reopen" kind="plain">Open it again</Save></div><p className="text-xs text-slate-600">To open it again, write why.</p></form></Panel>
          ) : <Panel className="p-3 text-grid"><p className="font-semibold">Waits for the review</p><p className="text-slate-700">The unit head or the Medical Director reviews it and closes it.</p></Panel> : null}
          {g.status === 'closed' ? <Panel><div className="p-3 text-grid"><p className="flex items-center gap-2 font-semibold"><span className="grid h-5 w-5 place-items-center rounded-full bg-brand text-white" aria-hidden><Check className="h-3 w-3" strokeWidth={3} /></span>Closed</p>{g.reviewed_at ? <p className="mt-0.5 text-slate-600"><At v={g.reviewed_at} />{g.reviewed_by ? <span data-keep-words>, {plain(g.reviewed_by)}</span> : null}</p> : null}{g.review_note ? <p className="mt-1" data-keep-words>{g.review_note}</p> : null}</div>
            {d.close ? <details className="border-t border-line"><summary className="flex min-h-11 cursor-pointer items-center px-3 text-grid font-medium text-teal-800 xl:min-h-9">Open it again</summary><form action={action} className="space-y-3 px-3 pb-3">{keep}<input type="hidden" hidden name="step" value="reopen" /><Field label="Why?"><textarea name="review_note" required minLength={3} rows={2} maxLength={2000} className={area} /></Field><Problem error={state.error} /><Save kind="plain">Open it again</Save></form></details> : null}</Panel> : null}
          {active && d.manage && !g.ward && others.length > 0 ? <Panel><details><summary className="flex min-h-11 cursor-pointer items-center px-3 text-grid font-medium text-teal-800 xl:min-h-9">Give it to somebody else</summary><form action={action} className="space-y-3 px-3 pb-3">{keep}<input type="hidden" hidden name="step" value="assign" />
            <Field label="To whom?"><select name="owner_staff_id" required defaultValue="" className={field} data-keep-words><option value="" disabled data-words>Pick a person</option>{others.map((x) => <option key={x.id} value={x.id}>{plain(x.name)}, {x.roles}</option>)}</select></Field><Save kind="plain">Give it to them</Save></form></details></Panel> : null}
          {(d.troubles ?? []).length > 0 ? <section className="rounded-lg border border-ai-200 bg-ai-50 p-3"><h2 className="mb-2 flex items-center gap-1.5 text-head font-semibold text-ai-800"><BrainCircuit className="h-4 w-4 shrink-0" aria-hidden /><span>What the stay shows</span></h2><Troubles rows={(d.troubles ?? []).filter((t) => t.id !== g.id)} /></section> : null}
          {d.same.n > 1 || d.same.found.length > 0 ? (
            <section className="rounded-lg border border-ai-200 bg-ai-50 p-3 text-grid"><h2 className="flex items-center gap-1.5 text-head font-semibold text-ai-800"><BrainCircuit className="h-4 w-4 shrink-0" aria-hidden /><span>The same kind at this hospital</span></h2>
              <p className="mt-1"><b className="font-semibold" data-keep-words>{d.same.n}</b> <span>in the last 90 days</span>{d.same.open > 0 ? <>, <Link href={`/grievances?category=${g.category}`} className="font-medium text-teal-800 hover:underline"><span data-keep-words>{d.same.open}</span> <span>more open now</span></Link></> : null}</p>
              {d.same.found.length > 0 ? <><p className="mt-2 text-xs font-medium text-slate-600">What was found the last times</p><ul className="mt-1 space-y-1.5">{d.same.found.map((f) => <li key={f.id}><Link href={`/grievances/${f.id}`} className="block rounded-md border border-ai-200 bg-white px-2 py-1.5 hover:border-ai-600"><span className="line-clamp-2" data-keep-words>{f.cause}</span><span className="block text-xs text-slate-600" data-keep-words>{dayMonth(f.at)}, {f.ref}</span></Link></li>)}</ul></> : null}</section>) : null}
        </div>
      </div>
    </div>
  );
}
