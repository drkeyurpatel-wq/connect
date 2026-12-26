import QRCode from 'qrcode';
import { createAnonClient } from '@/lib/supabase/anon';
import { whenIn } from '@/lib/patient-words';
import { slotsText } from '@/lib/visitor';
import { siteOrigin } from '@/lib/site';
import { PublicFrame } from '@/components/public/PublicFrame';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Health1 visitor pass', robots: { index: false } };

type P = { name: string; kind: string; code: string; patient: string; language: string | null; ward: string | null; bed: string | null; centre: string; slots: string | null; max_visitors: number | null; expires_at: string; works: boolean };
const W = {
  en: { attendant: 'Attendant pass', visitor: 'Visitor pass', visiting: 'Visiting', bed: 'bed', show: 'Show this at the gate. Pass code', any: 'You may come and go at any time while the patient is in hospital.', hours: 'Visiting hours', upTo: (n: number) => `At most ${n} at the bedside`, until: 'Works until', over: 'This pass is no longer in use. Please ask at the front desk.', unknown: 'This pass is not known. Please ask at the hospital front desk.' },
  gu: { attendant: 'સંબંધીનો પાસ', visitor: 'મુલાકાતીનો પાસ', visiting: 'મળવાનું છે', bed: 'બેડ', show: 'ગેટ પર આ બતાવો. પાસ કોડ', any: 'દર્દી હોસ્પિટલમાં હોય ત્યાં સુધી તમે ગમે ત્યારે આવી-જઈ શકો છો.', hours: 'મળવાનો સમય', upTo: (n: number) => `બેડ પાસે વધુમાં વધુ ${n} વ્યક્તિ`, until: 'આ સમય સુધી ચાલશે:', over: 'આ પાસ હવે ચાલતો નથી. કૃપા કરીને ફ્રન્ટ ડેસ્ક પર પૂછો.', unknown: 'આ પાસ ઓળખાતો નથી. કૃપા કરીને હોસ્પિટલના ફ્રન્ટ ડેસ્ક પર પૂછો.' },
  hi: { attendant: 'परिजन का पास', visitor: 'मुलाक़ाती का पास', visiting: 'मिलना है', bed: 'बेड', show: 'गेट पर यह दिखाएँ. पास कोड', any: 'मरीज़ के अस्पताल में रहने तक आप कभी भी आ-जा सकते हैं.', hours: 'मिलने का समय', upTo: (n: number) => `बेड के पास ज़्यादा से ज़्यादा ${n} लोग`, until: 'इस समय तक चलेगा:', over: 'यह पास अब नहीं चलता. कृपया फ्रंट डेस्क पर पूछें.', unknown: 'यह पास पहचाना नहीं गया. कृपया अस्पताल के फ्रंट डेस्क पर पूछें.' },
};

/** The visitor's own pass: QR code to show at the gate, the pass code, the ward and bed, and visiting hours; in the language of the patient's family. */
export default async function VisitorPassPage({ params }: { params: { token: string } }) {
  const token = /^[0-9a-f]{36}$/.test(params.token) ? params.token : '';
  const { data } = token ? await createAnonClient().schema('crm').rpc('api_visitor_pass', { p_token: token }) : { data: null };
  const p = data as P | null; const lang = p?.language === 'gu' || p?.language === 'hi' ? p.language : 'en'; const w = W[lang];
  if (!p) return <PublicFrame><p className="mt-6 card p-4 text-base">{w.unknown}</p></PublicFrame>;
  const qr = await QRCode.toString(`${siteOrigin()}/g/${token}`, { type: 'svg', margin: 1, width: 220, errorCorrectionLevel: 'M' });
  return (
    <PublicFrame lang={lang} centre={p.centre}>
      <section className="card mt-4 p-5 text-center">
        <p className="text-sm text-slate-600">{p.centre}</p>
        <h1 className="mt-1 text-2xl font-semibold">{p.kind === 'attendant' ? w.attendant : w.visitor}</h1>
        <p className="mt-1 text-lg">{p.name}</p>
        <p className="text-base text-slate-700">{w.visiting}: {p.patient}</p>
        {p.ward ? <p className="text-base text-slate-700">{p.ward}{p.bed ? <>, <span className="whitespace-nowrap">{w.bed} {p.bed}</span></> : null}</p> : null}
        {p.works ? (
          <>
            <div className="qr-box mx-auto mt-4 w-56 max-w-full" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="mt-2 text-sm text-slate-600">{w.show} <span className="whitespace-nowrap font-mono text-lg font-bold text-slate-900">{p.code}</span></p>
            {p.kind === 'attendant' ? <p className="mt-3 text-base">{w.any}</p> : <><p className="mt-3 text-base"><b className="font-semibold">{w.hours}:</b> {slotsText(p.slots, lang)}</p>{p.max_visitors ? <p className="text-base">{w.upTo(p.max_visitors)}</p> : null}<p className="mt-1 text-sm text-slate-600">{w.until} {whenIn(lang, p.expires_at)}</p></>}
          </>
        ) : <p className="mt-4 rounded-lg bg-amber-50 p-3 text-base text-amber-900">{w.over}</p>}
      </section>
    </PublicFrame>
  );
}
