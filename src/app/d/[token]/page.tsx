import { createAnonClient } from '@/lib/supabase/anon';
import { documentKindIn } from '@/lib/documents';
import { dayIn } from '@/lib/patient-words';
import { PublicFrame } from '@/components/public/PublicFrame';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Health1 Hospitals', robots: { index: false } };

type Doc = { id: string; title: string; kind: string; added_at: string; mime: string | null };
type Page = { name: string; language: string; centre: string; expires_at: string; documents: Doc[] };

const WORDS = {
  en: { hello: 'Hello', intro: 'Your reports and papers from Health1. Tap one to open or save it.', none: 'Nothing has been shared yet. The hospital will add your papers here.', open: 'Open', photo: 'Photo', pdf: 'PDF', until: 'This link works until', gone: 'This link is no longer in use. Please call the hospital, or ask our team for a new link.', help: 'Something missing? Please call the hospital.' },
  gu: { hello: 'નમસ્તે', intro: 'Health1 તરફથી તમારા રિપોર્ટ અને કાગળો. ખોલવા કે સાચવવા માટે એક પર ટૅપ કરો.', none: 'હજુ કંઈ શેર કરાયું નથી. હોસ્પિટલ તમારા કાગળો અહીં ઉમેરશે.', open: 'ખોલો', photo: 'ફોટો', pdf: 'PDF', until: 'આ લિંક આ તારીખ સુધી ચાલશે', gone: 'આ લિંક હવે ઉપયોગમાં નથી. કૃપા કરીને હોસ્પિટલને ફોન કરો, અથવા નવી લિંક માંગો.', help: 'કંઈ ખૂટે છે? કૃપા કરીને હોસ્પિટલને ફોન કરો.' },
  hi: { hello: 'नमस्ते', intro: 'Health1 से आपकी रिपोर्ट और कागज़. खोलने या सहेजने के लिए किसी एक पर टैप करें.', none: 'अभी कुछ साझा नहीं किया गया है. अस्पताल आपके कागज़ यहाँ जोड़ेगा.', open: 'खोलें', photo: 'फ़ोटो', pdf: 'PDF', until: 'यह लिंक इस तारीख तक चलेगा', gone: 'यह लिंक अब उपयोग में नहीं है. कृपया अस्पताल को फ़ोन करें, या नई लिंक माँगें.', help: 'कुछ छूट गया? कृपया अस्पताल को फ़ोन करें.' },
} as const;

/** A patient's own page from their link: the documents the hospital has shared with them. */
export default async function PatientDocumentsPage({ params }: { params: { token: string } }) {
  const ok = /^[0-9a-f]{36}$/.test(params.token);
  const { data } = ok ? await createAnonClient().schema('crm').rpc('api_document_list', { p_token: params.token }) : { data: null };
  const page = data as Page | null;
  const w = WORDS[(page?.language as keyof typeof WORDS) ?? 'en'] ?? WORDS.en;
  return (
    <PublicFrame lang={page?.language ?? 'en'} centre={page?.centre}>
      {!page ? (
        <p className="mt-6 card p-4 text-lg">{WORDS.en.gone}</p>
      ) : (
        <>
          <h1 className="mt-4 page-title">{w.hello}{page.name ? `, ${page.name}` : ''}</h1>
          <p className="text-base text-slate-700">{w.intro}</p>
          <p className="text-sm text-slate-600">{page.centre}</p>
          {page.documents.length === 0 ? <p className="mt-5 card p-4 text-base">{w.none}</p> : (
            <ul className="mt-5 space-y-3">
              {page.documents.map((d) => (
                <li key={d.id}>
                  <a href={`/d/${params.token}/${d.id}`} rel="noopener" className="card flex min-h-16 items-center justify-between gap-3 p-4">
                    <span>
                      <span className="block text-lg font-semibold">{d.title}</span>
                      <span className="block text-sm text-slate-600">{documentKindIn(d.kind, page.language)} · {dayIn(page.language, d.added_at)} · {d.mime === 'application/pdf' ? w.pdf : w.photo}</span>
                    </span>
                    <span className="shrink-0 rounded-lg bg-brand px-4 py-2 text-base font-semibold text-brand-fg">{w.open}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-6 text-sm text-slate-600">{w.until} {dayIn(page.language, page.expires_at)}. {w.help}</p>
        </>
      )}
    </PublicFrame>
  );
}
