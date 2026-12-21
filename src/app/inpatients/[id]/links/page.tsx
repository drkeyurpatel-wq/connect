import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { LinkForm } from './LinkForms';

type PLink = { id: string; purpose: string; moment: string | null; expires_at: string; revoked_at: string | null; last_used_at: string | null; uses: number; created_at: string };

/** Links for the patient: the bedside QR code for requests, and a feedback link. The patient opens them without signing in. */
export default async function PatientLinks({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('admission').select('id, status, person:person_id(full_name, health1_id)').eq('id', params.id).is('deleted_at', null).maybeSingle();
  const a = data as unknown as { id: string; status: string; person: { full_name: string; health1_id: string } | null } | null;
  if (!a) notFound();
  const { data: rows } = await crm.from('patient_link').select('id, purpose, moment, expires_at, revoked_at, last_used_at, uses, created_at').eq('admission_id', a.id).order('created_at', { ascending: false }).limit(20);
  const links = (rows ?? []) as PLink[];
  const canBed = permissions.has('stay.service') && a.status === 'admitted';
  const canSurvey = permissions.has('survey.take');
  const live = (l: PLink) => !l.revoked_at && new Date(l.expires_at).getTime() > Date.now();
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/inpatients/${a.id}`} className="text-sm font-medium text-brand">‹ {a.person?.full_name ?? 'Patient'}</Link>
      <h1 className="mt-2 text-xl font-semibold">Links for the patient</h1>
      <p className="text-sm text-slate-700">{a.person?.health1_id}. The patient opens these on their own phone, with no sign-in and no code by SMS. Treat a link like a key: give it only to the patient or their attendant.</p>
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold">Bedside QR code</h2>
        <p className="mt-1 text-sm text-slate-700">The patient or attendant scans it to ask for housekeeping, a nurse, food, a repair, or to ask about the bill or the doctor. It stops working when the patient goes home.</p>
        {canBed ? <div className="mt-3"><LinkForm admissionId={a.id} purpose="bedside" label="Make the bedside QR code" /></div> : <p className="mt-2 text-sm text-slate-600">{a.status === 'admitted' ? 'Your role cannot make this.' : 'The patient is not in a bed.'}</p>}
      </section>
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold">Feedback link</h2>
        <p className="mt-1 text-sm text-slate-700">The patient gives a score from 0 to 10 themselves. A score of 6 or lower opens a service recovery case, as when staff record it. The link takes one answer and works for 14 days.</p>
        {canSurvey ? <div className="mt-3"><LinkForm admissionId={a.id} purpose="survey" label="Make the feedback link" withMoment /></div> : <p className="mt-2 text-sm text-slate-600">Your role cannot make this.</p>}
      </section>
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold">Links made so far ({links.length})</h2>
        {links.length === 0 ? <p className="mt-1 text-sm text-slate-600">None yet.</p> : (
          <ul className="mt-2 space-y-2">
            {links.map((l) => (
              <li key={l.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                <span className="block font-medium">{l.purpose === 'bedside' ? 'Bedside QR code' : `Feedback link (${l.moment === 'day30' ? 'day 30' : 'going home'})`} · {live(l) ? 'working' : 'switched off'}</span>
                <span className="block text-slate-700">Made {formatDateTimeIST(l.created_at)} · opened {l.uses} {l.uses === 1 ? 'time' : 'times'}{l.last_used_at ? `, last ${formatDateTimeIST(l.last_used_at)}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </StaffShell>
  );
}
