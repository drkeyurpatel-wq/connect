import { notFound } from 'next/navigation';
import { Check, Minus } from 'lucide-react';
import { Back, HeadSlip } from '@/components/line/HeadSlip';
import { Stub } from '@/components/line/Slip';
import { clock, dayWord } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { ChecklistSync, ItemActions } from '../../ChecklistForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GROUPS: [string, string][] = [['identity', 'Identity and papers'], ['money', 'Money'], ['clinical', 'Fit for the operation'], ['consent', 'Consent'], ['theatre', 'Theatre'], ['room', 'Room'], ['instructions', 'Told to the patient']];
type Item = { id: string; group_code: string; name: string; owner_role_id: string; owner_role_name: string; due_at: string; status: string; note: string | null; done_at: string | null; done_by_name: string | null; is_late: boolean };
type Head = { id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; procedure_name: string | null; consultant_name: string; planned_admission_on: string | null; lost_reason_name: string | null };

/** Everything that must be ready before the patient comes in: my desk's part first, then what the other desks still have to do. */
export default async function ChecklistPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const [{ data: found }, summary, items] = await Promise.all([
    crm.from('admission_case_live').select('id, centre_id, person_id, full_name, health1_id, procedure_name, consultant_name, planned_admission_on, lost_reason_name').eq('id', params.id).maybeSingle(),
    crm.from('checklist_summary').select('items_total, items_ok, items_blocked, items_late').eq('admission_case_id', params.id).maybeSingle(),
    crm.from('checklist_item_live').select('id, group_code, name, owner_role_id, owner_role_name, due_at, status, note, done_at, done_by_name, is_late').eq('admission_case_id', params.id).order('display_order').limit(200),
    crm.rpc('log_read', { p_table: 'checklist_instance', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id }),
  ]);
  let k = found as Head | null;
  // Ward and theatre desks own parts of the list without seeing the case itself: the heading then comes from the list and the stay.
  if (!k && permissions.has('checklist.work')) {
    const [{ data: inst }, { data: stay }] = await Promise.all([
      crm.from('checklist_instance').select('centre_id, admit_on').eq('admission_case_id', params.id).is('deleted_at', null).maybeSingle(),
      crm.from('admission').select('person_id').eq('admission_case_id', params.id).is('deleted_at', null).limit(1).maybeSingle(),
    ]);
    if (inst) {
      const pid = (stay as { person_id: string } | null)?.person_id ?? null; const { data: pe } = pid ? await crm.from('person').select('full_name, health1_id').eq('id', pid).maybeSingle() : { data: null }; const who = pe as { full_name: string; health1_id: string } | null;
      k = { id: params.id, centre_id: (inst as { centre_id: string }).centre_id, person_id: pid ?? '', full_name: who?.full_name ?? 'Patient', health1_id: who?.health1_id ?? '', procedure_name: null, consultant_name: '', planned_admission_on: (inst as { admit_on: string | null }).admit_on, lost_reason_name: null };
    }
  }
  if (!k) notFound();
  const s = summary.data as { items_total: number; items_ok: number; items_blocked: number; items_late: number } | null; const rows = (items.data ?? []) as Item[];
  const canWork = permissions.has('checklist.work') && !k.lost_reason_name; const ok = (i: Item) => i.status === 'done' || i.status === 'waived';
  const mine = canWork ? rows.filter((i) => !ok(i) && i.owner_role_id === role?.role_id) : []; const others = rows.filter((i) => !ok(i) && !mine.includes(i)); const ready = rows.filter(ok);
  const row = (i: Item) => (
    <li key={i.id} id={i.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3.5 [&:target]:bg-teal-50">
      <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${i.status === 'done' ? 'bg-teal-700 text-white' : i.status === 'waived' ? 'bg-slate-200 text-slate-600' : i.is_late || i.status === 'blocked' ? 'border-2 border-red-700' : 'border-2 border-slate-400'}`} aria-hidden>{i.status === 'done' ? <Check className="h-4 w-4" strokeWidth={3} /> : i.status === 'waived' ? <Minus className="h-4 w-4" /> : null}</span>
      <span className="min-w-0 flex-1 basis-56"><span className={`block break-words text-lg font-semibold ${ok(i) ? 'text-slate-600' : ''}`}>{i.name}</span>
        <span className="block text-base text-slate-600"><span>{i.owner_role_name}</span>, {i.status === 'done' ? <><span>done</span> <span data-keep-words>{dayWord(i.done_at)}{i.done_by_name ? `, ${i.done_by_name}` : ''}</span></> : i.status === 'waived' ? <span>not needed</span> : i.status === 'blocked' ? <span className="font-semibold text-red-700">stuck</span> : <span className={i.is_late ? 'font-semibold text-red-700' : ''}><span>{i.is_late ? 'was due' : 'due'}</span> <span data-keep-words>{dayWord(i.due_at)}, {clock(i.due_at)}</span></span>}</span>
        {i.note ? <span className="block break-words text-base" data-keep-words>{i.note}</span> : null}</span>
      {canWork ? <ItemActions itemId={i.id} caseId={params.id} status={i.status} label={i.name} staffId={profile.staff_id} mine={i.owner_role_id === role?.role_id} /> : null}
    </li>);

  return (
    <div className="max-w-4xl">
      <Back href={permissions.has('case.view') ? `/cases/${k.id}` : '/'}>{permissions.has('case.view') ? 'Surgery patient’s page' : 'Back to the list'}</Back>
      <HeadSlip stub={<Stub ticket={null} icon="surgery" tone={(s?.items_late ?? 0) > 0 ? 'late' : undefined} />} person={k.person_id || null} name={k.full_name} h1={k.health1_id}
        side={s ? <p className="text-base"><span className="block text-2xl font-bold">{s.items_ok} / {s.items_total}</span><span className="text-slate-600">ready</span></p> : null}>
        <p className="text-lg font-semibold" data-keep-words>{[k.procedure_name ?? 'Admission', k.consultant_name].filter(Boolean).join(', ')}</p>
        <p className="text-base">{k.planned_admission_on ? <><span>Comes in</span> <b data-keep-words>{dayWord(k.planned_admission_on)}</b></> : null}{(s?.items_late ?? 0) > 0 ? <span className="font-semibold text-red-700">, {s?.items_late} <span>late</span></span> : null}{(s?.items_blocked ?? 0) > 0 ? <span className="font-semibold text-red-700">, {s?.items_blocked} <span>stuck</span></span> : null}</p>
      </HeadSlip>
      {!s ? <p className="mt-5 rounded-lg border border-dashed border-slate-300 p-6 text-base text-slate-600">{k.planned_admission_on ? 'No list of papers fits this patient. An admin sets the lists in Settings, under Pre-admission checklists.' : 'The list starts when the admission date is fixed.'}</p> : (
        <>
          {canWork ? <ChecklistSync caseId={k.id} /> : null}
          {ready.length === rows.length ? <p className="mt-5 rounded-lg bg-teal-50 px-4 py-3 text-lg font-semibold text-teal-900">Everything is ready.</p> : null}
          {mine.length > 0 ? <section className="mt-6"><h2 className="text-lg font-semibold"><span>For your desk</span> <span className="font-normal text-slate-600">{mine.length}</span></h2><ul className="divide-y divide-slate-200 border-b border-slate-200">{mine.map(row)}</ul></section> : null}
          {others.length > 0 && mine.length > 0 ? <h2 className="mt-8 text-lg font-semibold">What other desks still have to do</h2> : null}
          {GROUPS.map(([code, title]) => {
            const group = others.filter((i) => i.group_code === code);
            return group.length === 0 ? <span key={code} id={code} /> : <section key={code} id={code} className="mt-5 scroll-mt-20"><h3 className="text-base font-semibold text-slate-600"><span>{title}</span> {group.length}</h3><ul className="divide-y divide-slate-200 border-b border-slate-200">{group.map(row)}</ul></section>;
          })}
          {ready.length > 0 && ready.length < rows.length ? <details className="mt-6"><summary className="inline-flex min-h-11 cursor-pointer items-center text-lg font-semibold"><span>Ready</span>&nbsp;<span className="font-normal text-slate-600">{ready.length}</span></summary><ul className="divide-y divide-slate-200 border-y border-slate-200">{ready.map(row)}</ul></details> : ready.length > 0 ? <ul className="mt-5 divide-y divide-slate-200 border-y border-slate-200">{ready.map(row)}</ul> : null}
        </>)}
    </div>
  );
}
