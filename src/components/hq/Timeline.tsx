'use client';

import { useState } from 'react';
import { BedDouble, CalendarDays, CalendarX2, ClipboardList, DoorOpen, FileText, FlaskConical, HeartPulse, IndianRupee, MessageCircle, MessageSquareWarning, Phone, ShieldCheck, Smile, Stethoscope, UserRoundPlus, UserRoundX, type LucideIcon } from 'lucide-react';
import Link from '@/components/shared/Link';
import { CALL_WORD } from '@/lib/answers';
import { clock, dayMonth } from '@/lib/due';
import { formatRupeesShort } from '@/lib/format';
import { plain } from '@/lib/line';
import type { LogItem } from '@/lib/patient-chart';
import { cx } from './ui';

type Look = { icon: LucideIcon; word: string; /** What stands after the word: a fact, a fixed word, or an amount. */ as?: 'fact' | 'word' | 'money' | 'when' | 'call' | 'bed' };
const KIND: Record<string, Look> = {
  enquiry: { icon: UserRoundPlus, word: 'Enquiry', as: 'word' }, call: { icon: Phone, word: 'Call', as: 'call' }, booked: { icon: CalendarDays, word: 'Visit booked for', as: 'when' }, missed: { icon: CalendarX2, word: 'Did not come to', as: 'fact' }, appt_cancelled: { icon: CalendarX2, word: 'Visit cancelled' },
  visit: { icon: Stethoscope, word: 'OPD visit', as: 'word' }, report: { icon: FlaskConical, word: 'Report ready', as: 'fact' }, test_declined: { icon: FlaskConical, word: 'Does not want', as: 'fact' }, advised: { icon: HeartPulse, word: 'Advised', as: 'fact' }, lost: { icon: UserRoundX, word: 'Did not go ahead', as: 'word' }, cost: { icon: IndianRupee, word: 'Cost told', as: 'money' },
  counselling: { icon: ClipboardList, word: 'Cost and plan explained' }, follow_up: { icon: Phone, word: 'Follow-up call' }, consultant_callback: { icon: Stethoscope, word: 'Doctor called back' },
  insurer_sent: { icon: ShieldCheck, word: 'Sent to', as: 'fact' }, insurer_asked: { icon: ShieldCheck, word: 'Question from', as: 'fact' }, insurer_approved: { icon: ShieldCheck, word: 'Approved by', as: 'fact' }, insurer_partly_approved: { icon: ShieldCheck, word: 'Partly approved by', as: 'fact' }, insurer_refused: { icon: ShieldCheck, word: 'Refused by', as: 'fact' },
  admitted: { icon: BedDouble, word: 'Admitted', as: 'bed' }, operated: { icon: HeartPulse, word: 'Operation done', as: 'fact' }, op_cancelled: { icon: HeartPulse, word: 'Operation cancelled', as: 'fact' }, went_home: { icon: DoorOpen, word: 'Went home' }, followup: { icon: Phone, word: 'Follow-up', as: 'fact' },
  complaint: { icon: MessageSquareWarning, word: 'Complaint', as: 'fact' }, message_in: { icon: MessageCircle, word: 'Message from the patient' }, message_out: { icon: MessageCircle, word: 'Message sent' }, survey: { icon: Smile, word: 'Feedback, score', as: 'fact' }, paper: { icon: FileText, word: 'Paper added', as: 'fact' },
};
const PARTS: [string, string][] = [['', 'Everything'], ['visits', 'Visits'], ['tests', 'Tests'], ['stay', 'Operation and stay'], ['calls', 'Calls and messages'], ['money', 'Cost and insurance'], ['papers', 'Papers']];
const DECISION: Record<string, string> = { thinking: 'still thinking', comparing: 'comparing with another hospital', declined: 'does not want it', date_given: 'agreed to a date' };

/** The kind of a line of the timeline: its picture and its word. */
export const lookOf = (kind: string): Look => KIND[kind] ?? { icon: ClipboardList, word: 'Note' };

/** What happened, in words: the kind, the fact and what was said. The same on the chart and beside a list. */
export function LogText({ l }: { l: LogItem }) {
  const k = lookOf(l.kind);
  const fact = l.what && k.as ? (k.as === 'money' ? <span data-keep-words>{formatRupeesShort(Number(l.what))}</span> : k.as === 'when' ? <span data-keep-words>{dayMonth(l.what)}, {clock(l.what)}</span> : k.as === 'call' ? <span>{CALL_WORD[l.what] ?? l.what}</span> : k.as === 'bed' ? <><span>to bed</span> <span data-keep-words>{l.what}</span></> : k.as === 'word' ? <span>{l.what}</span> : <span data-keep-words>{plain(l.what)}</span>) : null;
  const note = l.note ? (l.kind.startsWith('insurer_') && /^\d+$/.test(l.note) ? formatRupeesShort(Number(l.note)) : l.note) : null; const choice = ['counselling', 'follow_up', 'consultant_callback'].includes(l.kind) && l.what ? DECISION[l.what] : null;
  return <><span className="font-medium">{k.word}</span>{fact ? <> {fact}</> : null}{choice ? <>, <span>{choice}</span></> : null}{note ? <span className="text-slate-600" data-keep-words>{l.kind === 'complaint' || l.kind === 'insurer_asked' ? `: ${note}` : /^₹/.test(note) ? `, ${note}` : `. “${note}”`}</span> : null}</>;
}

/** Everything that happened to the patient, newest first, in one line each. */
export function Timeline({ log, all }: { log: LogItem[]; all: string }) {
  const [part, setPart] = useState(''); const [more, setMore] = useState(false); const parts = PARTS.filter(([k]) => !k || log.some((l) => l.part === k)); const rows = part ? log.filter((l) => l.part === part) : log; const shown = more ? rows : rows.slice(0, 14);
  if (log.length === 0) return <p className="px-3 py-6 text-center text-grid text-slate-600">Nothing has happened yet.</p>;
  let day = '';
  return (
    <div>
      {parts.length > 2 ? <div className="flex flex-wrap gap-1 border-b border-line px-3 py-2" role="tablist">{parts.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={part === k} onClick={() => { setPart(k); setMore(false); }} className={cx('h-9 rounded-md px-2.5 text-xs font-medium lg:h-7', part === k ? 'bg-teal-50 text-teal-900 ring-1 ring-inset ring-teal-300' : 'text-slate-600 hover:bg-slate-100')}>{l}</button>)}</div> : null}
      <ol className="py-1">{shown.map((l, i) => {
        const k = lookOf(l.kind); const d = dayMonth(l.at); const first = d !== day; day = d;
        const body = (
          <>
            <span className="w-[52px] shrink-0 pt-px text-xs text-slate-500" data-keep-words>{first ? d : ''}</span>
            <span className={cx('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full', l.tone === 'bad' ? 'bg-red-100 text-red-700' : l.tone === 'warn' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600')}><k.icon className="h-3 w-3" aria-hidden /></span>
            <span className="min-w-0 flex-1 text-grid leading-snug"><LogText l={l} /></span>
            <span className="hidden max-w-[9rem] shrink-0 truncate pt-px text-right text-xs text-slate-500 sm:block" data-keep-words>{l.by ? plain(l.by) : clock(l.at)}</span>
          </>);
        return <li key={`${l.at}${l.kind}${i}`}>{l.href ? <Link href={l.href} className="flex items-start gap-2.5 px-3 py-1 hover:bg-slate-50">{body}</Link> : <div className="flex items-start gap-2.5 px-3 py-1">{body}</div>}</li>;
      })}</ol>
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-3 py-2 text-grid">{rows.length > shown.length ? <button type="button" onClick={() => setMore(true)} className="font-medium text-teal-800 hover:underline"><span>Show more</span> <span data-keep-words>({rows.length - shown.length})</span></button> : null}<Link href={all} className="font-medium text-teal-800 hover:underline">Every step with its time</Link></div>
    </div>
  );
}
