import { createAnonClient } from '@/lib/supabase/anon';
import { joinCall } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Health1 Hospitals', robots: { index: false } };

type P = { name: string; language: string; doctor: string | null; centre: string; slot_start: string; status: string; can_join: boolean; too_early: boolean };
const W = {
  en: { hello: 'Hello', with: 'Video consultation with', at: 'at', join: 'Join the video call', early: 'The call opens 15 minutes before the time. Please open this page again then.', over: 'This consultation is over or was changed. Please call the hospital.', gone: 'This link is no longer in use. Please call the hospital.', tip: 'Keep your reports and medicines near you. Use earphones in a quiet room.' },
  gu: { hello: 'નમસ્તે', with: 'વિડિયો કન્સલ્ટેશન', at: 'સમય', join: 'વિડિયો કૉલમાં જોડાઓ', early: 'કૉલ સમયની 15 મિનિટ પહેલાં ખૂલશે. ત્યારે આ પેજ ફરી ખોલો.', over: 'આ કન્સલ્ટેશન પૂરું થયું છે અથવા બદલાયું છે. કૃપા કરીને હોસ્પિટલને ફોન કરો.', gone: 'આ લિંક હવે ઉપયોગમાં નથી. કૃપા કરીને હોસ્પિટલને ફોન કરો.', tip: 'તમારા રિપોર્ટ અને દવાઓ પાસે રાખો. શાંત રૂમમાં ઇયરફોન વાપરો.' },
  hi: { hello: 'नमस्ते', with: 'वीडियो परामर्श', at: 'समय', join: 'वीडियो कॉल से जुड़ें', early: 'कॉल समय से 15 मिनट पहले खुलेगी. तब यह पेज फिर खोलें.', over: 'यह परामर्श खत्म हो गया है या बदल गया है. कृपया अस्पताल को फ़ोन करें.', gone: 'यह लिंक अब उपयोग में नहीं है. कृपया अस्पताल को फ़ोन करें.', tip: 'अपनी रिपोर्ट और दवाइयाँ पास रखें. शांत कमरे में ईयरफ़ोन लगाएँ.' },
};
const when = (iso: string) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

/** The patient's teleconsult page from their signed link: doctor, time, and Join inside the window. */
export default async function TeleconsultPatientPage({ params }: { params: { token: string } }) {
  const ok = /^[0-9a-f]{36}$/.test(params.token);
  const { data } = ok ? await createAnonClient().schema('crm').rpc('api_teleconsult_page', { p_token: params.token }) : { data: null };
  const p = data as P | null;
  const w = W[(p?.language as keyof typeof W) in W ? (p!.language as keyof typeof W) : 'en'];
  return (
    <main className="mx-auto min-h-screen max-w-md px-4 py-6">
      <p className="text-2xl font-semibold text-brand">Health1 Hospitals</p>
      {!p ? <p className="mt-6 card p-4 text-lg">{W.en.gone}</p> : (
        <section className="mt-6 card space-y-3 p-5">
          <h1 className="page-title">{w.hello}{p.name ? `, ${p.name}` : ''}</h1>
          <p className="text-lg">{w.with} {p.doctor ?? p.centre}</p>
          <p className="text-lg font-semibold">{w.at} {when(p.slot_start)}</p>
          {p.can_join ? (
            <form action={joinCall}><input type="hidden" hidden name="token" value={params.token} />
              <button type="submit" className="h-14 w-full rounded-xl bg-brand px-4 text-lg font-semibold text-brand-fg">{w.join}</button>
            </form>
          ) : <p className="rounded-lg bg-amber-50 p-3 text-base text-amber-900">{p.too_early ? w.early : w.over}</p>}
          <p className="text-sm text-slate-600">{w.tip}</p>
        </section>
      )}
    </main>
  );
}
