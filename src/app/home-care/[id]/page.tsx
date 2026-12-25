import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST, maskMobile } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { HC_REQ_STATUS, serviceText } from '@/lib/homecare';
import { StaffShell } from '@/components/staff/StaffShell';
import { HomeStepForm, VisitButtons } from '../HomeForms';

type R = { id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; admission_id: string | null; services: string[]; address: string; contact_mobile: string | null;
  start_on: string; visits_planned: number; every_days: number; note: string | null; status: string; owner_name: string | null; accepted_at: string | null; done_at: string | null; cancel_reason: string | null; created_at: string };
type V = { id: string; visit_no: number; visit_on: string; status: string; done_at: string | null; note: string | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const V_WORD: Record<string, string> = { planned: 'Planned', done: 'Done', missed: 'Missed', cancelled: 'Cancelled' };

/** One home-care request: what care, where, the visits, and the steps. */
export default async function HomeCareRequestPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('home_care_live').select('*').eq('id', params.id).maybeSingle();
  const r = data as R | null;
  if (!r) notFound();
  const [{ data: vd }, { data: call }] = await Promise.all([
    crm.from('home_care_visit').select('id, visit_no, visit_on, status, done_at, note').eq('request_id', r.id).is('deleted_at', null).order('visit_no'),
    crm.from('task_live').select('id').eq('subject_type', 'home_care_request').eq('subject_id', r.id).eq('task_type_code', 'HOMECARE_CALL').eq('status', 'open').limit(1),
    crm.rpc('log_read', { p_table: 'home_care_request', p_row_id: r.id, p_person_id: r.person_id, p_centre_id: r.centre_id }),
  ]);
  const visits = (vd ?? []) as V[];
  const work = permissions.has('followup.work');
  const st = HC_REQ_STATUS[r.status];
  const today = todayIST();
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/home-care" className="text-sm font-medium text-brand">‹ Home care</Link>
      <section className="mt-2 card p-4">
        <h1 className="page-title"><Link href={`/people/${r.person_id}`} className="text-brand">{r.full_name}</Link></h1>
        <p className="text-sm text-slate-600">{r.health1_id}{r.admission_id ? <> · <Link href={`/inpatients/${r.admission_id}`} className="text-brand">hospital stay</Link></> : null}</p>
        <p className="mt-2"><span className={`rounded-full px-2 py-0.5 text-sm font-medium ${st.tone}`}>{st.label}</span>{r.owner_name ? <span className="ml-2 text-sm text-slate-600">Looked after by {r.owner_name}</span> : null}</p>
        <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-slate-600">Care</dt><dd>{serviceText(r.services)}</dd>
          <dt className="text-slate-600">Address</dt><dd>{r.address}</dd>
          {r.contact_mobile ? <><dt className="text-slate-600">Call before visit</dt><dd>{maskMobile(r.contact_mobile)}</dd></> : null}
          <dt className="text-slate-600">Plan</dt><dd>{r.visits_planned} visit{r.visits_planned > 1 ? 's' : ''}, every {r.every_days === 1 ? 'day' : `${r.every_days} days`}, from {formatDateIST(`${r.start_on}T12:00:00+05:30`)}</dd>
          {r.note ? <><dt className="text-slate-600">Note</dt><dd>{r.note}</dd></> : null}
          {r.cancel_reason ? <><dt className="text-slate-600">Cancelled because</dt><dd>{r.cancel_reason}</dd></> : null}
          <dt className="text-slate-600">Asked</dt><dd>{formatDateTimeIST(r.created_at)}</dd>
        </dl>
        {work && r.status === 'requested' ? <div className="mt-3"><HomeStepForm id={r.id} step="accept" label="Accept and plan the visits" /></div> : null}
        {work && call?.length ? <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3"><p className="mb-2 text-sm font-medium text-amber-900">All visits are over. Call the patient and ask how home care went.</p><HomeStepForm id={r.id} step="call" label="Call done" needNote noteLabel="What did the patient say?" /></div> : null}
      </section>
      {visits.length ? (
        <section className="mt-4 card p-4"><h2 className="text-base font-semibold">Visits</h2>
          <ul className="mt-2 divide-y divide-slate-100">{visits.map((v) => (
            <li key={v.id} className="space-y-2 py-3">
              <p className="text-sm"><span className="font-semibold">Visit {v.visit_no}</span> · {formatDateIST(`${v.visit_on}T12:00:00+05:30`)} · <span className={v.status === 'done' ? 'text-emerald-700' : v.status === 'missed' ? 'text-red-700' : v.visit_on < today ? 'text-amber-700' : ''}>{v.status === 'planned' && v.visit_on < today ? 'Late' : V_WORD[v.status]}</span>{v.note ? ` · ${v.note}` : ''}</p>
              {work && v.status === 'planned' && v.visit_on <= today ? <VisitButtons id={v.id} /> : null}
            </li>))}</ul>
        </section>
      ) : null}
      {work && (r.status === 'requested' || r.status === 'active') ? <section className="mt-4 card p-4"><h2 className="mb-2 text-base font-semibold">Cancel home care</h2><HomeStepForm id={r.id} step="cancel" label="Cancel home care" needNote noteLabel="Why is it cancelled?" tone="danger" /></section> : null}
    </StaffShell>
  );
}
