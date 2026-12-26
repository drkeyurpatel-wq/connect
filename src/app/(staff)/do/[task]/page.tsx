import { InsurerSaid, OpinionSaid, UnhappyFacts } from '@/components/hq/Side';
import { Troubles } from '@/components/hq/Troubles';
import { redirect } from 'next/navigation';
import { BookOpen, Check, ChevronRight } from 'lucide-react';
import { DayWords, RoomBack, RoomHead, Stat, Until } from '@/components/hq/Room';
import { btn, Chip, cx, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { SeeReport } from '@/components/line/SeeReport';
import { State } from '@/components/hq/State';
import { KbBody } from '@/components/staff/KbBody';
import { answersFor, CALL_WORD, NEXT_STEP, phoneText, type Card } from '@/lib/answers';
import { clock, dayWord } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { plain } from '@/lib/line';
import { scriptOf } from '@/lib/script';
import { CALLS, KIND } from '@/lib/work';
import { CallForm, NoteForm } from './CallForm';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LANGUAGE: Record<string, string> = { gu: 'Gujarati', hi: 'Hindi', en: 'English' };

/**
 * One piece of work on one page. For a call: who, the number, why we call, what to say, and what the patient said. Saving it opens the
 * next call, so a caller never goes back to the list.
 */
export default async function DoPage({ params, searchParams }: { params: { task: string }; searchParams: { ok?: string } }) {
  const { role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const [{ data }, { data: nextId }] = uuid.test(params.task) ? await Promise.all([
    crm.rpc('call_card', { p_task: params.task }),
    role ? crm.rpc('next_call', { p_role: role.role_id, p_centre: role.centre_id ?? getFilters().centre ?? null, p_codes: [...CALLS], p_not: params.task }) : Promise.resolve({ data: null }),
  ]) : [{ data: null }, { data: null }];
  const card = data as Card | null;
  const next = nextId as string | null;
  const back = <RoomBack href="/" label="My work" />;
  if (!card) return <div>{back}<Panel className="mt-1 px-4 py-10 text-center"><h1 className="text-lg font-semibold">This is not on your list</h1><p className="mx-auto mt-1 max-w-xl text-head text-slate-600">Another desk has it now, or it is already finished. Your list shows what is waiting for you.</p><Link href="/" className={cx(btn('main', 'md'), 'mt-4')}>Open my list</Link></Panel></div>;

  const { task: t, person: pe, followup: f, lead: l, appointment: a, case: c } = card;
  // The theatre desk moves the operation on the theatre page; there is nobody to call.
  if (t.code === 'SURGERY_REDATE' && t.subject_type === 'ot_booking' && t.subject_id && t.status === 'open') redirect(`/ot/${t.subject_id}`);
  const isCall = (CALLS as readonly string[]).includes(t.code); const open = t.status === 'open'; const now = Date.now();
  const answers = answersFor(card);
  const doctor = card.appointment?.consultant_id ?? f?.consultant_id ?? card.case?.consultant_id ?? card.tests?.find((x) => x.consultant_id)?.consultant_id ?? card.opinion?.consultant_id ?? null;
  const more = <>{card.also.length > 0 ? <Panel><PanelHead title="Also open for this patient" note={<span data-keep-words>{card.also.length}</span>} /><ul className="divide-y divide-line text-head lg:text-grid">{card.also.map((x, i) => <li key={i} className="px-3 py-2 leading-snug"><span className="font-medium">{KIND[x.kind] ?? x.kind}</span>{x.what ? <span data-keep-words>, {x.what}</span> : null}<span className="block text-slate-600"><State state={x.state} on={x.state_on} /></span></li>)}</ul></Panel> : null}
    {isCall && card.last.length > 0 ? <Panel><PanelHead title="Earlier calls" note={<span data-keep-words>{card.last.length}</span>} /><ul className="divide-y divide-line text-head lg:text-grid">{card.last.map((x) => <li key={x.at} className="px-3 py-2 leading-snug"><span className="font-medium">{CALL_WORD[x.what ?? ''] ?? 'Call'}</span>{x.note ? <span data-keep-words>. {x.note}</span> : null}<span className="block text-xs text-slate-600" data-keep-words>{[`${dayWord(x.at)}, ${clock(x.at)}`, plain(x.by)].filter(Boolean).join(', ')}</span></li>)}</ul></Panel> : null}</>;

  return (
    <div>
      <div className="flex items-start justify-between gap-3">{back}{isCall && next ? <Link href={`/do/${next}`} className="inline-flex min-h-11 items-center gap-1 text-grid font-medium text-teal-800 underline-offset-4 hover:underline xl:min-h-8"><span>Skip to the next call</span><ChevronRight className="h-4 w-4" aria-hidden /></Link> : null}</div>
      {searchParams.ok ? <p role="status" className="mb-3 flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-head font-medium text-teal-900"><Check className="h-4 w-4" aria-hidden /><span>Saved. This is the next call.</span></p> : null}
      {pe ? <RoomHead who={{ ...pe, mobile: null }} what={<span>{t.type_name}</span>} under={[pe.city]} chart={permissions.has('person.view')} quiet chips={<>{pe.ticket ? <Chip><span data-keep-words>{pe.ticket}</span></Chip> : null}{t.attempts ? <Chip tone="warn"><span data-keep-words>{t.attempts}</span> <span>tried</span></Chip> : null}</>}
        stats={<>{isCall && card.phones.length > 0 ? <div className="hidden min-w-0 lg:block"><dt className="text-xs text-slate-600">{card.phones.length > 1 ? 'Numbers' : 'Number'}</dt>{card.phones.slice(0, 2).map((m, i) => <dd key={m} className={i === 0 ? 'text-xl font-semibold leading-7 tracking-wide' : 'text-grid'}><a href={`tel:${m}`} className="tabular-nums hover:underline" data-keep-words>{phoneText(m)}</a></dd>)}</div> : null}
          {open && t.due_at ? <Stat label="Due" value={<Until due={t.due_at} now={now} />} /> : null}{a ? <Stat label="Appointment" value={<DayWords day={a.at} />} sub={<span data-keep-words>{clock(a.at)}{a.doctor ? `, ${plain(a.doctor)}` : ''}</span>} /> : null}{l && t.subject_type === 'lead' ? <Stat label="Asked" value={<DayWords day={l.since} />} sub={<span data-keep-words>{clock(l.since)}</span>} /> : null}
          {f?.home ? <Stat label="Went home" value={<DayWords day={f.home.on} />} sub={f.home.op_on ? <><span>Operation</span> <span data-keep-words>{dayWord(f.home.op_on)}</span></> : null} /> : null}{c?.planned_on && !a ? <Stat label="Comes in" value={<DayWords day={c.planned_on} />} /> : null}</>} />
        : <Panel className="p-3"><h1 className="text-lg font-semibold">{t.type_name}</h1>{open && t.due_at ? <p className="text-grid"><Until due={t.due_at} now={now} /></p> : null}</Panel>}

      {!open ? (
        <Panel className="mt-3 p-4"><p className="text-head font-semibold">This is already finished{t.done_by ? <span data-keep-words>, by {plain(t.done_by)}</span> : null}.</p>{t.note ? <p className="mt-1 text-head text-slate-600" data-keep-words>{t.note}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2"><Link href={next ? `/do/${next}` : '/'} className={btn('main', 'md')}>{next ? 'Next call' : 'Open my list'}</Link>{pe ? <Link href={`/people/${pe.id}`} className={btn('plain', 'md')}>Open the patient</Link> : null}</div></Panel>
      ) : (
        <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="grid min-w-0 gap-3">
            {isCall ? <div className="lg:hidden"><Phone card={card} /></div> : null}
            {isCall && card.phones.length === 0 ? <div className="hidden lg:block"><Phone card={card} /></div> : null}
            <Panel><PanelHead title={isCall ? 'Why we call' : 'What it is about'} /><div className="p-3"><Facts card={card} /></div></Panel>
            {card.script && isCall ? <><details className="rounded-lg border border-line bg-white px-3 lg:hidden"><summary className="flex min-h-12 cursor-pointer items-center text-base font-semibold text-teal-800">What to say</summary><div className="pb-3" data-keep-words><KbBody body={scriptOf(card)} /></div></details>
              <Panel className="hidden lg:block"><PanelHead title="What to say" icon={BookOpen} note={<span data-keep-words>{card.script.title}</span>} /><div className="max-w-prose p-3 text-grid" data-keep-words><KbBody body={scriptOf(card)} small /></div></Panel></> : null}
            <div className="hidden gap-3 lg:grid xl:grid-cols-2 [&>section]:self-start empty:hidden">{more}</div>
          </div>
          <div className="min-w-0">
            {answers.length > 0 ? <CallForm task={t.id} centre={t.centre_id} answers={answers} reasons={card.reasons} doctors={card.doctors ?? []} doctor={doctor} speciality={card.lead?.speciality ?? f?.speciality_id ?? card.opinion?.speciality_id ?? null} tests={card.tests ?? []}
              from={t.code === 'VISIT_BOOK' || t.code === 'FOLLOWUP' ? f?.due_on ?? null : null} next={Boolean(next)} codes={card.feedback?.codes} />
              : <Panel><PanelHead title={t.code === 'DESK_ASK' ? 'Answer the other desk' : card.report ? 'What the doctor decides' : 'Finish it'} /><div className="p-3">{t.code === 'DESK_ASK' ? <NoteForm task={t.id} answer="reply" label="Your answer" button="Send the answer" />
              : card.report ? <SeeReport id={card.report.id} inBed={card.report.in_bed} home />
              : <NoteForm task={t.id} answer="done" label="What was done?" button="Done" />}</div></Panel>}
          </div>
          <div className="space-y-3 empty:hidden lg:hidden">{more}</div>
        </div>
      )}
    </div>
  );
}

/** The number, large enough to dial by hand from a computer, and one tap on a phone. */
function Phone({ card }: { card: Card }) {
  if (card.phones.length === 0) return <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-base text-amber-900">{card.phone_masked ? <>Your role cannot see the full number ({card.phone_masked}). Ask the front desk to call.</> : 'No mobile number is saved for this patient. Open the patient to add one.'}</p>;
  return (
    <div>
      {card.phones.map((m, i) => <a key={m} href={`tel:${m}`} className={`flex min-h-14 items-center justify-center rounded-lg text-2xl font-bold tracking-wide lg:justify-start lg:bg-transparent lg:text-3xl lg:text-slate-900 ${i === 0 ? 'bg-teal-700 text-white' : 'mt-2 border border-slate-300 lg:mt-0 lg:border-0'}`} data-keep-words>{phoneText(m)}</a>)}
      {card.person?.language && card.person.language !== 'en' ? <p className="mt-1.5 text-base text-slate-600"><span>Speaks</span> <span>{LANGUAGE[card.person.language]}</span></p> : null}
    </div>
  );
}

/** Why we call, in two or three short lines. */
function Facts({ card }: { card: Card }) {
  const { lead: l, appointment: a, followup: f, case: c, insurance: q, tests, ask, report: r, task: t } = card;
  const lines: React.ReactNode[] = [];
  if (ask) lines.push(<><span className="block text-slate-600" data-keep-words>{ask.from_name}{ask.from_desk ? `, ${ask.from_desk}` : ''}, {dayWord(ask.at)}, {clock(ask.at)}</span><span className="block text-lg font-semibold lg:text-head" data-keep-words>{ask.question}</span></>);
  if (r) lines.push(<><span className="block text-lg font-semibold lg:text-head" data-keep-words>{r.test}</span>{r.critical ? <span className="block font-semibold text-red-700">Critical result</span> : null}{r.reported_at ? <span className="block text-slate-600"><span>Report ready</span> <span data-keep-words>{dayWord(r.reported_at)}, {clock(r.reported_at)}</span></span> : null}</>);
  if (l && t.subject_type === 'lead') lines.push(<>{l.concern ? <span className="block text-lg font-semibold lg:text-head" data-keep-words>{l.concern}</span> : null}{l.speciality ? <span className="block">{l.speciality}</span> : null}<span className="block text-slate-600"><span>Asked</span> <span data-keep-words>{dayWord(l.since)}, {clock(l.since)}</span>{l.source ? <>, <span>{l.source}</span></> : null}{l.city ? <span data-keep-words>, {l.city}</span> : null}</span></>);
  if (a) lines.push(<><span className="block text-lg font-semibold lg:text-head" data-keep-words>{dayWord(a.at)}, {clock(a.at)}</span><span className="block" data-keep-words>{plain(a.doctor)}</span>{a.type ? <span className="block text-slate-600">{a.type}</span> : null}</>);
  if (f) lines.push(<><span className="block text-lg font-semibold lg:text-head">{f.title}</span>{f.doctor ? <span className="block" data-keep-words>{plain(f.doctor)}</span> : null}<span className="block text-slate-600"><span>Due</span> {dayWord(f.due_on)}{f.from_doctor && f.from_doctor !== f.doctor ? <>, <span>sent by</span> <span data-keep-words>{plain(f.from_doctor)}</span></> : null}</span>{f.note ? <span className="block text-slate-600" data-keep-words>{f.note}</span> : null}</>);
  if (c) lines.push(<><span className="block text-lg font-semibold lg:text-head" data-keep-words>{c.procedure ?? 'Admission'}</span>{c.doctor ? <span className="block"><span>Advised by</span> <span data-keep-words>{plain(c.doctor)}, {dayWord(c.advised_at)}</span></span> : null}
    {c.planned_on ? <span className="block"><span>Admission date</span> <span data-keep-words>{dayWord(c.planned_on)}</span></span> : null}{c.open ? <span className={`block ${c.estimate_shared ? 'text-slate-600' : 'font-semibold text-amber-800'}`}>{c.estimate_shared ? 'The cost has been explained' : 'The cost has not been explained yet'}</span> : null}{t.code === 'PREOP_CALL' && c.needs_theatre === false ? <span className="block font-medium text-amber-800">No operation is planned. An empty stomach only if the doctor asked for it.</span> : null}</>);
  if (q) lines.push(<><span className="block text-lg lg:text-head"><InsurerSaid q={q} /></span>{q.note ? <span className="block text-slate-600" data-keep-words>{q.note}</span> : null}</>);
  if (card.opinion) lines.push(<OpinionSaid o={card.opinion} />);
  if (card.feedback) lines.push(<div className="text-lg lg:text-head"><UnhappyFacts f={card.feedback} /></div>);
  if (card.feedback?.troubles.length) lines.push(<div><p className="mb-1.5 font-semibold text-ai-800">What the stay shows</p><Troubles rows={card.feedback.troubles} /></div>);
  if (tests && tests.length > 0) lines.push(<ul className="space-y-2">{tests.map((x) => <li key={x.id}><span className="block text-lg font-semibold lg:text-head" data-keep-words>{x.name}</span><span className="block text-slate-600"><span>{x.next_step ? NEXT_STEP[x.next_step] : x.place === 'outside' ? 'Said they would do it somewhere else' : 'Advised'}</span>{x.next_step ? null : <span data-keep-words> {dayWord(x.advised_at)}</span>}{x.doctor ? <span data-keep-words>, {plain(x.doctor)}</span> : null}</span>{x.doctor_note ? <span className="block" data-keep-words>{x.doctor_note}</span> : null}{x.fasting && !x.next_step ? <span className="block font-medium text-amber-800">Come with an empty stomach</span> : null}</li>)}</ul>);
  if (lines.length === 0) lines.push(<span className="block text-lg font-semibold lg:text-head" data-keep-words>{t.detail ?? t.title}</span>);
  return (
    <section className="text-base lg:text-grid">
      {lines.map((x, i) => <div key={i} className={i > 0 ? 'mt-3' : ''}>{x}</div>)}
      {t.note ? <p className="mt-2 text-slate-600" data-keep-words>{t.note}</p> : null}
    </section>
  );
}
