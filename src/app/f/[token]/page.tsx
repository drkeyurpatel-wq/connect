import { createAnonClient } from '@/lib/supabase/anon';
import { kindText, noteText } from '@/lib/family';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Health1 Hospitals', robots: { index: false } };

type P = { language: 'en' | 'gu' | 'hi'; name: string; doctor: string | null; centre: string; admitted_on: string | null; expected_home: string | null; home: boolean;
  updates: { kind: string; note: string | null; at: string }[] };
const W = {
  en: { title: 'Updates about', under: 'Under', admitted: 'Admitted', home: 'Expected to go home', went: 'Has gone home. Wishing a quick recovery.', none: 'No update yet. The team will add one today.', gone: 'This link is no longer in use. Please ask the hospital for a new one.', call: 'For anything urgent, please call the ward or the hospital.' },
  gu: { title: 'માહિતી:', under: 'ડૉક્ટર', admitted: 'દાખલ', home: 'ઘરે જવાની અંદાજિત તારીખ', went: 'ઘરે ગયા છે. જલ્દી સાજા થાઓ.', none: 'હજી કોઈ માહિતી નથી. ટીમ આજે ઉમેરશે.', gone: 'આ લિંક હવે ઉપયોગમાં નથી. કૃપા કરીને હોસ્પિટલ પાસેથી નવી લિંક માંગો.', call: 'કંઈ તાત્કાલિક હોય તો વોર્ડ અથવા હોસ્પિટલને ફોન કરો.' },
  hi: { title: 'जानकारी:', under: 'डॉक्टर', admitted: 'भर्ती', home: 'घर जाने की अनुमानित तारीख', went: 'घर चले गए हैं. जल्दी ठीक हों.', none: 'अभी कोई जानकारी नहीं. टीम आज जोड़ेगी.', gone: 'यह लिंक अब उपयोग में नहीं है. कृपया अस्पताल से नई लिंक माँगें.', call: 'कुछ ज़रूरी हो तो वार्ड या अस्पताल को फ़ोन करें.' },
};
const when = (iso: string) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
const day = (d: string) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }).format(new Date(`${d}T12:00:00+05:30`));

/** The family's page from their signed link: the updates about their patient, newest first, in their language. */
export default async function FamilyPage({ params }: { params: { token: string } }) {
  const ok = /^[0-9a-f]{36}$/.test(params.token);
  const { data } = ok ? await createAnonClient().schema('crm').rpc('api_family_page', { p_token: params.token }) : { data: null };
  const p = data as P | null;
  const lang = p && p.language in W ? p.language : 'en';
  const w = W[lang];
  return (
    <main className="mx-auto min-h-screen max-w-md px-4 py-6">
      <p className="text-2xl font-semibold text-brand">Health1 Hospitals</p>
      {!p ? <p className="mt-6 card p-4 text-lg">{W.en.gone}</p> : (
        <>
          <h1 className="mt-4 page-title">{w.title} {p.name}</h1>
          <p className="text-base text-slate-700">{[p.doctor ? `${w.under}: ${p.doctor}` : null, p.centre].filter(Boolean).join(' · ')}</p>
          <p className="text-sm text-slate-600">{[p.admitted_on ? `${w.admitted} ${when(p.admitted_on)}` : null, p.expected_home && !p.home ? `${w.home} ${day(p.expected_home)}` : null].filter(Boolean).join(' · ')}</p>
          {p.home ? <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-base text-emerald-900">{w.went}</p> : null}
          {p.updates.length === 0 ? <p className="mt-5 card p-4 text-base">{w.none}</p> : (
            <ol className="mt-5 space-y-3">
              {p.updates.map((u, i) => (
                <li key={i} className="card p-4">
                  <p className="text-base font-semibold">{kindText(u.kind, lang)}</p>
                  {u.note ? <p className="mt-1 text-base">{noteText(u.note, lang)}</p> : null}
                  <p className="mt-1 text-sm text-slate-500">{when(u.at)}</p>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-6 text-sm text-slate-600">{w.call}</p>
        </>
      )}
    </main>
  );
}
