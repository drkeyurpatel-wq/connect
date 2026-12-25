import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { OPINION_ADVICE, OPINION_SOURCE, OPINION_STATUS, SHARED_HOW } from '@/lib/opinion';
import { StaffShell } from '@/components/staff/StaffShell';
import { AssignForm, CancelOpinionForm, ShareForm, WriteOpinionForm } from '../OpinionForms';

type O = { id: string; centre_id: string; ref: string; person_id: string; full_name: string; health1_id: string; speciality_name: string | null; consultant_id: string | null;
  consultant_name: string | null; source: string; question: string; current_advice: string | null; status: string; opinion: string | null; advice: string | null;
  opinion_at: string | null; opinion_by_name: string | null; shared_how: string | null; shared_at: string | null; cancel_note: string | null; created_at: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One second-opinion request: the question, the patient's reports, the doctor's opinion, and telling the patient. */
export default async function OpinionPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id) || !permissions.has('opinion.view')) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('second_opinion_live').select('*').eq('id', params.id).maybeSingle();
  const o = data as O | null;
  if (!o) notFound();
  await crm.rpc('log_read', { p_table: 'second_opinion', p_row_id: o.id, p_person_id: o.person_id, p_centre_id: o.centre_id });
  const manage = permissions.has('opinion.manage');
  const { data: me } = o.consultant_id ? await crm.from('consultant').select('id').eq('id', o.consultant_id).eq('staff_id', profile.staff_id).maybeSingle() : { data: null };
  const isDoctor = !!me;
  const [docs, ds] = await Promise.all([
    permissions.has('documents.view') ? crm.from('patient_document').select('id', { count: 'exact', head: true }).eq('person_id', o.person_id).is('deleted_at', null) : Promise.resolve({ count: null }),
    manage && (o.status === 'received' || o.status === 'with_doctor') ? crm.from('consultant').select('id, full_name').eq('centre_id', o.centre_id).eq('active', true).is('deleted_at', null).order('full_name') : Promise.resolve({ data: [] }),
  ]);
  const doctors = ((ds as { data: { id: string; full_name: string }[] | null }).data ?? []).map((d) => ({ id: d.id, name: d.full_name }));
  const docCount = (docs as { count: number | null }).count;
  const st = OPINION_STATUS[o.status] ?? { label: o.status, tone: '' };
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/opinions" className="text-sm font-medium text-brand">‹ Second opinions</Link>
      <section className="mt-2 card p-4">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h1 className="page-title"><Link href={`/people/${o.person_id}`} className="text-brand">{o.full_name}</Link></h1>
          <span className={`rounded-full px-2 py-0.5 text-sm font-medium ${st.tone}`}>{st.label}</span>
        </div>
        <p className="text-sm text-slate-600">{o.health1_id} · {o.ref} · {OPINION_SOURCE[o.source] ?? o.source} · {formatDateTimeIST(o.created_at)}</p>
        <p className="mt-3 text-sm font-medium">The question</p><p className="whitespace-pre-wrap text-base">{o.question}</p>
        {o.current_advice ? <><p className="mt-2 text-sm font-medium">Told elsewhere</p><p className="whitespace-pre-wrap text-base">{o.current_advice}</p></> : null}
        <p className="mt-2 text-sm text-slate-700">{o.speciality_name ? <><span>{o.speciality_name}</span> · </> : null}{o.consultant_name ? <span data-keep-words>{o.consultant_name}</span> : <span>No doctor yet</span>}</p>
        {docCount !== null ? <p className="mt-2 text-sm"><Link href={`/people/${o.person_id}?tab=papers`} className="font-medium text-brand">The patient&apos;s reports ({docCount})</Link></p> : null}
      </section>

      {o.opinion ? (
        <section className="mt-4 card p-4">
          <h2 className="text-base font-semibold">Opinion</h2>
          <p className="mt-1 text-base font-medium">{OPINION_ADVICE[o.advice ?? ''] ?? o.advice}</p>
          <p className="mt-1 whitespace-pre-wrap text-base">{o.opinion}</p>
          <p className="mt-1 text-xs text-slate-600">{o.opinion_by_name} · {o.opinion_at ? formatDateTimeIST(o.opinion_at) : ''}</p>
          {o.shared_at ? <p className="mt-2 text-sm text-emerald-800">Patient told by {SHARED_HOW[o.shared_how ?? ''] ?? o.shared_how}, {formatDateTimeIST(o.shared_at)}.</p> : null}
        </section>
      ) : null}
      {o.status === 'cancelled' ? <p className="mt-4 card p-4 text-sm">Cancelled: {o.cancel_note}</p> : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {manage && (o.status === 'received' || o.status === 'with_doctor') ? (
          <section className="card p-4"><h2 className="mb-2 text-base font-semibold">{o.status === 'received' ? 'Give it to a doctor' : 'Give it to another doctor'}</h2>
            {doctors.length ? <AssignForm id={o.id} doctors={doctors} label={o.status === 'received' ? 'Give to this doctor' : 'Move to this doctor'} /> : <p className="text-sm text-slate-600">No doctors are set up at this centre.</p>}</section>
        ) : null}
        {o.status === 'with_doctor' && (isDoctor || manage) ? (
          <section className="card p-4"><h2 className="mb-2 text-base font-semibold">{isDoctor ? 'Your opinion' : <><span>The opinion, as told by the doctor</span>{o.consultant_name ? <span data-keep-words>: {o.consultant_name}</span> : null}</>}</h2><WriteOpinionForm id={o.id} /></section>
        ) : null}
        {manage && o.status === 'opinion_given' ? <section className="card p-4"><h2 className="mb-2 text-base font-semibold">Tell the patient</h2><ShareForm id={o.id} /></section> : null}
        {manage && ['received', 'with_doctor', 'opinion_given'].includes(o.status) ? <section className="card p-4"><h2 className="mb-2 text-base font-semibold">Cancel</h2><CancelOpinionForm id={o.id} /></section> : null}
      </div>
    </StaffShell>
  );
}
