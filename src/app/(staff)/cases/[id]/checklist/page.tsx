import { notFound } from 'next/navigation';
import { Check, Minus } from 'lucide-react';
import { Back, HeadSlip } from '@/components/line/HeadSlip';
import { Stub } from '@/components/line/Slip';
import { clock, dayMonth, dayWord } from '@/lib/due';
import { PAPER_GROUPS, placeOf, type Paper, type PapersPage } from '@/lib/papers';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { ChecklistSync, ItemActions } from '../../ChecklistForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Everything that must be ready before the patient comes in: my desk's part first, then what the other desks still have to do. */
export default async function ChecklistPage({ params }: { params: { id: string } }) {
  const { profile, role } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').rpc('papers_page', { p_case: params.id });
  const d = data as PapersPage | null;
  if (!d) notFound();
  const c = d.case; const s = d.papers; const ok = (i: Paper) => i.status === 'done' || i.status === 'waived';
  const mine = d.can.work ? d.items.filter((i) => !ok(i) && i.role_id === role?.role_id) : []; const others = d.items.filter((i) => !ok(i) && !mine.includes(i)); const ready = d.items.filter(ok);
  const row = (i: Paper) => {
    const place = ok(i) ? null : placeOf(i.auto, d);
    return (
      <li key={i.id} id={i.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3.5 [&:target]:bg-teal-50">
        <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${i.status === 'done' ? 'bg-teal-700 text-white' : i.status === 'waived' ? 'bg-slate-200 text-slate-600' : i.late || i.status === 'blocked' ? 'border-2 border-red-700' : 'border-2 border-slate-400'}`} aria-hidden>{i.status === 'done' ? <Check className="h-4 w-4" strokeWidth={3} /> : i.status === 'waived' ? <Minus className="h-4 w-4" /> : null}</span>
        <span className="min-w-0 flex-1 basis-56"><span className={`block break-words text-lg font-semibold ${ok(i) ? 'text-slate-600' : ''}`}>{i.name}</span>
          {i.note ? <span className="block break-words text-base font-medium" data-keep-words>{i.note}</span> : null}
          <span className="block text-base text-slate-600">{ok(i) ? <><span>{i.status === 'done' ? 'Done' : 'Not needed'}</span>{i.by_app ? <>, <span>ticked by the app</span></> : <span data-keep-words>{i.by ? `, ${i.by}` : ''}</span>} <span data-keep-words>{dayWord(i.done_at)}</span></>
            : <><span>{i.desk}</span>, {i.status === 'blocked' ? <span className="font-semibold text-red-700">stuck</span> : <span className={i.late ? 'font-semibold text-red-700' : ''}><span>{i.late ? 'was due' : 'due'}</span> <span data-keep-words>{dayWord(i.due_at)}, {clock(i.due_at)}</span></span>}</>}</span>
          {place ? <span className="block text-base text-slate-600">{place.say}</span> : null}</span>
        {d.can.work ? <ItemActions itemId={i.id} caseId={c.id} status={i.status} label={i.name} staffId={profile.staff_id} mine={i.role_id === role?.role_id} auto={i.by_app} place={place ? { verb: place.verb, href: place.href } : undefined} /> : null}
      </li>);
  };

  return (
    <div className="max-w-4xl">
      <Back href={d.can.view ? `/cases/${c.id}` : '/'}>{d.can.view ? 'Surgery patient’s page' : 'Back to the list'}</Back>
      <HeadSlip stub={<Stub ticket={null} icon="surgery" time={c.planned_on ? dayMonth(c.planned_on) : undefined} tone={(s?.late ?? 0) > 0 ? 'late' : undefined} />} person={c.person_id} name={c.name} age={c.age} sex={c.sex} h1={c.h1} practice={c.practice}
        side={s ? <p className="text-base"><span className="block text-2xl font-bold">{s.ok} / {s.total}</span><span className="text-slate-600">papers ready</span></p> : null}>
        <p className="text-lg font-semibold" data-keep-words>{[c.what ?? 'Admission', c.doctor].filter(Boolean).join(', ')}</p>
        <p className="text-base">{c.lost ? <span className="font-semibold text-red-700">Not going ahead</span> : c.stay === 'admitted' || c.stay === 'arrived' ? <span>Already in the hospital</span> : c.planned_on ? <><span>Comes in</span> <b data-keep-words>{dayWord(c.planned_on)}</b></> : null}{(s?.late ?? 0) > 0 ? <span className="font-semibold text-red-700">, {s?.late} <span>late</span></span> : null}{(s?.stuck ?? 0) > 0 ? <span className="font-semibold text-red-700">, {s?.stuck} <span>stuck</span></span> : null}</p>
      </HeadSlip>
      {!s ? <p className="mt-5 rounded-lg border border-dashed border-slate-300 p-6 text-base text-slate-600">{c.planned_on ? 'No list of papers fits this patient. An admin sets the lists in Settings, under Pre-admission checklists.' : 'The list starts when the admission date is fixed.'}</p> : (
        <>
          {d.can.work ? <ChecklistSync caseId={c.id} /> : null}
          {ready.length === d.items.length ? <p className="mt-5 rounded-lg bg-teal-50 px-4 py-3 text-lg font-semibold text-teal-900">Everything is ready.</p> : null}
          {mine.length > 0 ? <section className="mt-6"><h2 className="text-lg font-semibold"><span>For your desk</span> <span className="font-normal text-slate-600">{mine.length}</span></h2><ul className="divide-y divide-slate-200 border-b border-slate-200">{mine.map(row)}</ul></section> : null}
          {others.length > 0 ? <h2 className="mt-8 text-lg font-semibold"><span>{mine.length > 0 ? 'What other desks still have to do' : 'Still to do'}</span> <span className="font-normal text-slate-600">{others.length}</span></h2> : null}
          {PAPER_GROUPS.map(([code, title]) => {
            const group = others.filter((i) => i.group === code);
            return group.length === 0 ? <span key={code} id={code} /> : <section key={code} id={code} className="mt-4 scroll-mt-20"><h3 className="text-base font-semibold text-slate-600">{title}</h3><ul className="divide-y divide-slate-200 border-b border-slate-200">{group.map(row)}</ul></section>;
          })}
          {ready.length > 0 && ready.length < d.items.length ? <details className="mt-6"><summary className="inline-flex min-h-11 cursor-pointer items-center text-lg font-semibold"><span>Ready</span>&nbsp;<span className="font-normal text-slate-600">{ready.length}</span></summary><ul className="divide-y divide-slate-200 border-y border-slate-200">{ready.map(row)}</ul></details> : ready.length > 0 ? <ul className="mt-5 divide-y divide-slate-200 border-y border-slate-200">{ready.map(row)}</ul> : null}
        </>)}
    </div>
  );
}
