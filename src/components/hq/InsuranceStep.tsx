'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import Link from '@/components/shared/Link';
import { askForm, bedsToKeep, type AskForm, type BedToKeep } from '@/app/(staff)/queue-actions';
import { clock, dayWord } from '@/lib/due';
import { formatRupees } from '@/lib/format';
import { KIND, OPEN, STATUS, type RequestLong } from '@/lib/insurance';
import { plain } from '@/lib/line';
import { Box, Do, Field, field, Go, Line, Rupees, useElsewhere } from './step-parts';
import type { Facts } from './StepBox';
import { btn, cx } from './ui';

type Said = 'approved' | 'partly_approved' | 'refused' | 'query';
const SAID: [Said, string][] = [['approved', 'Approved'], ['partly_approved', 'Approved a part'], ['query', 'They asked a question'], ['refused', 'Refused']];
const GROUPS: [string, string][] = [['scheme', 'Government schemes'], ['insurer', 'Insurance companies'], ['tpa', 'TPAs'], ['corporate', 'Companies']];

/** A request to an insurer, one step at a time, without leaving the list: sent, what they answered, our answer to their question. */
export function InsuranceStep({ q, onDone }: { q: NonNullable<Facts['insurance']>; onDone: () => void }) {
  const [said, setSaid] = useState<Said | null>(null); const answer = 'min-h-11 xl:min-h-9'; const away = useElsewhere(`/cashless/${q.id}`);
  return (
    <Box title={KIND[q.kind] ?? 'Insurance request'} right={away ? <Link href={`/cashless/${q.id}`} className="text-xs font-medium text-teal-800 underline-offset-4 hover:underline">Open the request</Link> : null}>
      <div className="space-y-0.5"><Line label="Insurer"><span data-keep-words>{q.payer}{q.tpa ? `, ${q.tpa}` : ''}</span></Line>{q.asked ? <Line label="Asked"><span data-keep-words>{formatRupees(q.asked)}</span></Line> : null}{q.given ? <Line label="Approved"><span data-keep-words>{formatRupees(q.given)}</span></Line> : null}{q.ref ? <Line label="Their number"><span data-keep-words>{q.ref}</span></Line> : null}{q.sent_at ? <Line label="Sent"><span data-keep-words>{dayWord(q.sent_at)}, {clock(q.sent_at)}</span></Line> : null}</div>
      {q.query && q.status === 'query' ? <p className="mt-2 rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-950"><span className="font-semibold">The insurer asks</span>: <span data-keep-words>{q.query}</span></p> : null}
      {!q.can ? <p className="mt-2 text-grid text-slate-600"><span>{STATUS[q.status]}</span>. <span>The insurance desk is working on it.</span></p>
        : q.status === 'to_send' ? <Do what="insurance_sent" id={q.id} onDone={onDone} className="mt-2.5 space-y-2.5"><div className="grid grid-cols-2 gap-2"><Rupees label="Amount asked for" value={q.asked} need /><Field label="Their number, if any"><input name="claim_ref" maxLength={80} autoComplete="off" defaultValue={q.ref ?? ''} className={field} /></Field></div><Go>It is sent</Go></Do>
        : q.status === 'query' ? <Do what="insurance_answered" id={q.id} onDone={onDone} className="mt-2.5"><Go>We have answered</Go></Do>
        : q.status !== 'sent' ? null : !said ? (
          <div className="mt-2.5"><p className="text-xs font-medium text-slate-600">What did the insurer answer?</p><div className="mt-1 grid grid-cols-2 gap-1.5">{SAID.map(([k, l]) => <button key={k} type="button" onClick={() => setSaid(k)} className={cx(btn('plain', 'md'), answer)}>{l}</button>)}</div></div>
        ) : (
          <Do key={said} what={said === 'query' ? 'insurance_asks' : 'insurance_said'} id={q.id} onDone={onDone} className="mt-2.5 space-y-2.5">
            {said === 'query' ? null : <input type="hidden" hidden name="step" value={said} />}
            <div className="flex items-center justify-between gap-2 rounded-md border border-brand bg-teal-50 pl-3 pr-1"><span className="py-2 text-head font-semibold text-teal-900">{SAID.find(([k]) => k === said)?.[1]}</span><button type="button" onClick={() => setSaid(null)} className={cx(btn('quiet'), 'h-7')}>Change</button></div>
            {said === 'approved' || said === 'partly_approved' ? <><Rupees label="Amount approved" value={said === 'approved' ? q.asked : null} need /><Field label="Note, if any"><input name="note" maxLength={500} autoComplete="off" className={field} /></Field></>
              : <Field label={said === 'query' ? 'What did they ask?' : 'Why did they refuse?'}><textarea name="note" required maxLength={500} rows={2} className={cx(field, 'h-auto py-2 xl:h-auto')} /></Field>}
            <Go>Save</Go><p className="text-xs text-slate-600">{said === 'query' ? 'Answering it becomes the next step of your desk.' : said === 'refused' ? 'The counsellor tells the patient and asks how to go on.' : 'The counsellor tells the patient. The paper ticks itself.'}</p>
          </Do>)}
    </Box>
  );
}

/** The requests of one patient, on the page of the operation or of the stay: the open one with its step, the earlier ones with their way, and the way to take one back. */
export function Requests({ list, onDone }: { list: RequestLong[]; onDone: () => void }) {
  return <div className="divide-y divide-line overflow-hidden rounded-md border border-line bg-white">{list.map((q) => <Request key={`${q.id}${q.status}`} q={q} onDone={onDone} />)}</div>;
}
function Request({ q, onDone }: { q: RequestLong; onDone: () => void }) {
  const open = OPEN.includes(q.status); const [more, setMore] = useState(false); const [back, setBack] = useState(false);
  const way = ([['Started', q.made_at, q.made_by ? plain(q.made_by) : null], ['Sent to the insurer', q.sent_at, q.ref], ['They asked a question', q.query_at, q.query], ['We answered', q.answered_at, null], [q.status === 'withdrawn' ? 'Taken back' : STATUS[q.status] ?? 'Answered', q.decided_at, q.note]] as [string, string | null, string | null][]).filter(([, at]) => at);
  const dates = (
    <ol className="space-y-1 text-grid">{way.map(([label, at, text]) => <li key={label} className="flex gap-3"><span className="w-28 shrink-0 text-xs leading-5 text-slate-600" data-keep-words>{dayWord(at)}, {clock(at as string)}</span><span className="min-w-0"><span className="font-medium">{label}</span>{text ? <span className="block break-words text-slate-700" data-keep-words>{text}</span> : null}</span></li>)}</ol>);
  if (!open) return (
    <div><button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex min-h-11 w-full flex-wrap items-center gap-x-3 px-3 py-1.5 text-left text-grid hover:bg-slate-50 xl:min-h-9"><span className="min-w-0 flex-1"><span className="font-medium">{KIND[q.kind] ?? q.kind}</span><span data-keep-words>, {q.payer}</span></span><span className={q.status === 'refused' ? 'font-medium text-red-700' : 'text-slate-600'}>{q.status === 'withdrawn' ? 'Taken back' : STATUS[q.status] ?? q.status}</span>{q.given ? <span data-keep-words>{formatRupees(q.given)}{q.asked && q.asked !== q.given ? ` / ${formatRupees(q.asked)}` : ''}</span> : null}<ChevronDown className={cx('h-4 w-4 text-slate-400 transition-transform', more && 'rotate-180')} aria-hidden /></button>
      {more ? <div className="px-3 pb-3 pt-1">{dates}</div> : null}</div>);
  return (
    <div className={cx('[&>div:first-child]:border-b-0', way.length > 1 && 'lg:grid lg:grid-cols-[minmax(0,1fr)_17rem] lg:divide-x lg:divide-line')}><InsuranceStep q={q} onDone={onDone} />
      <div className="space-y-2.5 px-3 pb-3 lg:pt-3">{way.length > 1 ? dates : null}
        {!q.can ? null : back ? <Do what="insurance_back" id={q.id} onDone={onDone} className="space-y-2.5 rounded-md bg-slate-50 p-2.5"><Field label="Why is it taken back?"><input name="note" required maxLength={500} autoComplete="off" className={field} /></Field><div className="flex gap-1.5"><Go wide={false} kind="plain">Take the request back</Go><button type="button" onClick={() => setBack(false)} className={btn('quiet', 'md')}>Keep it</button></div></Do>
          : <button type="button" onClick={() => setBack(true)} className="inline-flex min-h-9 items-center text-xs font-medium text-slate-600 underline underline-offset-4 xl:min-h-0">We do not need it any more</button>}</div></div>);
}

/** Starts a request beside the list: which insurer, through which TPA, how much. */
export function AskInsurer({ caseId, stayId, onDone, onClose }: { caseId: string | null; stayId?: string | null; onDone: () => void; onClose: () => void }) {
  const [d, setD] = useState<AskForm | null | undefined>(undefined);
  useEffect(() => { let on = true; void askForm(caseId, stayId ?? null).then((x) => { if (on) setD(x); }); return () => { on = false; }; }, [caseId, stayId]);
  if (d === undefined) return <div className="mt-2 h-24 animate-pulse rounded-md bg-slate-100" aria-busy="true" />;
  if (!d || d.payers.length === 0) return <p className="mt-2 rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-950">No insurer or scheme is set up yet. An admin adds them in Settings, under Payers.</p>;
  const id = stayId ?? caseId;
  return !id ? null : (
    <Do what="insurance_new" id={id} onDone={onDone} className="mt-2 space-y-2.5 rounded-md bg-slate-50 p-2.5">
      {stayId ? <><input type="hidden" hidden name="at_stay" value="yes" /><Field label="What do we ask for?"><select name="kind" className={field}><option value="enhancement">More approval during the stay</option><option value="final">Final approval for going home</option><option value="preauth">Pre-authorisation</option></select></Field></> : <input type="hidden" hidden name="kind" value="preauth" />}
      <Field label="Insurer or scheme"><select name="payer" required defaultValue={d.payer ?? ''} className={field} data-keep-words><option value="" disabled data-words>Pick one</option>{GROUPS.map(([k, label]) => { const g = d.payers.filter((x) => x.kind === k); return g.length ? <optgroup key={k} label={label}>{g.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup> : null; })}</select></Field>
      <div className="grid grid-cols-2 gap-2"><Field label="Through which TPA?"><select name="tpa" defaultValue="" className={field} data-keep-words><option value="" data-words>No TPA</option>{d.payers.filter((x) => x.kind === 'tpa').map((x) => <option key={x.id} value={x.name}>{x.name}</option>)}</select></Field><Rupees label="Amount to ask for" value={d.amount} /></div>
      <div className="flex gap-1.5"><Go>Start the request</Go><button type="button" onClick={onClose} className={btn('plain', 'md')}>Back</button></div>
    </Do>
  );
}

/** Keeps a bed for a patient who comes in: the kind of room they asked for first. */
export function KeepBed({ caseId, onDone, onClose }: { caseId: string; onDone: () => void; onClose: () => void }) {
  const [d, setD] = useState<{ room: string | null; beds: BedToKeep[] } | null | undefined>(undefined); const [all, setAll] = useState(false);
  useEffect(() => { let on = true; void bedsToKeep(caseId).then((x) => { if (on) setD(x); }); return () => { on = false; }; }, [caseId]);
  if (d === undefined) return <div className="mt-2 h-16 animate-pulse rounded-md bg-slate-100" aria-busy="true" />;
  const same = (b: BedToKeep) => Boolean(d?.room && b.room?.toLowerCase() === d.room.toLowerCase()); const fit = d?.beds.filter(same) ?? []; const rest = d?.beds.filter((b) => !same(b)) ?? []; const show = fit.length > 0 && !all ? fit : [...fit, ...rest];
  if (!d || d.beds.length === 0) return <p className="mt-2 rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-950"><span>No bed is ready now.</span> <Link href="/beds" className="font-medium underline underline-offset-4">Bed board</Link></p>;
  return (
    <Do what="keep_bed" id={caseId} onDone={onDone} className="mt-2 rounded-md bg-slate-50 p-2.5">
      <p className="text-xs text-slate-600">{fit.length > 0 ? <><span>Ready now</span>: <span className="font-medium text-slate-900">{d.room}</span></> : d.room ? <><span>No bed of this kind is ready</span>: <span className="font-medium text-slate-900">{d.room}</span></> : <span>Ready now</span>}</p>
      <div className="mt-1.5 grid grid-cols-4 gap-1.5">{show.slice(0, all ? 60 : 12).map((b, i) => <Go key={b.id} name="bed" value={b.id} kind={i === 0 && same(b) ? 'main' : 'plain'} small><span data-keep-words title={`${b.ward}${b.room ? `, ${b.room}` : ''}`}>{b.code}</span></Go>)}</div>
      <div className="mt-1.5 flex flex-wrap gap-x-3">{!all && d.beds.length > Math.min(show.length, 12) ? <button type="button" onClick={() => setAll(true)} className="min-h-9 text-xs font-medium text-teal-800 underline underline-offset-4"><span>All beds that are ready</span> ({d.beds.length})</button> : null}<button type="button" onClick={onClose} className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-slate-600 underline underline-offset-4">Close<ArrowRight className="hidden" aria-hidden /></button></div>
    </Do>
  );
}
