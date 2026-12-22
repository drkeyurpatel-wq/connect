import QRCode from 'qrcode';
import { createAnonClient } from '@/lib/supabase/anon';
import { formatDateIST, formatRupees } from '@/lib/format';
import { tierStyle, type LoyaltySummary } from '@/lib/loyalty';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Health1 loyalty card', robots: { index: false } };

type Page = LoyaltySummary & {
  card_no: string; status: 'active' | 'expired'; ends_on: string; centre: string; language: string; members: string[];
  recent: { on_date: string; area: string; free_used: string | null; saved_paise: number; points_earned: number }[];
};

const W = {
  en: { card: 'Health1 loyalty card', valid: 'Valid till', ended: 'This card has ended. Please renew it at the hospital.', members: 'On this card', left: 'Left this year',
    consults: 'free consults', checks: 'free health checks', points: 'points', worth: 'worth', off: 'Your discounts', consult: 'consults', tests: 'lab and radiology', stay: 'hospital stays',
    medicine: 'medicines', priority: 'Priority in the OPD queue', recent: 'Recent visits', saved: 'saved', earned: 'points', show: 'Show this card at the reception desk.',
    gone: 'This link is no longer in use. Please ask the hospital for a new one.', next: 'more spending in 12 months moves your card up to', help: 'Helpline',
    area: { opd: 'Consult', diagnostics: 'Tests', inpatient: 'Hospital stay', pharmacy: 'Medicines', health_check: 'Health check' } as Record<string, string> },
  gu: { card: 'Health1 લૉયલ્ટી કાર્ડ', valid: 'માન્ય તારીખ', ended: 'આ કાર્ડની મુદત પૂરી થઈ છે. કૃપા કરીને હોસ્પિટલમાં રિન્યૂ કરાવો.', members: 'આ કાર્ડ પર', left: 'આ વર્ષે બાકી',
    consults: 'મફત કન્સલ્ટ', checks: 'મફત હેલ્થ ચેક', points: 'પોઈન્ટ', worth: 'કિંમત', off: 'તમારું ડિસ્કાઉન્ટ', consult: 'કન્સલ્ટ', tests: 'લેબ અને રેડિયોલોજી', stay: 'હોસ્પિટલ રોકાણ',
    medicine: 'દવાઓ', priority: 'OPDમાં પ્રાથમિકતા', recent: 'તાજેતરની મુલાકાતો', saved: 'બચત', earned: 'પોઈન્ટ', show: 'રિસેપ્શન પર આ કાર્ડ બતાવો.',
    gone: 'આ લિંક હવે ઉપયોગમાં નથી. કૃપા કરીને હોસ્પિટલ પાસે નવી લિંક માંગો.', next: '12 મહિનામાં વધુ ખર્ચથી તમારું કાર્ડ આગળ વધશે:', help: 'હેલ્પલાઇન',
    area: { opd: 'કન્સલ્ટ', diagnostics: 'ટેસ્ટ', inpatient: 'હોસ્પિટલ રોકાણ', pharmacy: 'દવાઓ', health_check: 'હેલ્થ ચેક' } as Record<string, string> },
  hi: { card: 'Health1 लॉयल्टी कार्ड', valid: 'मान्य तारीख', ended: 'इस कार्ड की अवधि पूरी हो गई है. कृपया अस्पताल में रिन्यू कराएँ.', members: 'इस कार्ड पर', left: 'इस साल बाकी',
    consults: 'मुफ़्त परामर्श', checks: 'मुफ़्त हेल्थ चेक', points: 'पॉइंट', worth: 'कीमत', off: 'आपकी छूट', consult: 'परामर्श', tests: 'लैब और रेडियोलॉजी', stay: 'अस्पताल में भर्ती',
    medicine: 'दवाइयाँ', priority: 'OPD में प्राथमिकता', recent: 'हाल की मुलाकातें', saved: 'बचत', earned: 'पॉइंट', show: 'रिसेप्शन पर यह कार्ड दिखाएँ.',
    gone: 'यह लिंक अब उपयोग में नहीं है. कृपया अस्पताल से नई लिंक माँगें.', next: '12 महीनों में और खर्च से आपका कार्ड आगे बढ़ेगा:', help: 'हेल्पलाइन',
    area: { opd: 'परामर्श', diagnostics: 'टेस्ट', inpatient: 'अस्पताल में भर्ती', pharmacy: 'दवाइयाँ', health_check: 'हेल्थ चेक' } as Record<string, string> },
};
const day = (d: string) => formatDateIST(`${d}T12:00:00+05:30`);

/** A family's loyalty card on their phone, from the link the hospital sent: tier, members, what is left, points and recent visits. */
export default async function PatientCardPage({ params }: { params: { token: string } }) {
  const ok = /^[0-9a-f]{36}$/.test(params.token);
  const { data } = ok ? await createAnonClient().schema('crm').rpc('api_loyalty_card', { p_token: params.token }) : { data: null };
  const c = data as Page | null;
  if (!c) {
    return (
      <main className="mx-auto min-h-screen max-w-md px-4 py-6">
        <p className="text-2xl font-semibold text-brand">Health1 Hospitals</p>
        <p className="mt-6 card p-4 text-lg">{W.en.gone}</p>
      </main>
    );
  }
  const w = W[(c.language as keyof typeof W) ?? 'en'] ?? W.en;
  const qr = await QRCode.toString(c.card_no, { type: 'svg', margin: 1, width: 140, errorCorrectionLevel: 'M' });
  const style = tierStyle(c.colour);
  const offs = [
    [w.consult, c.opd_discount_pct], [w.tests, c.diagnostics_discount_pct], [w.stay, c.inpatient_discount_pct], [w.medicine, c.pharmacy_discount_pct],
  ].filter(([, n]) => Number(n) > 0) as [string, number][];
  return (
    <main className="mx-auto min-h-screen max-w-md px-4 py-6">
      <p className="text-2xl font-semibold text-brand">Health1 Hospitals</p>
      <section className={`mt-4 rounded-2xl p-5 shadow ${c.status === 'active' ? style.card : 'bg-slate-300 text-slate-900'}`}>
        <div className="flex items-start justify-between gap-3">
          <span>
            <span className="block text-sm opacity-80">{w.card}</span>
            <span className="block text-3xl font-semibold">{c.tier}</span>
            <span className="mt-1 block text-sm opacity-90">{c.card_no}</span>
          </span>
          <span className="shrink-0 rounded-lg bg-white p-1" dangerouslySetInnerHTML={{ __html: qr }} />
        </div>
        <p className="mt-4 text-lg font-semibold">{c.members.join(', ')}</p>
        <p className="text-sm opacity-90">{c.status === 'active' ? `${w.valid} ${day(c.ends_on)}` : w.ended} · {c.centre}</p>
      </section>
      <p className="mt-2 text-center text-sm text-slate-600">{w.show}</p>

      {c.status === 'active' ? (
        <>
          <section className="mt-4 card p-4">
            <h2 className="text-lg font-semibold">{w.left}</h2>
            <ul className="mt-2 grid grid-cols-3 gap-2 text-center">
              <li><span className="block text-3xl font-semibold">{c.free_consults_left}</span><span className="text-sm">{w.consults}</span></li>
              <li><span className="block text-3xl font-semibold">{c.free_health_checks_left}</span><span className="text-sm">{w.checks}</span></li>
              <li><span className="block text-3xl font-semibold">{c.points}</span><span className="text-sm">{w.points} ({w.worth} {formatRupees(c.points * c.point_value_paise)})</span></li>
            </ul>
          </section>
          <section className="mt-4 card p-4">
            <h2 className="text-lg font-semibold">{w.off}</h2>
            <ul className="mt-2 space-y-1 text-base">
              {offs.map(([label, n]) => <li key={label}>{Number(n)}% · {label}</li>)}
              {c.priority_opd ? <li>{w.priority}</li> : null}
            </ul>
            {c.next_tier && c.next_tier_gap_paise ? <p className="mt-3 text-sm text-slate-700">{formatRupees(c.next_tier_gap_paise)} {w.next} {c.next_tier}.</p> : null}
            {c.helpline ? <p className="mt-3 text-base">{w.help}: <a href={`tel:${c.helpline.replace(/[^0-9+]/g, '')}`} className="font-semibold text-brand">{c.helpline}</a></p> : null}
          </section>
        </>
      ) : null}

      {c.recent.length > 0 ? (
        <section className="mt-4 card p-4">
          <h2 className="text-lg font-semibold">{w.recent}</h2>
          <ul className="mt-2 divide-y divide-slate-100">
            {c.recent.map((r, i) => (
              <li key={i} className="flex justify-between py-2 text-base">
                <span>{w.area[r.area] ?? r.area} · {day(r.on_date)}</span>
                <span className="text-right text-sm text-slate-700">{formatRupees(r.saved_paise)} {w.saved} · +{r.points_earned} {w.earned}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
