import { createAnonClient } from '@/lib/supabase/anon';
import { patientWords } from '@/lib/patient-words';
import { SurveyForm } from './SurveyForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Health1 Hospitals', robots: { index: false } };

type Survey = { language?: string; centre?: string; moment: string; answered: boolean; tags: { code: string; name: string }[] };

/** The feedback form a patient opens from a link. No sign-in; one answer per link. */
export default async function SurveyPage({ params }: { params: { token: string } }) {
  const ok = /^[0-9a-f]{36}$/.test(params.token);
  const { data } = ok ? await createAnonClient().schema('crm').rpc('api_patient_survey_open', { p_token: params.token }) : { data: null };
  const s = data as Survey | null;
  const w = patientWords(s?.language);
  return (
    <main lang={s?.language ?? 'en'} className="mx-auto min-h-screen max-w-md bg-slate-50 px-4 py-6">
      <p className="text-2xl font-semibold text-brand">Health1 Hospitals</p>
      {!s ? <p className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-lg">{w.surveyGone}</p>
        : s.answered ? <p className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-lg text-emerald-900">{w.surveyDone}</p> : (
          <>
            <h1 className="mt-4 text-xl font-semibold">{w.surveyTitle}</h1>
            <p className="text-base text-slate-700">{s.centre}</p>
            <div className="mt-4"><SurveyForm token={params.token} tags={s.tags} w={w} /></div>
          </>
        )}
    </main>
  );
}
