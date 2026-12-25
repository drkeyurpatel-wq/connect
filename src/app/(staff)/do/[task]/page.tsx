import { redirect } from 'next/navigation';
import Link from '@/components/shared/Link';
import { SeeReport } from '@/components/line/SeeReport';
import { DueText, Go, Stub, Who } from '@/components/line/Slip';
import { State } from '@/components/line/LineRows';
import { KbBody } from '@/components/staff/KbBody';
import { answersFor, CALL_WORD, NEXT_STEP, phoneText, type Card } from '@/lib/answers';
import { clock, dayWord, dueOf } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { CALLS, iconFor, KIND } from '@/lib/work';
import { CallForm, NoteForm } from './CallForm';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LANGUAGE: Record<string, string> = { gu: 'Gujarati', hi: 'Hindi', en: 'English' };

/**
 * One piece of work on one page. For a call: who, the number, why we call, what to say, and what the patient said. Saving it opens the
 * next call, so a caller never goes back to the list.
 */
export default async function DoPage({ params, searchParams }: { params: { task: string }; searchParams: { ok?: string } }) {
  const { role } = await requireStaff();
  const crm = createClient().schema('crm');
  const [{ data }, { data: nextId }] = uuid.test(params.task) ? await Promise.all([
    crm.rpc('call_card', { p_task: params.task }),
    role ? crm.rpc('next_call', { p_role: role.role_id, p_centre: role.centre_id ?? getFilters().centre ?? null, p_codes: [...CALLS], p_not: params.task }) : Promise.resolve({ data: null }),
  ]) : [{ data: null }, { data: null }];
  const card = data as Card | null;
  const next = nextId as string | null;
  const back = <Link href="/" className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">‹ Back to the list</Link>;
  if (!card) return <div>{back}<h1 className="page-title mt-2">This is not on your list</h1><p className="mt-2 max-w-xl text-base text-slate-600">Another desk has it now, or it is already finished. Your list shows what is waiting for you.</p><div className="mt-5"><Go href="/">Open my list</Go></div></div>;

  const { task: t, person: pe, followup: f } = card;
  // The theatre desk moves the operation on the theatre page; there is nobody to call.
  if (t.code === 'SURGERY_REDATE' && t.subject_type === 'ot_booking' && t.subject_id && t.status === 'open') redirect(`/ot/${t.subject_id}`);
  const isCall = (CALLS as readonly string[]).includes(t.code);
  const answers = answersFor(card);
  const doctor = card.appointment?.consultant_id ?? f?.consultant_id ?? card.case?.consultant_id ?? card.tests?.find((x) => x.consultant_id)?.consultant_id ?? null;

  return (
    <div>
      <div className="flex items-center justify-between gap-3">{back}{isCall && next ? <Link href={`/do/${next}`} className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">Skip to the next call ›</Link> : null}</div>
      {searchParams.ok ? <p role="status" className="mb-3 rounded-lg bg-teal-50 px-4 py-2.5 text-base font-medium text-teal-900">Saved. This is the next call.</p> : null}

      <header className="slip mt-1">
        <Stub ticket={pe?.ticket ?? null} icon={iconFor(t.code)} tone={t.status === 'open' ? dueOf(t.due_at)?.tone : undefined} />
        <div className="min-w-0 flex-1 p-3 sm:px-4">
          <h1 className="text-xl font-bold leading-tight">{t.type_name}</h1>
          {pe ? <div className="mt-1"><Who id={pe.id} name={pe.name} age={pe.age} sex={pe.sex} h1={pe.h1} /></div> : null}
          {t.status === 'open' ? <DueText due={dueOf(t.due_at)} className="text-base" /> : null}
        </div>
      </header>

      {t.status !== 'open' ? (
        <div className="mt-6"><p className="text-lg font-semibold">This is already finished{t.done_by ? <span data-keep-words>, by {t.done_by}</span> : null}.</p>{t.note ? <p className="mt-1 text-base text-slate-600" data-keep-words>{t.note}</p> : null}
          <div className="mt-5 flex flex-wrap gap-2">{next ? <Go href={`/do/${next}`}>Next call</Go> : <Go href="/">Open my list</Go>}{pe ? <Go href={`/people/${pe.id}`} kind="plain">Open the patient</Go> : null}</div></div>
      ) : (
        <div className="mt-5 grid gap-x-10 gap-y-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:grid-rows-[auto_1fr]">
          <div className="min-w-0 space-y-6">
            {isCall ? <Phone card={card} /> : null}
            <Facts card={card} />
            {card.script && isCall ? (
              <details className="rounded-lg border border-slate-200 bg-white px-4" open={false}>
                <summary className="flex min-h-12 cursor-pointer items-center text-base font-semibold text-teal-800">What to say</summary>
                <div className="pb-4" data-keep-words><KbBody body={card.script.body} /></div>
              </details>
            ) : null}
          </div>
          <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            {answers.length > 0 ? <CallForm task={t.id} centre={t.centre_id} answers={answers} reasons={card.reasons} doctors={card.doctors ?? []} doctor={doctor} speciality={card.lead?.speciality ?? f?.speciality_id ?? null} tests={card.tests ?? []}
              from={t.code === 'VISIT_BOOK' || t.code === 'FOLLOWUP' ? f?.due_on ?? null : null} next={Boolean(next)} />
              : t.code === 'DESK_ASK' ? <NoteForm task={t.id} answer="reply" label="Your answer" button="Send the answer" />
              : card.report ? <SeeReport id={card.report.id} inBed={card.report.in_bed} home />
              : <NoteForm task={t.id} answer="done" label="What was done?" button="Done" />}
          </div>
          {card.also.length > 0 || (isCall && card.last.length > 0) ? <div className="min-w-0 space-y-6 border-t border-slate-200 pt-6 lg:border-0 lg:pt-0">
            {card.also.length > 0 ? (
              <section><h2 className="text-base font-semibold">Also open for this patient</h2>
                <ul className="mt-1 space-y-1 text-base text-slate-700">{card.also.map((a, i) => <li key={i}><span className="font-medium">{KIND[a.kind] ?? a.kind}</span>{a.what ? <span data-keep-words>, {a.what}</span> : null}<span className="block text-slate-600"><State state={a.state} on={a.state_on} /></span></li>)}</ul>
              </section>
            ) : null}
            {isCall && card.last.length > 0 ? (
              <section><h2 className="text-base font-semibold">Earlier calls</h2>
                <ul className="mt-1 space-y-1 text-base text-slate-700">{card.last.map((l) => <li key={l.at}><span className="text-slate-600" data-keep-words>{dayWord(l.at)}, {clock(l.at)}:</span> <span>{CALL_WORD[l.what ?? ''] ?? 'Call'}</span>{l.note ? <span data-keep-words>. {l.note}</span> : null}</li>)}</ul>
              </section>
            ) : null}
          </div> : null}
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
  if (ask) lines.push(<><span className="block text-slate-600" data-keep-words>{ask.from_name}{ask.from_desk ? `, ${ask.from_desk}` : ''}, {dayWord(ask.at)}, {clock(ask.at)}</span><span className="block text-lg font-semibold" data-keep-words>{ask.question}</span></>);
  if (r) lines.push(<><span className="block text-lg font-semibold" data-keep-words>{r.test}</span>{r.critical ? <span className="block font-semibold text-red-700">Critical result</span> : null}{r.reported_at ? <span className="block text-slate-600"><span>Report ready</span> <span data-keep-words>{dayWord(r.reported_at)}, {clock(r.reported_at)}</span></span> : null}</>);
  if (l && t.subject_type === 'lead') lines.push(<>{l.concern ? <span className="block text-lg font-semibold" data-keep-words>{l.concern}</span> : null}{l.speciality ? <span className="block">{l.speciality}</span> : null}<span className="block text-slate-600"><span>Asked</span> <span data-keep-words>{dayWord(l.since)}, {clock(l.since)}</span>{l.source ? <>, <span>{l.source}</span></> : null}{l.city ? <span data-keep-words>, {l.city}</span> : null}</span></>);
  if (a) lines.push(<><span className="block text-lg font-semibold" data-keep-words>{dayWord(a.at)}, {clock(a.at)}</span><span className="block" data-keep-words>{a.doctor}</span>{a.type ? <span className="block text-slate-600">{a.type}</span> : null}</>);
  if (f) lines.push(<><span className="block text-lg font-semibold" data-keep-words>{f.title}</span>{f.doctor ? <span className="block" data-keep-words>{f.doctor}</span> : null}<span className="block text-slate-600"><span>Due</span> {dayWord(f.due_on)}{f.from_doctor && f.from_doctor !== f.doctor ? <>, <span>sent by</span> <span data-keep-words>{f.from_doctor}</span></> : null}</span>{f.note ? <span className="block text-slate-600" data-keep-words>{f.note}</span> : null}</>);
  if (c) lines.push(<><span className="block text-lg font-semibold" data-keep-words>{c.procedure ?? 'Admission'}</span>{c.doctor ? <span className="block"><span>Advised by</span> <span data-keep-words>{c.doctor}, {dayWord(c.advised_at)}</span></span> : null}
    {c.planned_on ? <span className="block"><span>Admission date</span> <span data-keep-words>{dayWord(c.planned_on)}</span></span> : null}{c.open ? <span className={`block ${c.estimate_shared ? 'text-slate-600' : 'font-semibold text-amber-800'}`}>{c.estimate_shared ? 'The cost has been explained' : 'The cost has not been explained yet'}</span> : null}{t.code === 'PREOP_CALL' && c.needs_theatre === false ? <span className="block font-medium text-amber-800">No operation is planned. An empty stomach only if the doctor asked for it.</span> : null}</>);
  if (q) lines.push(<><span className="block text-lg font-semibold" data-keep-words>{q.payer}</span><span className="block">{q.status === 'approved' ? 'Approved' : q.status === 'partly_approved' ? 'Approved a part' : q.status === 'refused' ? 'Said no' : 'Has answered'}</span>{q.note ? <span className="block text-slate-600" data-keep-words>{q.note}</span> : null}</>);
  if (tests && tests.length > 0) lines.push(<ul className="space-y-2">{tests.map((x) => <li key={x.id}><span className="block text-lg font-semibold" data-keep-words>{x.name}</span><span className="block text-slate-600"><span>{x.next_step ? NEXT_STEP[x.next_step] : x.place === 'outside' ? 'Said they would do it somewhere else' : 'Advised'}</span>{x.next_step ? null : <span data-keep-words> {dayWord(x.advised_at)}</span>}{x.doctor ? <span data-keep-words>, {x.doctor}</span> : null}</span>{x.doctor_note ? <span className="block" data-keep-words>{x.doctor_note}</span> : null}{x.fasting && !x.next_step ? <span className="block font-medium text-amber-800">Come with an empty stomach</span> : null}</li>)}</ul>);
  if (lines.length === 0) lines.push(<span className="block text-lg font-semibold" data-keep-words>{t.detail ?? t.title}</span>);
  return (
    <section className="border-l-4 border-teal-700 pl-4 text-base">
      {lines.map((x, i) => <div key={i} className={i > 0 ? 'mt-3' : ''}>{x}</div>)}
      {t.note ? <p className="mt-2 text-slate-600" data-keep-words>{t.note}</p> : null}
    </section>
  );
}
