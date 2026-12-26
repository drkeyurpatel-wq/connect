import { cache } from 'react';
import { headers } from 'next/headers';
import { Phone } from 'lucide-react';
import { createAnonClient } from '@/lib/supabase/anon';
import { formatDateIST } from '@/lib/format';
import { nameIn, PUBLIC_WORDS, readBlocks, type Lang } from '@/lib/pages';
import { EnquiryForm, type PublicCentre } from '@/app/enquire/[code]/EnquiryForm';
import { AskUs } from '@/components/public/AskUs';
import { JumpBar } from '@/components/public/JumpBar';
import { PageBlocks, phoneOf } from '@/components/public/PageBlocks';
import { PublicFrame } from '@/components/public/PublicFrame';
import { PageRegisterForm, type PublicCategory } from './PublicForms';

export const dynamic = 'force-dynamic';

type Live = {
  title: string; language: Lang; blocks: unknown; code: string; /** Only when the patient has to choose the hospital. */ centres?: PublicCentre[] | null;
  programme: { name: string; tagline: string | null; start_date: string | null; end_date: string | null; venue_name: string | null; venue_city: string | null; open: boolean; full: boolean; categories: PublicCategory[] } | null;
};

/** One read per request: it also counts the visit. */
const load = cache(async (slug: string): Promise<Live | null> => {
  if (!/^[a-z0-9][a-z0-9-]{2,59}$/.test(slug)) return null;
  const device = /mobile|android|iphone/i.test(headers().get('user-agent') ?? '') ? 'mobile' : 'desktop';
  const { data } = await createAnonClient().schema('crm').rpc('api_landing_page', { p_slug: slug, p_device: device });
  return (data as Live | null) ?? null;
});

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const page = await load(params.slug.toLowerCase());
  return page ? { title: `${page.title} | Health1 Hospitals` } : { title: 'Health1 Hospitals: ask us to call you', robots: { index: false } };
}

/** A public landing page. No sign-in. Only pages that are live can be read; at the address of one that was taken down, or never was, the patient still finds the form. */
export default async function LandingPage({ params, searchParams }: { params: { slug: string }; searchParams: { l?: string } }) {
  const slug = params.slug.toLowerCase();
  const page = await load(slug);
  if (!page) return <AskUs self={`/p/${encodeURIComponent(slug)}`} picked={searchParams.l} gone />;
  const lang: Lang = page.language in PUBLIC_WORDS ? page.language : 'en';
  const w = PUBLIC_WORDS[lang];
  const ev = page.programme;
  const day = (d: string | null) => (d ? formatDateIST(`${d}T12:00:00+05:30`) : '');
  const blocks = readBlocks(page.blocks); const phone = phoneOf(blocks); const head = blocks.some((b) => b.type === 'form');
  const form = ev
    ? (ev.open ? <PageRegisterForm slug={slug} categories={ev.categories} w={w} /> : <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-base text-amber-900">{ev.full ? w.full : w.closed}</p>)
    : <EnquiryForm code={page.code} w={w} lang={lang} centres={page.centres ?? null} page={`/p/${slug}`} />;
  const about = ev ? <p className="rounded-xl border border-line bg-white p-4 text-base"><b className="block font-semibold">{ev.name}</b><span className="block text-slate-700">{day(ev.start_date)}{ev.end_date && ev.end_date !== ev.start_date ? ` – ${day(ev.end_date)}` : ''}{ev.venue_name ? `, ${ev.venue_name}` : ''}{ev.venue_city ? `, ${ev.venue_city}` : ''}</span></p> : null;
  return (
    <PublicFrame lang={lang} wide flush right={phone ? <a href={`tel:${phone}`} className="inline-flex h-11 items-center gap-2 rounded-lg border border-brand px-3.5 text-base font-semibold text-teal-800 hover:bg-teal-50"><Phone className="h-5 w-5" aria-hidden /><span>{w.call}</span></a> : null}>
      <PageBlocks blocks={blocks} lang={lang} form={form} hospitals={(page.centres ?? []).map((c) => nameIn(c, lang))} above={about} />
      {head && !ev ? <JumpBar book={w.book} call={w.call} phone={phone} /> : null}
    </PublicFrame>
  );
}
