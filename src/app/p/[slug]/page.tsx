import { cache } from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { createAnonClient } from '@/lib/supabase/anon';
import { formatDateIST } from '@/lib/format';
import { PUBLIC_WORDS, readBlocks, type Lang } from '@/lib/pages';
import { PageBlocks } from '@/components/public/PageBlocks';
import { PageEnquiryForm, PageRegisterForm, type PublicCategory } from './PublicForms';

export const dynamic = 'force-dynamic';

type Live = {
  title: string; language: Lang; blocks: unknown; code: string;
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
  return { title: page ? `${page.title} | Health1 Hospitals` : 'Health1 Hospitals' };
}

/** A public landing page. No sign-in. Only pages that are live can be opened. */
export default async function LandingPage({ params }: { params: { slug: string } }) {
  const slug = params.slug.toLowerCase();
  const page = await load(slug);
  if (!page) notFound();
  const lang: Lang = page.language in PUBLIC_WORDS ? page.language : 'en';
  const w = PUBLIC_WORDS[lang];
  const ev = page.programme;
  const day = (d: string | null) => (d ? formatDateIST(`${d}T12:00:00+05:30`) : '');
  const form = ev
    ? (ev.open ? <PageRegisterForm slug={slug} categories={ev.categories} w={w} /> : <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-base text-amber-900">{ev.full ? w.full : w.closed}</p>)
    : <PageEnquiryForm code={page.code} w={w} />;
  return (
    <main lang={lang} className="mx-auto min-h-screen max-w-xl bg-slate-50 px-4 py-6">
      <p className="mb-4 text-2xl font-semibold text-brand">Health1 Hospitals</p>
      {ev ? (
        <p className="mb-4 rounded-xl border border-slate-200 bg-white p-4 text-base">
          <span className="block font-semibold">{ev.name}</span>
          <span className="block text-slate-700">{day(ev.start_date)}{ev.end_date && ev.end_date !== ev.start_date ? ` to ${day(ev.end_date)}` : ''}{ev.venue_name ? ` · ${ev.venue_name}` : ''}{ev.venue_city ? `, ${ev.venue_city}` : ''}</span>
        </p>
      ) : null}
      <PageBlocks blocks={readBlocks(page.blocks)} lang={lang} form={form} />
      <p className="mt-10 text-center text-sm text-slate-500">Health1 Hospitals</p>
    </main>
  );
}
