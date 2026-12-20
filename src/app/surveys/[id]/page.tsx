import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { RecoveryCloseForm } from '../SurveyForms';

type Row = {
  id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; consultant_name: string | null; moment: string; score: number; tags: string[];
  comment: string | null; review_url: string | null; taken_at: string; recovery_id: string | null; recovery_status: string | null; recovery_note: string | null; recovery_closed_at: string | null;
};

/** One piece of feedback: the score, the review link to share, and the service recovery case when the score is low. */
export default async function SurveyPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('survey.view') && !permissions.has('survey.take')) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('survey_live')
    .select('id, centre_id, person_id, full_name, health1_id, consultant_name, moment, score, tags, comment, review_url, taken_at, recovery_id, recovery_status, recovery_note, recovery_closed_at')
    .eq('id', params.id).maybeSingle();
  const s = data as Row | null;
  if (!s) {
    return (
      <StaffShell profile={profile} activeRole={role}>
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-base text-emerald-900">Feedback saved. Thank the patient.</p>
        <Link href="/" className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">My work</Link>
      </StaffShell>
    );
  }
  await crm.rpc('log_read', { p_table: 'survey_response', p_row_id: s.id, p_person_id: s.person_id, p_centre_id: s.centre_id });
  const { data: tagRows } = await crm.from('survey_reason_tag').select('code, name');
  const names = new Map(((tagRows ?? []) as { code: string; name: string }[]).map((t) => [t.code, t.name]));
  const low = s.score <= 6;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/surveys" className="text-sm font-medium text-brand">‹ Feedback</Link>
      <section className={`mt-2 rounded-xl border p-4 ${low ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'}`}>
        <p className={`text-3xl font-semibold ${low ? 'text-red-800' : ''}`}>{s.score} <span className="text-base font-normal text-slate-700">of 10</span></p>
        <h1 className="mt-1 break-words text-xl font-semibold">{s.full_name}</h1>
        <p className="text-sm text-slate-700">{s.health1_id}{s.consultant_name ? ` · ${s.consultant_name}` : ''} · {s.moment === 'day30' ? 'Day 30' : 'At discharge'} · {formatDateTimeIST(s.taken_at)}</p>
        {s.tags.length ? <p className="mt-1 break-words text-sm text-slate-800">About: {s.tags.map((c) => names.get(c) ?? c).join(', ')}</p> : null}
        {s.comment ? <p className="mt-1 break-words text-base">“{s.comment}”</p> : null}
        <Link href={`/people/${s.person_id}`} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Patient screen</Link>
      </section>

      {s.review_url && (!low || s.recovery_status === 'closed') ? (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold">Google review</h2>
          <p className="mt-1 text-sm text-slate-700">Ask the patient to leave a review. Show them this link or send it to them.</p>
          <a href={s.review_url} target="_blank" rel="noreferrer" className="mt-2 block break-all rounded-lg bg-slate-100 px-3 py-3 text-base font-medium text-brand">{s.review_url}</a>
        </section>
      ) : null}

      {s.recovery_id ? (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold">Service recovery</h2>
          {s.recovery_status === 'closed' ? (
            <>
              <p className="mt-1 text-sm text-slate-700">Closed {formatDateTimeIST(s.recovery_closed_at)}</p>
              <p className="mt-1 break-words text-base">“{s.recovery_note}”</p>
            </>
          ) : permissions.has('recovery.close') ? (
            <>
              <p className="mb-3 mt-1 text-sm text-slate-700">Call the patient within 24 hours, listen, put it right, then close the case here.</p>
              <RecoveryCloseForm recoveryId={s.recovery_id} />
            </>
          ) : <p className="mt-1 text-sm text-slate-700">The unit head has a task to call this patient within 24 hours.</p>}
        </section>
      ) : null}
    </StaffShell>
  );
}
