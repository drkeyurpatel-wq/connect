import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Tabs } from '@/components/line/Tabs';
import { ageSex, DueText, Go, Stub } from '@/components/line/Slip';
import { Ticks, type TickState } from '@/components/line/Ticks';
import { phoneText, type Reason } from '@/lib/answers';
import { clock, dayMonth, dayWord, dueOf } from '@/lib/due';
import { formatRupees } from '@/lib/format';
import { KIND as REQUEST, STATUS as REQUEST_STATUS } from '@/lib/insurance';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import type { PaperCount } from '@/lib/papers';
import { actionFor } from '@/lib/work';
import { OneTap } from '@/components/line/OneTap';
import { agreeCost } from '../actions';
import { AdviceForm, DiscountDecideForm, DiscountRequestForm, EstimateForm, TakeForm, type Pack } from '../CaseForms';
import { Decision } from './Decision';

type Task = { task_id: string; code: string; subject_type: string | null; subject_id: string | null; name: string; detail: string | null; desk: string; staff: string | null; due_at: string | null; attempts: number | null; mine: boolean };
type Estimate = { no: number; kind: string; room_type: string | null; payer_type: string | null; lines: { label: string; amount_paise: string | number }[]; total_paise: number | null; change: number | null; note: string | null; at: string | null; by: string | null; accepted: boolean | null };
type Page = {
  case: {
    id: string; centre_id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; language: string | null; mobile: string | null; mobile_masked: string | null; practice: boolean; what: string | null; procedure_id: string | null; procedure_text: string | null; urgency: string; needs_theatre: boolean;
    doctor: string | null; speciality: string | null; visit_id: string | null; stay_days: number | null; room_type: string | null; special_items: string | null; payer_type: string | null; advised_at: string; planned_on: string | null; missed: boolean; decision: string | null; counsellor_id: string | null; counsellor: string | null; open: boolean;
    lost_reason: string | null; lost_to: string | null; close_note: string | null; closed_at: string | null; estimate_paise: number | null; discount_paise: number;
  };
  ticks: Record<string, TickState>; papers: PaperCount | null; stay: { id: string; status: string; admitted_at: string | null } | null; theatre: { id: string; at: string; name: string | null; status: string } | null; bed: string | null; tasks: Task[]; estimates: Estimate[];
  discounts: { id: string; amount_paise: number; reason: string; status: string; approved_paise: number | null; note: string | null; at: string; by: string | null }[]; talks: { kind: string; note: string | null; decision: string | null; at: string; by: string | null }[];
  insurance: { id: string; kind: string; status: string; payer: string | null; asked_paise: number | null; approved_paise: number | null; sent_at: string | null; decided_at: string | null }[] | null; reasons: Reason[]; can: { money: boolean; work: boolean; approve: boolean; insure: boolean; theatre: boolean; checklist: boolean };
};
type TabKey = 'now' | 'cost' | 'insurance' | 'talks' | 'advice';

const PAYER: Record<string, string> = { cash: 'Self-pay', insurance: 'Insurance', corporate: 'Company', pmjay: 'PMJAY', other_scheme: 'Other scheme' };
const TALK: Record<string, string> = { counselling: 'Talk at the desk', follow_up: 'Follow-up call', consultant_callback: 'The doctor called' };
const SAID: Record<string, string> = { date_given: 'gave a date', thinking: 'still thinking', comparing: 'asking other hospitals', declined: 'said no' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One patient advised an operation or admission: what is ready, what is not, which desk has it, and what the family decided. */
export default async function CasePage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.rpc('case_page', { p_case: params.id });
  const d = data as Page | null;
  if (!d) notFound();
  const c = d.case; const can = d.can; const pending = d.discounts.find((x) => x.status === 'pending');
  const tab: TabKey = (['cost', 'insurance', 'talks', 'advice'] as const).find((t) => t === searchParams.tab) ?? 'now';
  const at = (t: string) => `/cases/${c.id}?tab=${t}`;
  const papers = d.papers; const list = `/cases/${c.id}/checklist`; const myPapers = papers?.desks.find((x) => x.role_id === role?.role_id); const theirs = papers?.desks.filter((x) => x !== myPapers) ?? [];
  const hrefs: Record<string, string> = {
    estimate: at('cost'), ...(d.insurance ? { insurance: at('insurance') } : {}), ...(papers ? { fitness: `${list}#clinical`, room: `${list}#room`, told: `${list}#instructions` } : {}),
    ...(d.theatre ? { theatre: `/ot/${d.theatre.id}` } : can.theatre && c.open ? { theatre: `/ot/new?patient=c:${c.id}` } : {}),
  };
  if (!permissions.has('ot.view')) delete hrefs.theatre;
  const mine = d.tasks.filter((t) => t.mine); const others = d.tasks.filter((t) => !t.mine);
  const act = (t: Task) => actionFor({ task_id: t.task_id, code: t.code, subject_type: t.subject_type, subject_id: t.subject_id, person_id: c.person_id });
  const call = mine.find((t) => act(t).href?.startsWith('/do/'));

  return (
    <div>
      <Link href="/cases" className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">‹ <span className="ml-1">Surgery patients</span></Link>
      <header className="slip">
        <Stub ticket={null} icon="surgery" time={c.planned_on ? dayMonth(c.planned_on) : undefined} tone={c.missed ? 'late' : c.open && c.urgency !== 'planned' ? 'soon' : undefined} />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-8 gap-y-3 p-3 sm:px-5">
          <div className="min-w-0 flex-1 basis-72">
            <h1 className="flex flex-wrap items-baseline gap-x-3"><Link href={`/people/${c.person_id}`} className="page-title break-words underline-offset-4 hover:underline" data-keep-words>{c.name}</Link><span className="text-base text-slate-600" data-keep-words>{[ageSex(c.age, c.sex), c.h1].filter(Boolean).join(', ')}</span></h1>
            <p className="text-lg font-semibold" data-keep-words={c.what ? true : undefined}>{c.what ?? 'What was advised is not filled in'}</p>
            <p className="text-base text-slate-600"><span data-keep-words>{c.doctor}</span>, <span>advised</span> {dayWord(c.advised_at)}{c.counsellor ? <>, <span>counsellor</span> <span data-keep-words>{c.counsellor}</span></> : null}{c.practice ? <>, <span>practice</span></> : null}</p>
            <p className="text-base font-medium">{!c.open ? c.lost_reason ? <span className="text-red-800"><span>Not going ahead</span>: <span>{c.lost_reason}</span>{c.lost_to ? <span data-keep-words>, {c.lost_to}</span> : null}</span> : d.stay ? <Link href={`/inpatients/${d.stay.id}`} className="text-teal-800 underline underline-offset-4">Admitted. Open the stay</Link> : 'Closed'
              : c.missed ? <span className="text-red-700"><span>The admission date has passed</span> ({dayMonth(c.planned_on as string)})</span> : c.planned_on ? <><span>Admission</span> {dayWord(c.planned_on)}</> : <span className="text-amber-800">{c.urgency === 'emergency' ? 'Emergency, no date yet' : c.urgency === 'urgent' ? 'Urgent, no date yet' : 'No date yet'}</span>}</p>
          </div>
          {c.mobile ? <a href={`tel:${c.mobile}`} className="inline-flex min-h-12 items-center rounded-lg border border-slate-300 px-4 text-xl font-bold tracking-wide" data-keep-words>{phoneText(c.mobile)}</a> : null}
        </div>
      </header>

      {can.approve && pending ? <section className="mt-4 rounded-lg border-2 border-amber-400 bg-amber-50 p-4"><h2 className="text-lg font-semibold">A discount waits for your decision</h2><p className="mb-3 mt-1 text-base"><span data-keep-words>{pending.by}</span> <span>asked for</span> <b>{formatRupees(pending.amount_paise)}</b>{d.estimates[0] ? <> <span>off</span> {formatRupees(d.estimates[0].total_paise ?? 0)}</> : null}. <span data-keep-words>{pending.reason}</span></p><DiscountDecideForm caseId={c.id} requestId={pending.id} asked={formatRupees(pending.amount_paise)} /></section> : null}

      <Tabs label="Parts of this page" current={tab} tabs={[
        { key: 'now', label: 'What is ready', href: `/cases/${c.id}` }, { key: 'cost', label: 'Cost', href: at('cost') }, ...(d.insurance && c.payer_type !== 'cash' ? [{ key: 'insurance', label: 'Insurance', href: at('insurance') }] : []),
        { key: 'talks', label: 'Talks', href: at('talks'), n: d.talks.length }, { key: 'advice', label: 'Advice', href: at('advice') },
      ]} />

      {tab === 'now' ? (
        <div className="two">
          <div className="min-w-0 space-y-8">
            <section><Ticks ticks={d.ticks} hrefs={hrefs} say />
              {papers ? <Link href={list} className="flex min-h-14 items-center gap-3 border-b border-slate-200 text-lg font-semibold hover:text-teal-800"><span>All papers</span><span className={`ml-auto text-base font-normal ${papers.late + papers.stuck > 0 ? 'text-red-700' : 'text-slate-600'}`}>{papers.ok} / {papers.total} <span>ready</span>{papers.late > 0 ? <>, {papers.late} <span>late</span></> : null}{papers.stuck > 0 ? <>, {papers.stuck} <span>stuck</span></> : null}</span></Link> : null}</section>
            {d.theatre ? <p className="text-base"><span>Theatre</span>: <span data-keep-words>{d.theatre.name}, {dayWord(d.theatre.at)}, {clock(d.theatre.at)}</span></p> : null}
            {others.length + theirs.length > 0 ? (
              <section><h2 className="text-lg font-semibold">With other desks</h2>
                <ul className="mt-1 divide-y divide-slate-200">
                  {others.map((t) => <li key={t.task_id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 text-base"><span className="min-w-0"><span className="block font-medium" data-keep-words>{t.detail ?? t.name}</span><span className="text-slate-600"><span>{t.desk}</span>{t.staff ? <span data-keep-words>, {t.staff}</span> : null}</span></span><DueText due={dueOf(t.due_at)} /></li>)}
                  {theirs.map((x) => <li key={x.role_id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 text-base"><span><span className="font-medium">{x.desk}</span>, {x.n} <span>{x.n === 1 ? 'paper' : 'papers'}</span></span><DueText due={dueOf(x.due_at)} /></li>)}
                </ul></section>
            ) : null}
          </div>
          <div className="min-w-0 space-y-8">
            {call ? <section className="rounded-lg border-2 border-teal-700 p-4"><p className="text-lg font-semibold">{call.name}</p><p className="mb-3 text-base"><DueText due={dueOf(call.due_at)} />{call.attempts ? <span className="text-slate-600">, <span>tried</span> {call.attempts}</span> : null}</p><Go href={`/do/${call.task_id}`}>Call the patient</Go></section> : null}
            {mine.filter((t) => t !== call).length > 0 || myPapers ? (
              <section><h2 className="text-lg font-semibold">For you</h2>
                <ul className="mt-1 divide-y divide-slate-200">{myPapers ? <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 text-base"><span className="min-w-0 flex-1"><span className="block font-medium">{myPapers.n} <span>{myPapers.n === 1 ? 'paper to get ready' : 'papers to get ready'}</span></span><DueText due={dueOf(myPapers.due_at)} /></span><Go href={list} kind="plain">Open</Go></li> : null}{mine.filter((t) => t !== call).map((t) => { const a = act(t); return <li key={t.task_id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 text-base"><span className="min-w-0 flex-1"><span className="block font-medium" data-keep-words>{t.detail ?? t.name}</span><DueText due={dueOf(t.due_at)} /></span>{a.href && a.href !== `/cases/${c.id}` ? <Go href={a.href} kind="plain">{a.verb}</Go> : t.code === 'CASE_ESTIMATE' ? <Go href={at('cost')} kind="plain">Write it</Go> : null}</li>; })}</ul></section>
            ) : null}
            {can.work ? <section><h2 className="mb-3 text-lg font-semibold">What did the patient or family decide?</h2><Decision key={`${c.planned_on}-${d.talks.length}`} id={c.id} dated={Boolean(c.planned_on)} reasons={d.reasons} /></section> : null}
            {can.work && c.counsellor_id !== profile.staff_id ? <TakeForm caseId={c.id} me={profile.staff_id} /> : null}
          </div>
        </div>
      ) : tab === 'cost' ? <Cost d={d} /> : tab === 'insurance' ? <Insurance d={d} /> : tab === 'talks' ? <Talks d={d} /> : <Advice d={d} />}
    </div>
  );
}

/** The kinds of room this centre has beds for. */
async function roomTypes(centre: string): Promise<string[]> {
  const { data } = await createClient().schema('crm').from('bed').select('room_type').eq('centre_id', centre).eq('active', true).is('deleted_at', null).limit(1000);
  return Array.from(new Set(((data ?? []) as { room_type: string | null }[]).map((b) => b.room_type).filter((r): r is string => Boolean(r)))).sort();
}

async function Cost({ d }: { d: Page }) {
  const c = d.case; const crm = createClient().schema('crm');
  const [{ data: prices }, rooms] = d.can.work && d.can.money ? await Promise.all([crm.from('package_catalogue').select('id, procedure_id, procedure_name, room_type, payer_type, amount_paise, inclusions').eq('centre_id', c.centre_id).order('procedure_name').order('amount_paise').limit(500), roomTypes(c.centre_id)]) : [{ data: [] }, []];
  const packs: Pack[] = ((prices ?? []) as { id: string; procedure_id: string; procedure_name: string; room_type: string; payer_type: string; amount_paise: number; inclusions: string | null }[]).map((p) => ({ id: p.id, procedure_id: p.procedure_id, name: p.procedure_name, room: p.room_type, payer: p.payer_type, amount: Number(p.amount_paise), includes: p.inclusions }));
  const latest = d.estimates[0]; const pending = d.discounts.some((x) => x.status === 'pending');
  return (
    <div className="two">
      <section className="min-w-0">
        {!latest ? <p className="text-lg font-semibold">No cost has been told to the patient yet.</p> : !d.can.money ? (
          <>
            <p className="text-lg font-semibold">The cost was told to the family</p>
            <p className="text-base text-slate-600" data-keep-words>{dayWord(latest.at)}{latest.by ? `, ${latest.by}` : ''}</p>
            <p className={`mt-3 text-lg font-semibold ${latest.accepted ? 'text-teal-800' : 'text-amber-800'}`}>{latest.accepted ? 'The family agreed' : 'The family has not agreed yet'}</p>
          </>
        ) : (
          <>
            <p className="text-3xl font-bold" data-keep-words>{formatRupees((latest.total_paise ?? 0) - c.discount_paise)}</p>
            <p className="text-base text-slate-600">{c.discount_paise > 0 ? <><span>After</span> {formatRupees(c.discount_paise)} <span>discount</span>, </> : null}<span>told</span> {dayWord(latest.at)}{latest.by ? <span data-keep-words>, {latest.by}</span> : null}</p>
            <ul className="mt-4 divide-y divide-slate-200 border-y border-slate-200">{latest.lines.map((l, i) => <li key={i} className="flex justify-between gap-4 py-2 text-base"><span data-keep-words>{l.label}</span><span className="font-medium">{formatRupees(Number(l.amount_paise))}</span></li>)}</ul>
            {latest.note ? <p className="mt-2 text-base text-slate-600" data-keep-words>{latest.note}</p> : null}
            <div className="mt-4 flex flex-wrap items-start gap-2.5">{latest.accepted ? <p className="flex min-h-12 items-center text-lg font-semibold text-teal-800">The family agreed</p> : d.can.work ? <OneTap action={agreeCost} fields={{ case_id: c.id }}>The family agrees</OneTap> : <p className="flex min-h-12 items-center text-lg font-semibold text-amber-800">The family has not agreed yet</p>}<Go href={`/cases/${c.id}/estimate`} kind="plain">Show or print it</Go></div>
            {d.estimates.length > 1 ? <details className="mt-4 text-base"><summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-teal-800">Earlier estimates ({d.estimates.length - 1})</summary><ul className="space-y-1">{d.estimates.slice(1).map((e) => <li key={e.no}>{formatRupees(e.total_paise ?? 0)}, {dayWord(e.at)}{e.by ? <span data-keep-words>, {e.by}</span> : null}</li>)}</ul></details> : null}
          </>
        )}
        {!d.can.money ? <p className="mt-4 max-w-prose text-base text-slate-600">Your role does not show amounts. The counsellor and the billing desk see them and change the estimate.</p> : null}
        {d.discounts.length > 0 ? <div className="mt-6"><h2 className="text-lg font-semibold">Discounts</h2><ul className="mt-1 divide-y divide-slate-200 text-base">{d.discounts.map((x) => <li key={x.id} className="py-2"><b>{formatRupees(x.amount_paise)}</b> <span>{x.status === 'pending' ? 'waits for the unit head' : x.status === 'approved' ? 'approved' : 'refused'}</span>{x.status === 'approved' && x.approved_paise !== x.amount_paise ? <> ({formatRupees(x.approved_paise ?? 0)})</> : null}<span className="block text-slate-600" data-keep-words>{x.reason}{x.note ? `. ${x.note}` : ''}</span></li>)}</ul></div> : null}
      </section>
      {d.can.work && d.can.money ? (
        <section className="min-w-0 space-y-4">
          <details open={!latest} className="rounded-lg border border-slate-300 bg-white p-4"><summary className="min-h-8 cursor-pointer text-lg font-semibold">{latest ? 'Change the estimate' : 'Write the estimate'}</summary><div className="mt-3"><EstimateForm caseId={c.id} hasEarlier={Boolean(latest)} room={c.room_type ?? ''} payer={c.payer_type ?? ''} procedureId={c.procedure_id ?? ''} packs={packs} rooms={rooms} start={latest ? latest.lines.map((l) => ({ label: l.label, amount: String(Number(l.amount_paise) / 100) })) : []} /></div></details>
          {latest && !pending ? <details className="rounded-lg border border-slate-300 bg-white p-4"><summary className="min-h-8 cursor-pointer text-lg font-semibold">Ask for a discount</summary><div className="mt-3"><DiscountRequestForm caseId={c.id} /></div></details> : null}
        </section>
      ) : null}
    </div>
  );
}

function Insurance({ d }: { d: Page }) {
  const rows = d.insurance ?? [];
  return (
    <section className="mt-3 max-w-3xl lg:rounded-lg lg:border lg:border-line lg:bg-white lg:p-4">
      {rows.length === 0 ? <p className="text-lg font-semibold">Nothing has been sent to an insurer yet.</p> : (
        <ul className="divide-y divide-slate-200 border-y border-slate-200">{rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3"><span className="min-w-0 flex-1"><span className="block text-lg font-semibold"><span>{REQUEST[r.kind] ?? r.kind}</span><span data-keep-words>, {r.payer}</span></span>
            <span className="block text-base"><span className="font-medium">{REQUEST_STATUS[r.status] ?? r.status}</span>{r.asked_paise !== null ? <span className="text-slate-600">, <span>asked</span> {formatRupees(r.asked_paise)}</span> : null}{r.approved_paise !== null ? <span className="text-slate-600">, <span>approved</span> {formatRupees(r.approved_paise)}</span> : null}</span></span><Go href={`/cashless/${r.id}`} kind="plain">Open</Go></li>))}</ul>
      )}
      {d.can.insure ? <p className="mt-5"><Go href={`/cashless/new?case=${d.case.id}`} kind={rows.length === 0 ? 'main' : 'plain'}>Start a request</Go></p> : null}
    </section>
  );
}

function Talks({ d }: { d: Page }) {
  return (
    <section className="mt-3 max-w-3xl lg:rounded-lg lg:border lg:border-line lg:bg-white lg:p-4">
      {d.talks.length === 0 ? <p className="text-lg font-semibold text-red-700">Nobody has talked to this patient yet.</p> : (
        <ol className="divide-y divide-slate-200 border-y border-slate-200">{d.talks.map((t, i) => (
          <li key={i} className="flex flex-col gap-x-6 py-3 text-base sm:flex-row"><span className="w-40 shrink-0 text-slate-600" data-keep-words>{dayWord(t.at)}, {clock(t.at)}</span>
            <span className="min-w-0"><span className="font-medium">{TALK[t.kind] ?? t.kind}</span>{t.decision ? <>: <span>{SAID[t.decision]}</span></> : null}{t.note ? <span className="block" data-keep-words>{t.note}</span> : null}{t.by ? <span className="block text-sm text-slate-600" data-keep-words>{t.by}</span> : null}</span></li>))}</ol>
      )}
    </section>
  );
}

async function Advice({ d }: { d: Page }) {
  const c = d.case;
  const [{ data }, rooms] = d.can.work ? await Promise.all([createClient().schema('crm').from('procedure').select('id, name').eq('active', true).is('deleted_at', null).order('name').limit(500), roomTypes(c.centre_id)]) : [{ data: [] }, []];
  const facts = ([['What was advised', c.what], ['What the admission is for', c.needs_theatre ? 'Operation or procedure' : 'Treatment, no operation'], ['Doctor', [c.doctor, c.speciality].filter(Boolean).join(', ')], ['Expected stay', c.stay_days === null ? null : `${c.stay_days} ${c.stay_days === 1 ? 'day' : 'days'}`], ['Room', c.room_type], ['Who pays', c.payer_type ? PAYER[c.payer_type] : null], ['Implant or special items', c.special_items]] as [string, string | null][]).filter(([, v]) => v);
  return (
    <div className="two">
      <dl className="divide-y divide-slate-200 border-y border-slate-200">{facts.map(([k, v]) => <div key={k} className="flex flex-wrap justify-between gap-x-6 py-2.5 text-base"><dt className="text-slate-600">{k}</dt><dd className="font-medium" data-keep-words>{v}</dd></div>)}
        {c.visit_id ? <div className="py-1"><Link href={`/opd/${c.visit_id}`} className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">Open the OPD visit</Link></div> : null}</dl>
      {d.can.work ? <details open={!c.what} className="self-start rounded-lg border border-slate-300 bg-white p-4"><summary className="min-h-8 cursor-pointer text-lg font-semibold">Change the advice</summary><div className="mt-3"><AdviceForm caseId={c.id} rooms={rooms} procedures={((data ?? []) as { id: string; name: string }[]).map((p) => ({ value: p.id, label: p.name }))}
        v={{ procedure_id: c.procedure_id ?? '', procedure_text: c.procedure_text ?? '', urgency: c.urgency, expected_stay_days: c.stay_days === null ? '' : String(c.stay_days), room_type: c.room_type ?? '', special_items: c.special_items ?? '', payer_type: c.payer_type ?? '', needs_theatre: String(c.needs_theatre) }} /></div></details> : null}
    </div>
  );
}
