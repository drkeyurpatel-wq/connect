import { notFound } from 'next/navigation';
import { BrainCircuit } from 'lucide-react';
import { AlsoOpen } from '@/components/hq/AlsoOpen';
import { RoomBack, RoomHead, Stat } from '@/components/hq/Room';
import { btn, Chip, cx, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { CALL_STATUS, LEVEL, scoreTone, type CallPageData } from '@/lib/call-page';
import { clock, dayMonth } from '@/lib/due';
import { formatDuration } from '@/lib/format';
import { place, plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { OverrideForm, Player, RecordingUpload, ScoreBig, ScoreForm } from './CallForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const When = ({ v }: { v: string }) => <span data-keep-words>{dayMonth(v)}, {clock(v)}</span>;

/** One call: who, when and how long, the recording, its score, and what the person at the phone does well or not. */
export default async function CallPage({ params }: { params: { id: string } }) {
  await requireStaff(); if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').rpc('call_page', { p_id: params.id }); const d = data as CallPageData | null; if (!d) notFound();
  const { call: c, agent, next } = d; const person = d.aside?.person ?? null; const score = d.scores.find((s) => s.current) ?? null; const older = d.scores.filter((s) => !s.current); const lines = (card: string | null | undefined, kind: 'criterion' | 'critical') => d.items.filter((i) => i.card === card && i.kind === kind);
  const form = (again: boolean) => <ScoreForm callId={c.id} criteria={lines(d.card, 'criterion')} critical={lines(d.card, 'critical')} again={again} next={next?.id ?? null} />;
  return (
    <div>
      <RoomBack href="/calls" label="Calls" />
      <RoomHead who={{ id: c.person_id ?? '', name: c.name ?? 'Number not on record', h1: c.h1 ?? c.number, age: person?.age ?? null, sex: person?.sex ?? null, language: person?.lang ?? null, mobile: person?.phones[0] ?? null }} chart={Boolean(person)} here={person?.here}
        what={<><span>{c.direction === 'in' ? 'Incoming call' : 'Outgoing call'}</span>, <span className={c.status === 'answered' ? '' : 'text-red-700'}>{CALL_STATUS[c.status] ?? c.status}</span></>} under={[place(c.centre), c.queue]}
        chips={<>{c.waiting ? <Chip tone="bad">Waits for a call back</Chip> : null}{c.returned_by ? <Chip tone="good"><Link href={`/calls/${c.returned_by}`}>Called back</Link></Chip> : null}{c.by_hand ? <Chip>Written down by hand</Chip> : null}{score?.failed ? <Chip tone="bad">Critical mistake</Chip> : null}</>}
        stats={<><Stat label="When" value={<span data-keep-words>{dayMonth(c.at)}</span>} sub={<span data-keep-words>{clock(c.at)}</span>} /><Stat label="Length" value={c.status === 'answered' && c.seconds ? <span data-keep-words>{formatDuration(c.seconds)}</span> : <span className="text-slate-500">None</span>} sub={c.waited ? <><span>waited</span> <span data-keep-words>{formatDuration(c.waited)}</span></> : null} />
          <Stat label="At the phone" value={c.staff ? <span data-keep-words>{plain(c.staff)}</span> : <span className="text-slate-500">{c.agent_ref ? 'Not matched' : 'Nobody'}</span>} sub={!c.staff && c.agent_ref ? <span data-keep-words>{c.agent_ref}</span> : null} /><Stat label="Score" value={score ? <span className={scoreTone(score.final) === 'bad' ? 'text-red-700' : ''} data-keep-words>{score.final}</span> : <span className="text-slate-500">None yet</span>} sub={score ? <span>of 100</span> : null} /></>} />
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-3">
          {c.status === 'answered' ? <Panel><PanelHead title="Recording" /><div className="p-3">{c.recording ? <><Player src={`/calls/${c.id}/recording`} /><p className="mt-1.5 text-xs text-slate-600">Whoever listens is written down, with the time.</p></> : d.can_upload ? <RecordingUpload callId={c.id} centreId={c.centre_id} /> : <p className="text-grid text-slate-600">No recording was added to this call.</p>}</div></Panel> : null}
          {c.note ? <Panel><PanelHead title="What was said" /><p className="whitespace-pre-wrap break-words px-3 py-3 text-head leading-relaxed" data-keep-words>{c.note}</p></Panel> : null}
          {score ? (
            <Panel><PanelHead title="Score" note={<><span>by</span> <span data-keep-words>{score.by ? plain(score.by) : 'the system'}, {dayMonth(score.at)}</span></>} />
              <div className="space-y-2 border-b border-line p-3"><ScoreBig n={score.final} />
                {score.changed_to !== null ? <p className="rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-950"><span>First score</span> <b data-keep-words>{score.total}</b>. <span>Changed by</span> <span data-keep-words>{score.changed_by ? plain(score.changed_by) : ''}{score.changed_at ? `, ${dayMonth(score.changed_at)}` : ''}: {score.changed_why}</span></p> : null}
                {score.critical.length > 0 ? <p className="rounded-md bg-red-50 px-2.5 py-2 text-grid font-medium text-red-900">{score.critical.map((x) => <span key={x} className="block">{lines(score.card, 'critical').find((i) => i.code === x)?.label ?? x}</span>)}</p> : null}
                {score.note ? <p className="text-grid" data-keep-words>“{score.note}”</p> : null}</div>
              <ul className="divide-y divide-line text-grid">{lines(score.card, 'criterion').map((i) => { const m = score.marks[i.code]; return m ? <li key={i.code} className="grid grid-cols-[minmax(0,1fr)_auto_3.5rem] items-baseline gap-x-3 px-3 py-1.5"><span className="font-medium">{i.label}{m.line ? <span className="block font-normal text-slate-600" data-keep-words>“{m.line}”</span> : null}</span><Chip tone={m.level === 'yes' ? 'good' : m.level === 'partly' ? 'warn' : 'bad'}>{LEVEL[m.level]}</Chip><span className="text-right tabular-nums text-slate-600" data-keep-words>{m.points} / {m.weight}</span></li> : null; })}</ul>
              {d.can_score ? <><details className="border-t border-line"><summary className="flex min-h-11 cursor-pointer items-center px-3 text-grid font-medium text-teal-800 xl:min-h-9">Change the score</summary><OverrideForm callId={c.id} scoreId={score.id} /></details><details className="border-t border-line"><summary className="flex min-h-11 cursor-pointer items-center px-3 text-grid font-medium text-teal-800 xl:min-h-9">Listen and score again</summary>{form(true)}</details></> : null}
              {older.length > 0 ? <p className="border-t border-line px-3 py-2 text-xs text-slate-600"><span>Earlier scores</span>: <span data-keep-words>{older.map((s) => `${s.final} (${dayMonth(s.at)})`).join(', ')}</span></p> : null}</Panel>
          ) : d.can_score ? <Panel><PanelHead title="Score this call" note="Mark every line while you listen" />{form(false)}</Panel>
            : c.status === 'answered' ? <Panel className="p-3 text-grid text-slate-600">{d.own ? 'This is your own call. Somebody else scores it.' : 'Nobody has scored this call yet.'}</Panel> : null}
        </div>
        <div className="min-w-0 space-y-3">
          {agent && c.staff ? (
            <Panel><PanelHead title={d.own ? 'Your calls' : 'This person'} note="last 30 days" /><dl className="grid grid-cols-3 gap-x-4 p-3 text-grid"><div><dt className="text-xs text-slate-600">Calls</dt><dd className="text-name font-semibold tabular-nums" data-keep-words>{agent.calls}</dd></div><div><dt className="text-xs text-slate-600">Scored</dt><dd className="text-name font-semibold tabular-nums" data-keep-words>{agent.heard}</dd></div><div><dt className="text-xs text-slate-600">Average</dt><dd className="text-name font-semibold tabular-nums" data-keep-words>{agent.average ?? '–'}</dd></div></dl>
              {agent.critical > 0 || agent.weak ? <div className="space-y-1 border-t border-line px-3 py-2 text-grid">{agent.critical > 0 ? <p className="font-medium text-red-700"><span>Critical mistakes</span>: <span data-keep-words>{agent.critical}</span></p> : null}{agent.weak ? <p><span className="text-slate-600">Loses most points on</span> <b className="font-medium">{agent.weak}</b></p> : null}</div> : null}</Panel>) : null}
          {next ? (
            <section className="rounded-lg border border-ai-200 bg-ai-50 p-3 text-grid"><h2 className="flex items-center gap-1.5 text-head font-semibold text-ai-800"><BrainCircuit className="h-4 w-4 shrink-0" aria-hidden /><span>Listen to this one next</span></h2>
              <p className="mt-1"><b className="font-semibold" data-keep-words>{plain(next.staff)}</b>: <span data-keep-words>{next.heard}</span> <span>of</span> <span data-keep-words>{next.calls}</span> <span>calls scored in 30 days</span></p><p className="text-xs text-slate-600"><When v={next.at} />{next.seconds ? <span data-keep-words>, {formatDuration(next.seconds)}</span> : null}{next.recording ? null : <>, <span>no recording</span></>}</p>
              <Link href={`/calls/${next.id}`} className={cx(btn(), 'mt-2')}>Open this call</Link></section>) : null}
          {person ? <Panel><PanelHead title="Open for this patient" /><div className="px-2 pb-2">{(d.aside?.open ?? []).length > 0 ? <AlsoOpen rows={d.aside!.open} person={person.id} /> : <p className="px-1 py-3 text-grid text-slate-600">Nothing is open for this patient.</p>}</div></Panel> : null}
          {c.lead_id ? <Link href={`/leads/${c.lead_id}`} className={cx(btn('plain', 'md'), 'w-full')}>Open the enquiry</Link> : null}
        </div>
      </div>
    </div>
  );
}
