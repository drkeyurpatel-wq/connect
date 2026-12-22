import { createAnonClient } from '@/lib/supabase/anon';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Health1 Hospitals', robots: { index: false } };

type P = { language: 'en' | 'gu' | 'hi'; name: string; centre: string; items: { kind: string; url: string | null; title: string; body: string | null }[] };
const W = {
  en: { hello: 'Hello', intro: 'Your doctor\u2019s team sent you this to read.', watch: 'Watch the video', open: 'Open the page', gone: 'This link is no longer in use. Please ask the hospital for a new one.', ask: 'Questions? Please ask your doctor or call the hospital.' },
  gu: { hello: 'નમસ્તે', intro: 'તમારા ડૉક્ટરની ટીમે વાંચવા માટે આ મોકલ્યું છે.', watch: 'વિડિયો જુઓ', open: 'પેજ ખોલો', gone: 'આ લિંક હવે ઉપયોગમાં નથી. કૃપા કરીને હોસ્પિટલ પાસેથી નવી લિંક માંગો.', ask: 'પ્રશ્નો હોય તો તમારા ડૉક્ટરને પૂછો અથવા હોસ્પિટલને ફોન કરો.' },
  hi: { hello: 'नमस्ते', intro: 'आपके डॉक्टर की टीम ने पढ़ने के लिए यह भेजा है.', watch: 'वीडियो देखें', open: 'पेज खोलें', gone: 'यह लिंक अब उपयोग में नहीं है. कृपया अस्पताल से नई लिंक माँगें.', ask: 'सवाल हों तो अपने डॉक्टर से पूछें या अस्पताल को फ़ोन करें.' },
};

/** The patient's leaflets and videos from their signed link, in their language. */
export default async function EducationPage({ params }: { params: { token: string } }) {
  const ok = /^[0-9a-f]{36}$/.test(params.token);
  const { data } = ok ? await createAnonClient().schema('crm').rpc('api_education_page', { p_token: params.token }) : { data: null };
  const p = data as P | null;
  const w = W[p && p.language in W ? p.language : 'en'];
  return (
    <main className="mx-auto min-h-screen max-w-md px-4 py-6">
      <p className="text-2xl font-semibold text-brand">Health1 Hospitals</p>
      {!p ? <p className="mt-6 card p-4 text-lg">{W.en.gone}</p> : (
        <>
          <h1 className="mt-4 page-title">{w.hello}{p.name ? `, ${p.name}` : ''}</h1>
          <p className="text-base text-slate-700">{w.intro}</p>
          <div className="mt-5 space-y-4">
            {p.items.map((i, n) => (
              <article key={n} className="card p-4">
                <h2 className="text-lg font-semibold">{i.title}</h2>
                {i.body ? <p className="mt-2 whitespace-pre-wrap text-base leading-relaxed">{i.body}</p> : null}
                {i.url && /^https:\/\//.test(i.url) ? <a href={i.url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex h-12 items-center rounded-xl bg-brand px-4 text-base font-semibold text-brand-fg">{i.kind === 'video' ? w.watch : w.open}</a> : null}
              </article>
            ))}
          </div>
          <p className="mt-6 text-sm text-slate-600">{w.ask}</p>
        </>
      )}
    </main>
  );
}
