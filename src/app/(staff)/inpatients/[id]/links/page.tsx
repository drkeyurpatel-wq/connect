import { notFound } from 'next/navigation';
import { Back } from '@/components/line/HeadSlip';
import { clock, dayWord } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { LinkForm } from './LinkForms';

type PLink = { id: string; purpose: string; moment: string | null; expires_at: string; revoked_at: string | null; last_used_at: string | null; uses: number; created_at: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const box = 'rounded-lg border border-slate-300 bg-white p-4';

/** What the patient opens on their own phone: the bedside QR code for requests, and the feedback page. No sign-in. */
export default async function PatientLinks({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const [{ data }, { data: rows }] = await Promise.all([
    crm.from('admission').select('id, status, person:person_id(full_name, health1_id)').eq('id', params.id).is('deleted_at', null).maybeSingle(),
    crm.from('patient_link').select('id, purpose, moment, expires_at, revoked_at, last_used_at, uses, created_at').eq('admission_id', params.id).order('created_at', { ascending: false }).limit(20),
  ]);
  const a = data as unknown as { id: string; status: string; person: { full_name: string; health1_id: string } | null } | null;
  if (!a) notFound();
  const links = (rows ?? []) as PLink[]; const inBed = a.status === 'admitted'; const live = (l: PLink) => !l.revoked_at && Date.parse(l.expires_at) > Date.now();
  return (
    <div>
      <Back href={`/inpatients/${a.id}?part=family`}>Back to the patient</Back>
      <h1 className="page-title">For the patient’s own phone</h1>
      <p className="mt-1 text-lg"><span className="font-semibold" data-keep-words>{a.person?.full_name}</span> <span className="text-slate-600" data-keep-words>{a.person?.health1_id}</span></p>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className={box}><h2 className="text-lg font-semibold">QR code for the bedside</h2><p className="mb-4 mt-1 text-base text-slate-600">The patient scans it to ask for cleaning, a nurse, food or a repair, or about the bill. It stops when the patient goes home.</p>
          {permissions.has('stay.service') && inBed ? <LinkForm admissionId={a.id} purpose="bedside" label="Make the QR code" /> : <p className="text-base">{inBed ? 'The ward makes this.' : 'The patient is not in bed any more.'}</p>}</section>
        <section className={box}><h2 className="text-lg font-semibold">Page for feedback</h2><p className="mb-4 mt-1 text-base text-slate-600">The patient gives a mark from 0 to 10. When it is 6 or less, the unit head is asked to call. It works for 14 days.</p>
          {permissions.has('survey.take') ? <LinkForm admissionId={a.id} purpose="survey" label="Make the link" withMoment /> : <p className="text-base">The patient coordinator makes this.</p>}</section>
      </div>
      {links.length > 0 ? <section className="mt-8 max-w-3xl"><h2 className="text-lg font-semibold">Made before</h2><ul className="mt-1 divide-y divide-slate-200 border-b border-slate-200">{links.map((l) => <li key={l.id} className="flex flex-wrap justify-between gap-x-6 py-2.5 text-base"><span><span className="font-semibold">{l.purpose === 'bedside' ? 'QR code for the bedside' : 'Page for feedback'}</span>, <span>{live(l) ? 'working' : 'stopped'}</span></span><span className="text-slate-600"><span data-keep-words>{dayWord(l.created_at)}, {clock(l.created_at)}</span>, <span>opened</span> {l.uses} <span>times</span></span></li>)}</ul></section> : null}
    </div>
  );
}
