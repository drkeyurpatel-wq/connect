import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { VisitButton } from '@/app/(staff)/opd/OpdForms';
import { clock, dayWord, dueOf, span } from '@/lib/due';
import { createClient } from '@/lib/supabase/server';
import { actionFor, iconFor } from '@/lib/work';
import { PageHead } from './PageHead';
import { Panels, type Panel } from './Panels';
import { SeeReport } from './SeeReport';
import { DueText, Empty, Failed, Go, Slip, Stub, Who } from './Slip';
import { TickButton } from './WorkButtons';

type P = { person_id: string; name: string; h1: string; age?: number | null; sex?: string | null };
type Day = {
  doctor: { id: string; name: string };
  reports: (P & { id: string; ticket: string | null; test: string; reported_at: string | null; critical: boolean; in_bed: boolean })[];
  opd: (P & { id: string; token: number; status: string; since: string; advised: boolean; tier: string | null })[]; seen: number;
  expected: (P & { id: string; at: string; type: string | null; type_code: string | null })[];
  stays: (P & { id: string; ticket: string | null; ward: string | null; what: string | null; day: number; home_on: string | null; no_plan: boolean })[];
  theatre: (P & { id: string; ticket: string | null; what: string | null; at: string; status: string; theatre: string | null })[];
  deciding: (P & { id: string; what: string | null; planned_on: string | null; days: number })[];
  asked: (P & { task_id: string; code: string; subject_type: string | null; subject_id: string | null; ticket: string | null; detail: string | null; due_at: string | null })[];
};
const HOW = ['OPD shows who is waiting for you. Tap "Write advice" and tick what you advised: tests, a return visit, an operation, another doctor.', 'From there each desk gets its part by itself, and follows it up until it is done.', 'Reports come to "For you". Say what is next, and the desk tells the patient.'];
const OT: Record<string, string> = { booked: 'Planned', sent_for: 'Patient sent for', in_ot: 'In theatre', anaesthesia: 'Anaesthesia started', started: 'Operation going on', ended: 'Operation over', out: 'Out of theatre' };

/** The doctor's day: waiting patients, reports and questions, patients in bed, theatre, and those still deciding. Own patients only. */
export async function DoctorDay() {
  const { data, error } = await createClient().schema('crm').rpc('doctor_day');
  const d = data as Day | null;
  if (error || !d) return <div><PageHead title="My day" /><Failed /></div>;
  const waiting = d.opd.filter((v) => v.status === 'waiting' || v.status === 'vitals_done');
  const mine = d.opd.filter((v) => !v.advised);
  const forYou = d.reports.length + d.asked.length;
  const now = Date.now();
  const next = mine.find((v) => v.status !== 'in_consult' && v.status !== 'consult_done')?.id;

  const panels: Panel[] = [
    { key: 'opd', label: 'OPD', n: mine.length, node: (
      <>
        {mine.length === 0 ? <Empty title="Nobody is waiting for you">{d.expected.length > 0 ? 'Patients show here when the front desk checks them in.' : null}</Empty> : (
          <ul className="mt-4 space-y-2.5">{mine.map((v) => {
            const wait = now - Date.parse(v.since); const inside = v.status === 'in_consult' || v.status === 'consult_done';
            return (
              <Slip key={v.id} stub={<Stub ticket={`Token ${v.token}`} icon="opd" tone={!inside && wait > 45 * 60_000 ? 'late' : undefined} />}
                side={inside ? <span className="font-semibold text-teal-800">With you now</span> : <span className={wait > 45 * 60_000 ? 'font-semibold text-red-700' : 'text-slate-600'}><span>Waiting</span> {span(wait)}</span>}
                action={inside || v.id !== next ? <Go href={`/opd/${v.id}`} kind={inside ? 'main' : 'plain'}>Write advice</Go> : <VisitButton visit={v.id} step="called_in">Call in</VisitButton>}>
                <Who id={v.person_id} name={v.name} age={v.age} sex={v.sex} h1={v.h1} />
                {v.tier ? <span className="block text-base text-slate-600"><span>{v.tier}</span> <span>card</span></span> : null}
              </Slip>);
          })}</ul>
        )}
        {d.expected.length > 0 ? (
          <section className="mt-7"><h2 className="text-lg font-semibold">Coming today</h2>
            <ul className="mt-2 divide-y divide-slate-200 border-y border-slate-200">{d.expected.map((a) => <li key={a.id} className="flex min-h-12 flex-wrap items-center gap-x-5 py-2"><span className="w-20 shrink-0 text-base font-semibold" data-keep-words>{clock(a.at)}</span><Who id={a.person_id} name={a.name} h1={a.h1} />{a.type ? <span className="text-base text-slate-600">{a.type}</span> : null}</li>)}</ul></section>
        ) : null}
      </>) },
    { key: 'you', label: 'For you', n: forYou, late: d.reports.some((r) => r.critical), node: forYou === 0 ? <Empty title="No reports or questions">Reports of your patients, and questions from the desks, come here.</Empty> : (
      <ul className="mt-4 space-y-2.5">
        {d.reports.map((r) => (
          <Slip key={r.id} stub={<Stub ticket={r.ticket} icon="tests" tone={r.critical ? 'late' : undefined} />} side={r.reported_at ? <span className="text-slate-600"><span>Ready</span> <span data-keep-words>{dayWord(r.reported_at)}</span></span> : null}
            below={<details className="mt-1"><summary className="inline-flex min-h-12 cursor-pointer list-none items-center rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg [&::-webkit-details-marker]:hidden">What is next?</summary><div className="mt-3 border-t border-slate-200 pt-3"><SeeReport id={r.id} inBed={r.in_bed} /></div></details>}>
            <Who id={r.person_id} name={r.name} age={r.age} sex={r.sex} h1={r.h1} />
            <span className="block text-base"><span>Report of</span> <span className="font-semibold" data-keep-words>{r.test}</span></span>{r.critical ? <span className="block font-semibold text-red-700">Critical result</span> : null}
          </Slip>))}
        {d.asked.map((k) => { const a = actionFor(k); return (
          <Slip key={k.task_id} stub={<Stub ticket={k.ticket} icon={iconFor(k.code)} tone={dueOf(k.due_at)?.tone} />} side={<DueText due={dueOf(k.due_at)} />} action={a.tick ? <TickButton taskId={k.task_id} askId={a.tick === 'seen' ? k.subject_id : null} verb={a.verb} /> : <Go href={a.href}>{a.verb}</Go>}>
            <Who id={k.person_id} name={k.name} h1={k.h1} /><span className="block break-words text-base text-slate-700" data-keep-words>{k.detail}</span>
          </Slip>); })}
      </ul>) },
    { key: 'bed', label: 'In bed', n: d.stays.length, node: d.stays.length === 0 ? <Empty title="No patient of yours is in bed" /> : (
      <ul className="mt-4 space-y-2.5">{d.stays.map((s) => (
        <Slip key={s.id} stub={<Stub ticket={s.ticket} icon="beds" tone={s.no_plan ? 'soon' : undefined} />} side={<><span className="block"><span>Day</span> {s.day}</span><span className="block text-slate-600">{s.home_on ? <><span>Going home</span> {dayWord(s.home_on)}</> : 'No going-home date'}</span></>} action={<Go href={`/inpatients/${s.id}`} kind={s.no_plan ? 'main' : 'plain'}>{s.no_plan ? 'Write the plan' : 'Open'}</Go>}>
          <Who id={s.person_id} name={s.name} age={s.age} sex={s.sex} h1={s.h1} />
          {s.what || s.ward ? <span className="block break-words text-base text-slate-600" data-keep-words>{[s.what, s.ward].filter(Boolean).join(', ')}</span> : null}{s.no_plan ? <span className="block font-semibold text-amber-800">No plan written today</span> : null}
        </Slip>))}</ul>) },
    { key: 'ot', label: 'Theatre', n: d.theatre.length, node: d.theatre.length === 0 ? <Empty title="No operation today" /> : (
      <ul className="mt-4 space-y-2.5">{d.theatre.map((o) => (
        <Slip key={o.id} stub={<Stub ticket={o.ticket} icon="theatre" />} side={<><span className="block font-semibold" data-keep-words>{clock(o.at)}</span><span className="block text-slate-600" data-keep-words>{o.theatre}</span></>} action={<Go href={`/ot/${o.id}`} kind="plain">Open</Go>}>
          <Who id={o.person_id} name={o.name} h1={o.h1} />{o.what ? <span className="block break-words text-base" data-keep-words>{o.what}</span> : null}<span className="block text-base text-slate-600">{OT[o.status] ?? o.status}</span>
        </Slip>))}</ul>) },
    { key: 'deciding', label: 'Deciding', n: d.deciding.length, node: d.deciding.length === 0 ? <Empty title="Nobody is still deciding">Patients you advised an operation or admission show here until they come in.</Empty> : (
      <ul className="mt-4 space-y-2.5">{d.deciding.map((c) => (
        <Slip key={c.id} stub={<Stub ticket={null} icon="surgery" />} side={<><span className="block">{c.planned_on ? <><span>Coming</span> {dayWord(c.planned_on)}</> : 'No date yet'}</span><span className="block text-slate-600"><span>Advised</span> {c.days <= 0 ? 'today' : <>{c.days} {c.days === 1 ? 'day ago' : 'days ago'}</>}</span></>} action={<Go href={`/people/${c.person_id}`} kind="plain">Open</Go>}>
          <Who id={c.person_id} name={c.name} h1={c.h1} />{c.what ? <span className="block break-words text-base text-slate-600" data-keep-words>{c.what}</span> : null}
        </Slip>))}</ul>) },
  ];
  const first = mine.length > 0 || forYou === 0 ? 'opd' : 'you';
  return (
    <div>
      <AutoRefresh seconds={30} />
      <PageHead title="My day" how={{ id: 'day', steps: HOW }} sub={<><span>{waiting.length} waiting</span>, <span>{d.seen + d.opd.filter((v) => v.advised).length} seen today</span></>} />
      <Panels label="My day" panels={panels} first={first} />
    </div>
  );
}
