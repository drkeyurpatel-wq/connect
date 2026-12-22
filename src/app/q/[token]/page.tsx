import { createAnonClient } from '@/lib/supabase/anon';
import { AnswerForm } from './AnswerForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Health1 Hospitals', robots: { index: false } };

type Page = { name: string; language: string; centre: string; day: number; answered: boolean; questionnaire: string;
  questions: { code: string; kind: 'scale' | 'yes_no'; en: string; gu: string | null; hi: string | null }[] };

const W = {
  en: { hello: 'Hello', intro: (d: number) => `It has been about ${d} days since you went home from Health1. A few questions help your doctor see how you are doing. It takes two minutes.`,
    yes: 'Yes', no: 'No', send: 'Send my answers', sending: 'Sending…', worry: 'Anything worrying you? Tell us (optional)', callBack: 'Please call me back',
    thanks: 'Thank you. Your answers have reached your doctor’s team.', thanksCall: 'Thank you. Our team will call you soon.',
    incomplete: 'Please answer every question', answered: 'These questions are already answered. Thank you.', link: 'This link is no longer in use. Please call the hospital.',
    failed: 'Your answers could not be sent. Please try again.', low: 'not at all / none', high: 'fully / worst', gone: 'This link is no longer in use. Please call the hospital.', done: 'You have already answered these questions. Thank you.' },
  gu: { hello: 'નમસ્તે', intro: (d: number) => `Health1 થી ઘરે ગયાને લગભગ ${d} દિવસ થયા છે. થોડા પ્રશ્નોથી તમારા ડૉક્ટરને ખબર પડશે કે તમે કેમ છો. બે મિનિટ લાગશે.`,
    yes: 'હા', no: 'ના', send: 'મારા જવાબ મોકલો', sending: 'મોકલાય છે…', worry: 'કોઈ ચિંતા છે? અમને જણાવો (મરજિયાત)', callBack: 'મને પાછો ફોન કરો',
    thanks: 'આભાર. તમારા જવાબ તમારા ડૉક્ટરની ટીમ સુધી પહોંચી ગયા છે.', thanksCall: 'આભાર. અમારી ટીમ તમને જલ્દી ફોન કરશે.',
    incomplete: 'કૃપા કરીને દરેક પ્રશ્નનો જવાબ આપો', answered: 'આ પ્રશ્નોના જવાબ આપી દીધા છે. આભાર.', link: 'આ લિંક હવે ઉપયોગમાં નથી. કૃપા કરીને હોસ્પિટલને ફોન કરો.',
    failed: 'જવાબ મોકલી શકાયા નહીં. ફરી પ્રયાસ કરો.', low: 'બિલકુલ નહીં', high: 'પૂરેપૂરું / સૌથી વધુ', gone: 'આ લિંક હવે ઉપયોગમાં નથી. કૃપા કરીને હોસ્પિટલને ફોન કરો.', done: 'તમે આ પ્રશ્નોના જવાબ આપી દીધા છે. આભાર.' },
  hi: { hello: 'नमस्ते', intro: (d: number) => `Health1 से घर गए लगभग ${d} दिन हो गए हैं. कुछ सवालों से आपके डॉक्टर को पता चलेगा कि आप कैसे हैं. दो मिनट लगेंगे.`,
    yes: 'हाँ', no: 'नहीं', send: 'मेरे जवाब भेजें', sending: 'भेजा जा रहा है…', worry: 'कोई चिंता है? हमें बताएँ (वैकल्पिक)', callBack: 'मुझे वापस फ़ोन करें',
    thanks: 'धन्यवाद. आपके जवाब आपके डॉक्टर की टीम तक पहुँच गए हैं.', thanksCall: 'धन्यवाद. हमारी टीम आपको जल्द फ़ोन करेगी.',
    incomplete: 'कृपया हर सवाल का जवाब दें', answered: 'इन सवालों के जवाब दिए जा चुके हैं. धन्यवाद.', link: 'यह लिंक अब उपयोग में नहीं है. कृपया अस्पताल को फ़ोन करें.',
    failed: 'जवाब भेजे नहीं जा सके. फिर से कोशिश करें.', low: 'बिल्कुल नहीं', high: 'पूरी तरह / सबसे ज़्यादा', gone: 'यह लिंक अब उपयोग में नहीं है. कृपया अस्पताल को फ़ोन करें.', done: 'आप इन सवालों के जवाब दे चुके हैं. धन्यवाद.' },
};

/** A patient answers their outcome questions on their own phone, from the link the follow-up desk sent. */
export default async function OutcomeQuestionsPage({ params }: { params: { token: string } }) {
  const ok = /^[0-9a-f]{36}$/.test(params.token);
  const { data } = ok ? await createAnonClient().schema('crm').rpc('api_outcome_page', { p_token: params.token }) : { data: null };
  const p = data as Page | null;
  const lang = (p?.language as keyof typeof W) in W ? (p!.language as keyof typeof W) : 'en';
  const w = W[lang];
  return (
    <main className="mx-auto min-h-screen max-w-md px-4 py-6">
      <p className="text-2xl font-semibold text-brand">Health1 Hospitals</p>
      {!p ? <p className="mt-6 card p-4 text-lg">{W.en.gone}</p> : p.answered ? <p className="mt-6 card p-4 text-lg">{w.done}</p> : (
        <>
          <h1 className="mt-4 page-title">{w.hello}{p.name ? `, ${p.name}` : ''}</h1>
          <p className="mt-1 text-base text-slate-700">{w.intro(p.day)}</p>
          <AnswerForm token={params.token} w={{ yes: w.yes, no: w.no, send: w.send, sending: w.sending, worry: w.worry, callBack: w.callBack, thanks: w.thanks, thanksCall: w.thanksCall, incomplete: w.incomplete, answered: w.answered, link: w.link, failed: w.failed, low: w.low, high: w.high }}
            questions={p.questions.map((q) => ({ code: q.code, kind: q.kind, text: (lang === 'gu' ? q.gu : lang === 'hi' ? q.hi : null) ?? q.en }))} />
        </>
      )}
    </main>
  );
}
