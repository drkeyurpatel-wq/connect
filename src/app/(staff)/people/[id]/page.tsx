import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { SmallLine } from '@/components/line/Line';
import { State } from '@/components/line/LineRows';
import { ageSex, DueText, Go, Slip, Stub } from '@/components/line/Slip';
import { Tabs } from '@/components/line/Tabs';
import { phoneText } from '@/lib/answers';
import { clock, dayMonth, dayWord, dueOf } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { actionFor, KIND, kindHref } from '@/lib/work';
import { AskDesk } from './AskDesk';
import { FamilyPart, HistoryPart, PapersPart, VisitsPart } from './parts';

type Item = {
  kind: string; stop: string; id: string; what: string | null; doctor: string | null; state: string; state_on: string | null; at: string | null; since: string | null; plan_on: string | null; ticket: string | null; later: boolean; late: boolean; nobody: boolean; days_late: number | null;
  desk: string | null; desk_code: string | null; staff: string | null; task_id: string | null; task_code: string | null; task_subject: string | null; due_at: string | null; attempts: number | null; mine: boolean;
};
type Ask = { id: string; question: string; answer: string | null; status: string; created_at: string; answered_at: string | null; from_desk: string | null; to_desk: string; from_name: string; answered_by: string | null; mine: boolean };
type Page = {
  person: { id: string; name: string; h1: string; age: number | null; sex: string | null; city: string | null; language: string | null; centre_id: string; mobile: string | null; mobile_masked: string | null; is_training: boolean; merged_into_id: string | null; gone: boolean; card: { tier: string; priority: boolean } | null };
  items: Item[]; road: { code: string; name: string; at: string | null }[]; centres: string[]; asks: Ask[]; family: number;
};
type TabKey = 'now' | 'visits' | 'papers' | 'family' | 'history';

const LANGUAGE: Record<string, string> = { en: 'Speaks English', gu: 'Speaks Gujarati', hi: 'Speaks Hindi' };
const STOP_ICON: Record<string, string> = { enquiry: 'leads', appointment: 'appointments', opd: 'opd', tests: 'tests', surgery: 'surgery', bed: 'beds', theatre: 'theatre', home: 'discharge', followup: 'followups' };
/** The right that opens each kind of thing on its own screen. Without it the row still says how it stands. */
const NEED: Record<string, string[]> = {
  lead: ['lead.view'], appointment: ['appointment.view'], daycare: ['daycare.view'], health_check: ['appointment.view'], opd: ['opd.view'], opinion: ['opinion.view'], order: ['order.view', 'opd.view'], case: ['case.view'], insurance: ['cashless.view'],
  stay: ['bed.view'], theatre: ['ot.view'], home: ['bed.view'], followup: ['followup.view'], homecare: ['followup.view', 'discharge.work', 'stay.plan'],
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One patient: where they are on the line, everything that is open, which desk has it and until when. The rest is one tap away. */
export default async function PatientPage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string; steps?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!uuid.test(params.id) || !permissions.has('person.view')) notFound();
  const { data } = await createClient().schema('crm').rpc('patient_page', { p_person: params.id });
  const d = data as Page | null;
  if (!d) notFound();
  const p = d.person; const has = (x: string) => permissions.has(x);
  const tab: TabKey = (['visits', 'papers', 'family', 'history'] as const).find((t) => t === searchParams.tab) ?? (searchParams.steps ? 'history' : 'now');
  const live = !p.merged_into_id && !p.gone;
  const now = d.items.filter((i) => !i.later); const later = d.items.filter((i) => i.later);
  const passed = d.road.filter((s) => s.at).sort((a, b) => Date.parse(b.at as string) - Date.parse(a.at as string));
  const here = now.length > 0 ? Array.from(new Set(now.map((i) => i.stop))) : later.length > 0 ? [later[0].stop] : [];
  const ticket = d.items.find((i) => i.ticket)?.ticket ?? null;
  const centre = role?.centre_id && (d.centres.includes(role.centre_id) || role.centre_id === p.centre_id) ? role.centre_id : d.centres[0] ?? p.centre_id;
  const inside = d.items.some((i) => i.kind === 'stay' || i.kind === 'home'); const inOpd = d.items.some((i) => i.kind === 'opd');
  const quick = !live ? [] : [
    has('appointment.manage') ? { href: `/appointments/new?person=${p.id}`, label: 'Book an appointment' } : null, has('opd.manage') && !inOpd && !inside ? { href: `/opd/walk-in?person=${p.id}`, label: 'Check in to OPD' } : null,
    has('admission.manage') && !inside ? { href: `/admissions/direct?person=${p.id}`, label: 'Admit now' } : null, has('person.edit') ? { href: `/people/${p.id}/edit`, label: 'Change details' } : null,
  ].filter((x): x is { href: string; label: string } => x !== null);
  const part = { id: p.id, centre: p.centre_id, language: p.language, practice: p.is_training, open: live, has };

  return (
    <div>
      <Link href="/people" className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">‹ <span className="ml-1">Find a patient</span></Link>
      <header className="slip">
        <Stub ticket={ticket} icon="find" initials={p.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')} />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-8 gap-y-3 p-3 sm:px-5">
          <div className="min-w-0 flex-1 basis-64">
            <h1 className="flex flex-wrap items-baseline gap-x-3"><span className="page-title break-words" data-keep-words>{p.name}</span><span className="text-lg text-slate-700" data-keep-words>{ageSex(p.age, p.sex)}</span></h1>
            <p className="text-base text-slate-600"><span data-keep-words>{[p.h1, p.city].filter(Boolean).join(', ')}</span>{p.language && LANGUAGE[p.language] ? <>, <span>{LANGUAGE[p.language]}</span></> : null}</p>
            {p.card || p.is_training ? <p className="mt-1 flex flex-wrap gap-2 text-sm font-semibold">{p.card ? <span className="rounded bg-teal-100 px-2 py-0.5 text-teal-900"><span data-keep-words>{p.card.tier}</span> <span>card</span>{p.card.priority ? <>, <span>goes first</span></> : null}</span> : null}{p.is_training ? <span className="rounded bg-slate-200 px-2 py-0.5">Practice record</span> : null}</p> : null}
          </div>
          {p.mobile ? <a href={`tel:${p.mobile}`} className="inline-flex min-h-12 items-center rounded-lg border border-slate-300 px-4 text-xl font-bold tracking-wide" data-keep-words>{phoneText(p.mobile)}</a> : p.mobile_masked ? <span className="text-base text-slate-600" data-keep-words>{p.mobile_masked}</span> : <span className="text-base text-slate-600">No mobile number</span>}
        </div>
      </header>

      {p.merged_into_id ? <p className="mt-4 rounded-lg border-2 border-amber-400 bg-amber-50 p-4 text-base"><span>This record was merged into another one.</span> <Link href={`/people/${p.merged_into_id}`} className="font-semibold underline underline-offset-4">Open the one that was kept</Link></p> : null}

      <div className="mt-5"><SmallLine stops={d.road.map((s) => ({ code: s.code, name: s.name, passed: Boolean(s.at) }))} here={here} /></div>
      <Tabs label="Parts of this page" current={tab} tabs={[
        { key: 'now', label: 'What is open', href: `/people/${p.id}`, n: d.items.length, late: now.some((i) => i.late || i.nobody) ? 1 : 0 }, { key: 'visits', label: 'Visits', href: `/people/${p.id}?tab=visits` },
        { key: 'papers', label: 'Papers', href: `/people/${p.id}?tab=papers` }, { key: 'family', label: 'Family and card', href: `/people/${p.id}?tab=family` }, { key: 'history', label: 'History', href: `/people/${p.id}?tab=history` },
      ]} />

      {tab === 'visits' ? <VisitsPart {...part} /> : tab === 'papers' ? <PapersPart {...part} /> : tab === 'family' ? <FamilyPart {...part} /> : tab === 'history' ? <HistoryPart {...part} steps={searchParams.steps === 'all'} /> : (
        <>
          {now.length > 0 ? <ul className="mt-4 space-y-2.5">{now.map((i) => <OpenItem key={`${i.kind}-${i.id}`} i={i} person={p.id} has={has} />)}</ul> : (
            <p className="mt-6 text-lg"><span className="font-semibold">Nothing needs doing now.</span>{passed[0] ? <span className="block text-base text-slate-600"><span>Last</span>: <span>{passed[0].name}</span>, {dayWord(passed[0].at)}</span> : null}</p>
          )}
          {later.length > 0 ? <section className="mt-8"><h2 className="text-lg font-semibold">Planned</h2><ul className="mt-3 space-y-2.5">{later.map((i) => <OpenItem key={`${i.kind}-${i.id}`} i={i} person={p.id} has={has} />)}</ul></section> : null}

          {d.asks.length > 0 ? (
            <section className="mt-8"><h2 className="text-lg font-semibold">Questions between desks</h2>
              <ul className="mt-2 divide-y divide-slate-200 border-y border-slate-200">{d.asks.map((q) => (
                <li key={q.id} className="py-3 text-base"><p data-keep-words className="font-medium">{q.question}</p>
                  <p className="text-slate-600"><span data-keep-words>{q.from_name}</span> <span>asked</span> <span>{q.to_desk}</span>, {dayWord(q.created_at)}, {clock(q.created_at)}</p>
                  {q.answer ? <p className="mt-1 border-l-4 border-teal-600 pl-3"><span data-keep-words>{q.answer}</span> <span className="text-slate-600" data-keep-words>({q.answered_by}, {dayWord(q.answered_at)})</span></p> : <p className="font-medium text-amber-800">Not answered yet</p>}</li>))}</ul></section>
          ) : null}

          {live ? <section className="mt-8 flex flex-wrap gap-2.5 border-t border-slate-200 pt-5">{quick.map((x) => <Go key={x.href} href={x.href} kind="plain">{x.label}</Go>)}<Go href={`/people/${p.id}/journey`} kind="plain">See the whole journey</Go><AskDesk person={p.id} centre={centre} /></section> : null}
        </>
      )}
    </div>
  );
}

function OpenItem({ i, person, has }: { i: Item; person: string; has: (p: string) => boolean }) {
  const due = dueOf(i.due_at); const red = i.nobody || i.late;
  const act = i.mine && i.task_id && i.task_code ? actionFor({ task_id: i.task_id, code: i.task_code, subject_type: null, subject_id: i.task_subject, person_id: person }) : null;
  // A step that belongs to this desk has the main button. Anything else only opens, for those who may see it.
  const open = kindHref(i.kind, i.id); const may = open && (NEED[i.kind] ?? []).some(has) ? open : null;
  const waiting = i.state === 'Waiting for';
  return (
    <Slip stub={<Stub ticket={i.ticket} icon={STOP_ICON[i.stop] ?? 'work'} tone={red ? 'late' : due?.tone} />}
      side={<>
        {i.nobody ? <span className="block font-semibold text-red-700">Nobody has this</span> : null}
        {!i.nobody ? <DueText due={due} className="block" /> : null}
        {!due && i.late && !i.nobody ? <span className="block font-semibold text-red-700">Late</span> : null}
        {i.desk ? <span className="block text-base text-slate-900">{i.mine ? 'With you' : i.desk}</span> : null}{i.staff && !i.mine ? <span className="block text-sm text-slate-600" data-keep-words>{i.staff}</span> : null}
        {i.attempts ? <span className="block text-sm text-slate-600">Tried {i.attempts} {i.attempts === 1 ? 'time' : 'times'}</span> : null}
      </>}
      action={act?.href && !act.href.startsWith(`/people/${person}`) ? <Go href={act.href}>{act.verb}</Go> : may ? <Go href={may} kind="plain">Open</Go> : null}>
      <span className="block text-lg font-semibold leading-snug">{KIND[i.kind] ?? i.kind}{i.what ? <span className="font-normal" data-keep-words>: {i.what}</span> : null}</span>
      <span className={`block text-base ${red ? 'text-red-800' : 'text-slate-900'}`}>{waiting ? 'Waiting' : <State state={i.state} on={i.state_on} />}{i.at && i.kind === 'appointment' ? <>, {clock(i.at)}</> : null}</span>
      <span className="block text-base text-slate-600"><span data-keep-words>{i.doctor}</span>{i.since && !i.later && i.kind !== 'appointment' ? <>{i.doctor ? ', ' : ''}<span>since</span> {dayMonth(i.since)}</> : null}</span>
    </Slip>
  );
}
