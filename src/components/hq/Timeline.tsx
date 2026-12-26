'use client';

import { useState } from 'react';
import { Armchair, BedDouble, CalendarDays, CalendarX2, CircleSlash2, ClipboardCheck, ClipboardList, ConciergeBell, DoorOpen, FileText, FlaskConical, HeartPulse, House, IndianRupee, MessageCircle, MessageSquareWarning, Phone, ShieldCheck, Siren, Smile, Stethoscope, UserRoundPlus, UserRoundX, Users, Video, VideoOff, type LucideIcon } from 'lucide-react';
import Link from '@/components/shared/Link';
import { CALL_WORD } from '@/lib/answers';
import { clock, dayMonth } from '@/lib/due';
import { formatRupeesShort } from '@/lib/format';
import { G_CATEGORY } from '@/lib/grievance';
import { plain } from '@/lib/line';
import type { LogItem } from '@/lib/patient-chart';
import { cx } from './ui';

type Look = { icon: LucideIcon; word: string; /** What stands after the word: a fact, a fixed word, or an amount. */ as?: 'fact' | 'word' | 'money' | 'when' | 'date' | 'call' | 'bed' | 'told' | 'name' };
const KIND: Record<string, Look> = {
  enquiry: { icon: UserRoundPlus, word: 'Enquiry', as: 'word' }, asked_again: { icon: UserRoundPlus, word: 'Asked again', as: 'word' }, call: { icon: Phone, word: 'Call', as: 'call' }, booked: { icon: CalendarDays, word: 'Visit booked for', as: 'when' }, missed: { icon: CalendarX2, word: 'Did not come to', as: 'fact' }, appt_cancelled: { icon: CalendarX2, word: 'Visit cancelled' },
  visit: { icon: Stethoscope, word: 'OPD visit', as: 'word' }, unseen: { icon: UserRoundX, word: 'Left without seeing', as: 'fact' }, report: { icon: FlaskConical, word: 'Report ready', as: 'fact' }, test_declined: { icon: FlaskConical, word: 'Does not want', as: 'fact' }, advised: { icon: HeartPulse, word: 'Advised', as: 'fact' }, lost: { icon: UserRoundX, word: 'Did not go ahead', as: 'word' }, cost: { icon: IndianRupee, word: 'Cost told', as: 'money' },
  video_visit: { icon: Video, word: 'Video visit', as: 'word' }, video_unseen: { icon: VideoOff, word: 'Waited in the video call for', as: 'fact' }, video_missed: { icon: VideoOff, word: 'Was not in the video call with', as: 'fact' },
  counselling: { icon: ClipboardList, word: 'Cost and plan explained' }, follow_up: { icon: Phone, word: 'Follow-up call' }, consultant_callback: { icon: Stethoscope, word: 'Doctor called back' },
  insurer_sent: { icon: ShieldCheck, word: 'Sent to', as: 'fact' }, insurer_asked: { icon: ShieldCheck, word: 'Question from', as: 'fact' }, insurer_approved: { icon: ShieldCheck, word: 'Approved by', as: 'fact' }, insurer_partly_approved: { icon: ShieldCheck, word: 'Partly approved by', as: 'fact' }, insurer_refused: { icon: ShieldCheck, word: 'Refused by', as: 'fact' }, insurer_withdrawn: { icon: ShieldCheck, word: 'Request taken back from', as: 'fact' },
  emergency: { icon: Siren, word: 'Told to come as an emergency', as: 'fact' }, emergency_missed: { icon: Siren, word: 'Did not come as an emergency' },
  admitted: { icon: BedDouble, word: 'Admitted', as: 'bed' }, operated: { icon: HeartPulse, word: 'Operation done', as: 'fact' }, op_cancelled: { icon: HeartPulse, word: 'Operation cancelled', as: 'fact' }, went_home: { icon: DoorOpen, word: 'Went home' }, followup: { icon: Phone, word: 'Follow-up', as: 'fact' },
  agreed: { icon: IndianRupee, word: 'The family agreed to the cost' }, dated: { icon: CalendarDays, word: 'Admission date fixed for', as: 'date' }, date_moved: { icon: CalendarDays, word: 'Admission date changed to', as: 'date' }, op_booked: { icon: HeartPulse, word: 'Theatre booked for', as: 'when' }, op_moved: { icon: HeartPulse, word: 'Operation moved to', as: 'when' },
  bed_kept: { icon: BedDouble, word: 'Bed kept', as: 'fact' }, told: { icon: Phone, word: 'Called the day before', as: 'told' }, paper_ok: { icon: ClipboardCheck, word: 'Ready', as: 'name' }, paper_waived: { icon: ClipboardCheck, word: 'Not needed', as: 'name' }, paper_stuck: { icon: ClipboardCheck, word: 'Stuck', as: 'name' },
  died: { icon: CircleSlash2, word: 'Died' }, left: { icon: DoorOpen, word: 'Left the hospital' }, moved_on: { icon: DoorOpen, word: 'Went to another hospital' },
  came: { icon: DoorOpen, word: 'Came to the hospital' }, ward_ok: { icon: BedDouble, word: 'Received in the ward' }, day_plan: { icon: ClipboardList, word: 'Plan for the day' }, test_asked: { icon: FlaskConical, word: 'Test ordered', as: 'name' }, test_seen: { icon: FlaskConical, word: 'The doctor has seen', as: 'fact' }, asked_doctor: { icon: Stethoscope, word: 'Asked', as: 'fact' }, doctor_said: { icon: Stethoscope, word: 'Opinion of', as: 'fact' },
  round: { icon: Smile, word: 'Bedside round' }, asked_for: { icon: ConciergeBell, word: 'The patient asked for', as: 'word' }, family_told: { icon: Users, word: 'The family was told' }, fit: { icon: DoorOpen, word: 'Fit to go home' }, fit_travel: { icon: DoorOpen, word: 'Fit to travel' }, leaves_against: { icon: DoorOpen, word: 'Leaves against the doctor’s advice' }, home_step: { icon: ClipboardCheck, word: 'Going home', as: 'name' },
  session_done: { icon: Armchair, word: 'Day-care done', as: 'fact' }, session_missed: { icon: CalendarX2, word: 'Did not come to', as: 'fact' }, check_done: { icon: ClipboardCheck, word: 'Health check done', as: 'fact' }, check_missed: { icon: CalendarX2, word: 'Did not come to', as: 'fact' }, opinion: { icon: Stethoscope, word: 'Second opinion of', as: 'fact' }, home_visit: { icon: House, word: 'Visit at home' },
  complaint: { icon: MessageSquareWarning, word: 'Complaint', as: 'fact' }, message_in: { icon: MessageCircle, word: 'Message from the patient' }, message_out: { icon: MessageCircle, word: 'Message sent' }, survey: { icon: Smile, word: 'Feedback, score', as: 'fact' }, paper: { icon: FileText, word: 'Paper added', as: 'fact' },
};
const PARTS: [string, string][] = [['', 'Everything'], ['visits', 'Visits'], ['tests', 'Tests'], ['stay', 'Operation and stay'], ['calls', 'Calls and messages'], ['money', 'Cost and insurance'], ['papers', 'Papers and steps']];
const TOLD: Record<string, string> = { ready: ', ready to come', needs_change: ', something has to change', not_reached: ', not reached' };
/** Papers that went right are only shown when somebody asks for the papers: twenty ticks would hide what happened. */
const SMALL = new Set(['paper_ok', 'paper_waived', 'home_step']);
const DECISION: Record<string, string> = { thinking: 'still thinking', comparing: 'comparing with another hospital', declined: 'does not want it', date_given: 'agreed to a date' };

/** The kind of a line of the timeline: its picture and its word. */
export const lookOf = (kind: string): Look => KIND[kind] ?? { icon: ClipboardList, word: 'Note' };

/** What happened, in words: the kind, the fact and what was said. The same on the chart and beside a list. */
export function LogText({ l }: { l: LogItem }) {
  const k = lookOf(l.kind);
  const fact = l.what && k.as ? (k.as === 'money' ? <span data-keep-words>{formatRupeesShort(Number(l.what))}</span> : k.as === 'when' ? <span data-keep-words>{dayMonth(l.what)}, {clock(l.what)}</span> : k.as === 'date' ? <span data-keep-words>{dayMonth(l.what)}</span> : k.as === 'told' ? <span>{TOLD[l.what] ?? ''}</span> : k.as === 'name' ? <>: <span>{l.what}</span></> : k.as === 'call' ? <span>{CALL_WORD[l.what] ?? l.what}</span> : k.as === 'bed' ? <><span>to bed</span> <span data-keep-words>{l.what}</span></> : k.as === 'word' ? <span>{l.what}</span> : l.kind === 'complaint' ? <span>{G_CATEGORY[l.what] ?? l.what}</span> : <span data-keep-words>{plain(l.what)}</span>) : null;
  const note = l.note ? (l.kind.startsWith('insurer_') && /^\d+$/.test(l.note) ? formatRupeesShort(Number(l.note)) : l.note) : null; const choice = ['counselling', 'follow_up', 'consultant_callback'].includes(l.kind) && l.what ? DECISION[l.what] : null;
  return <><span className="font-medium">{k.word}</span>{fact ? <>{k.as === 'name' || k.as === 'told' ? null : ' '}{fact}</> : null}{choice ? <>, <span>{choice}</span></> : null}{note ? <span className="text-slate-600" data-keep-words>{l.kind === 'complaint' || l.kind === 'insurer_asked' ? `: ${note}` : /^₹/.test(note) ? `, ${note}` : `. “${note}”`}</span> : null}</>;
}

/** Everything that happened to the patient, newest first, in one line each. */
export function Timeline({ log, all }: { log: LogItem[]; /** Where every step is listed, for readers who may open it. */ all?: string }) {
  const [part, setPart] = useState(''); const [more, setMore] = useState(false); const parts = PARTS.filter(([k]) => !k || log.some((l) => l.part === k)); const rows = part ? log.filter((l) => l.part === part) : log.filter((l) => !SMALL.has(l.kind)); const shown = more ? rows : rows.slice(0, 14);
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
            {l.by ? <span className="hidden max-w-[10rem] shrink-0 truncate pt-px text-right text-xs text-slate-500 sm:block" data-keep-words>{plain(l.by)}</span> : null}
            <span className="w-[54px] shrink-0 whitespace-nowrap pt-px text-right text-xs tabular-nums text-slate-500" data-keep-words>{clock(l.at) === '12:00 am' ? '' : clock(l.at)}</span>
          </>);
        return <li key={`${l.at}${l.kind}${i}`}>{l.href ? <Link href={l.href} className="flex items-start gap-2.5 px-3 py-1 hover:bg-slate-50">{body}</Link> : <div className="flex items-start gap-2.5 px-3 py-1">{body}</div>}</li>;
      })}</ol>
      {rows.length > shown.length || all ? <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-3 py-2 text-grid">{rows.length > shown.length ? <button type="button" onClick={() => setMore(true)} className="font-medium text-teal-800 hover:underline"><span>Show more</span> <span data-keep-words>({rows.length - shown.length})</span></button> : null}{all ? <Link href={all} className="font-medium text-teal-800 hover:underline">Every step with its time</Link> : null}</div> : null}
    </div>
  );
}
