import { createAnonClient } from '@/lib/supabase/anon';
import { formatTimeIST } from '@/lib/format';
import { patientWords } from '@/lib/patient-words';
import { BedsideForm } from './BedsideForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Health1 Hospitals', robots: { index: false } };

type Bedside = { ended: boolean; language?: string; centre?: string; bed?: string | null; types?: { code: string; name: string }[]; open?: { name: string; at: string }[] };

/** The bedside page a patient or attendant opens from the QR code. No sign-in and no name on screen; the link is the key. */
export default async function BedsidePage({ params }: { params: { token: string } }) {
  const ok = /^[0-9a-f]{36}$/.test(params.token);
  const { data } = ok ? await createAnonClient().schema('crm').rpc('api_patient_bedside', { p_token: params.token }) : { data: null };
  const b = data as Bedside | null;
  const w = patientWords(b?.language);
  return (
    <main lang={b?.language ?? 'en'} className="mx-auto min-h-screen max-w-md bg-slate-50 px-4 py-6">
      <p className="text-2xl font-semibold text-brand">Health1 Hospitals</p>
      {!b ? <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-lg text-amber-900">{w.gone}</p>
        : b.ended ? <p className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-lg">{w.ended}</p> : (
          <>
            <h1 className="mt-4 text-xl font-semibold">{w.bedTitle}</h1>
            <p className="text-base text-slate-700">{[b.centre, b.bed ? `${w.bed} ${b.bed}` : null].filter(Boolean).join(' · ')}</p>
            <p className="mt-1 text-base text-slate-700">{w.tap}</p>
            {(b.open ?? []).length > 0 ? (
              <p className="mt-3 rounded-xl border border-slate-200 bg-white p-3 text-base"><span className="font-medium">{w.waiting}:</span> {(b.open ?? []).map((o) => `${o.name} (${formatTimeIST(o.at)})`).join(', ')}</p>
            ) : null}
            <div className="mt-4"><BedsideForm token={params.token} types={b.types ?? []} w={w} /></div>
            <p className="mt-6 text-base font-medium text-red-800">{w.urgent}</p>
          </>
        )}
    </main>
  );
}
