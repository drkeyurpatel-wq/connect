import { createAnonClient } from '@/lib/supabase/anon';
import { formatDateIST } from '@/lib/format';
import { SendForm } from './SendForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Health1 Hospitals', robots: { index: false } };

type Patient = { name: string; sent_on: string; note: string | null; shared: boolean; status: 'home' | 'admitted' | 'seen' | 'appointment' | 'contacting' | null; status_on: string | null };
type Page = { name: string; clinic: string | null; centre: string; patients: Patient[] };

const day = (d: string) => formatDateIST(`${d.slice(0, 10)}T12:00:00+05:30`);
function statusText(p: Patient): { text: string; tone: string } {
  if (!p.shared) return { text: 'Received. The patient did not agree to share updates.', tone: 'bg-slate-100 text-slate-700' };
  const on = p.status_on ? ` on ${day(p.status_on)}` : '';
  switch (p.status) {
    case 'home': return { text: `Treated and went home${on}`, tone: 'bg-emerald-100 text-emerald-900' };
    case 'admitted': return { text: `Admitted${on}`, tone: 'bg-sky-100 text-sky-900' };
    case 'seen': return { text: `Seen by our doctor${on}`, tone: 'bg-sky-100 text-sky-900' };
    case 'appointment': return { text: `Appointment${on}`, tone: 'bg-amber-100 text-amber-900' };
    default: return { text: 'We are in touch with them', tone: 'bg-amber-100 text-amber-900' };
  }
}

/** A referring doctor's own page from their link: send a patient, and see how the patients they sent are doing where the patient agreed. */
export default async function ReferrerLinkPage({ params }: { params: { token: string } }) {
  const ok = /^[0-9a-f]{36}$/.test(params.token);
  const { data } = ok ? await createAnonClient().schema('crm').rpc('api_referrer_page', { p_token: params.token }) : { data: null };
  const page = data as Page | null;
  return (
    <main className="mx-auto min-h-screen max-w-md bg-slate-50 px-4 py-6">
      <p className="text-2xl font-semibold text-brand">Health1 Hospitals</p>
      {!page ? (
        <p className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-lg">This link is no longer in use. Please call the hospital, or ask our team for a new link.</p>
      ) : (
        <>
          <h1 className="mt-4 text-xl font-semibold">Welcome, {page.name}</h1>
          <p className="text-base text-slate-700">{[page.clinic, page.centre].filter(Boolean).join(' · ')}</p>
          <section className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-lg font-semibold">Send a patient</h2>
            <SendForm token={params.token} />
          </section>
          <section className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-lg font-semibold">Patients you sent ({page.patients.length})</h2>
            <p className="text-sm text-slate-600">The last six months. Only patients who agreed show how they are doing.</p>
            {page.patients.length === 0 ? <p className="mt-3 text-base text-slate-700">None yet.</p> : (
              <ul className="mt-3 space-y-2">
                {page.patients.map((p, i) => {
                  const s = statusText(p);
                  return (
                    <li key={i} className="rounded-lg border border-slate-200 p-3">
                      <span className="block text-base font-semibold">{p.name} <span className="font-normal text-slate-600">· sent {day(p.sent_on)}</span></span>
                      {p.note ? <span className="block break-words text-sm text-slate-700">{p.note}</span> : null}
                      <span className={`mt-1 inline-block rounded-full px-3 py-1 text-sm font-medium ${s.tone}`}>{s.text}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
