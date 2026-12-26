import { unstable_cache } from 'next/cache';
import { Phone, Siren } from 'lucide-react';
import { createAnonClient } from '@/lib/supabase/anon';

type Numbers = { names: string[]; phone?: string; emergency?: string }[];
/** The numbers of the hospitals change once in years: asked again every five minutes, not with every page. */
const numbers = unstable_cache(async (): Promise<Numbers> => { const { data } = await createAnonClient().schema('crm').rpc('api_hospital_numbers'); return (data ?? []) as Numbers; }, ['hospital-numbers'], { revalidate: 300 });
const W: Record<string, { call: string; emergency: string }> = { en: { call: 'Call the hospital', emergency: 'Emergency' }, gu: { call: 'હોસ્પિટલને ફોન કરો', emergency: 'ઇમરજન્સી' }, hi: { call: 'अस्पताल को फ़ोन करें', emergency: 'इमरजेंसी' } };
const dial = (n: string) => `tel:${n.replace(/[^0-9+]/g, '')}`;

/** The number of the patient's own hospital, one tap away on every page that opens from a link. Nothing is shown while no number is set. */
export async function CallHospital({ centre, lang }: { centre: string; lang: string }) {
  const all = await numbers().catch(() => [] as Numbers); const n = all.find((x) => x.names.includes(centre)); const w = W[lang] ?? W.en; if (!n) return null;
  return (
    <span className="mb-3 flex flex-wrap justify-center gap-2">
      {n.phone ? <a href={dial(n.phone)} className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-brand bg-white px-4 text-base font-semibold text-teal-800"><Phone className="h-5 w-5" aria-hidden /><span>{w.call}</span><span className="tabular-nums">{n.phone}</span></a> : null}
      {n.emergency ? <a href={dial(n.emergency)} className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 text-base font-semibold text-red-800"><Siren className="h-5 w-5" aria-hidden /><span>{w.emergency}</span><span className="tabular-nums">{n.emergency}</span></a> : null}
    </span>
  );
}

/** Every hospital with its number, for a page that belongs to none of them. Nothing is shown while no number is set. */
export async function CallAny({ lang, title }: { lang: string; title: string }) {
  const all = await numbers().catch(() => [] as Numbers); const w = W[lang] ?? W.en; if (all.length === 0) return null; const at = lang === 'gu' ? 1 : lang === 'hi' ? 2 : 0;
  return (
    <section className="mt-5"><h2 className="text-lg font-semibold">{title}</h2><ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-white">{all.map((n) => (
      <li key={n.names[0]} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2"><span className="min-w-0 flex-1 basis-32 text-base font-medium">{(n.names[at] ?? n.names[0]).replace(/^Health1 /, '')}</span>
        {n.phone ? <a href={dial(n.phone)} className="inline-flex min-h-11 items-center gap-2 text-base font-semibold text-teal-800"><Phone className="h-5 w-5" aria-hidden /><span className="sr-only">{w.call}</span><span className="tabular-nums">{n.phone}</span></a> : null}
        {n.emergency ? <a href={dial(n.emergency)} className="inline-flex min-h-11 items-center gap-2 text-base font-semibold text-red-800"><Siren className="h-5 w-5" aria-hidden /><span>{w.emergency}</span><span className="tabular-nums">{n.emergency}</span></a> : null}</li>))}</ul></section>
  );
}
