import { headers } from 'next/headers';
import { cx } from '@/components/hq/ui';
import { PublicFrame } from '@/components/public/PublicFrame';
import { LANGUAGES, PUBLIC_WORDS, type Lang } from '@/lib/pages';
import { createAnonClient } from '@/lib/supabase/anon';
import { EnquiryForm, type PublicCentre } from './EnquiryForm';

export const metadata = { title: 'Health1 Hospitals: ask us to call you' };
export const dynamic = 'force-dynamic';
const OWN: Record<Lang, string> = { en: 'EN', gu: 'ગુ', hi: 'हि' };

/** The public enquiry page a printed code or a short link opens. No sign-in. In the language of the phone, and the two others one tap away. */
export default async function EnquirePage({ params, searchParams }: { params: { code: string }; searchParams: { l?: string } }) {
  const code = /^[a-z0-9]{4,12}$/i.test(params.code) ? params.code.toLowerCase() : ''; const phone = headers().get('accept-language') ?? '';
  const lang = (searchParams.l && searchParams.l in PUBLIC_WORDS ? searchParams.l : /^gu\b/i.test(phone) ? 'gu' : /^hi\b/i.test(phone) ? 'hi' : 'en') as Lang; const w = PUBLIC_WORDS[lang];
  const { data } = code ? await createAnonClient().schema('crm').rpc('api_enquiry_form', { p_code: code }) : { data: null }; const form = data as { centres: PublicCentre[] | null } | null;
  return (
    <PublicFrame lang={lang} right={<nav aria-label="Language" className="flex overflow-hidden rounded-lg border border-line">{(Object.keys(PUBLIC_WORDS) as Lang[]).map((l) => <a key={l} href={`/enquire/${params.code}?l=${l}`} lang={l} title={LANGUAGES[l]} aria-current={l === lang ? 'true' : undefined} className={cx('grid h-11 min-w-11 place-items-center px-2.5 text-sm', l === lang ? 'bg-teal-50 font-semibold text-teal-900' : 'bg-white')}>{OWN[l]}</a>)}</nav>}>
      <h1 className="text-2xl font-semibold leading-tight">{w.title}</h1><p className="mt-1 text-base text-slate-700">{w.sub}</p>
      <div className="mt-4 rounded-xl border border-line bg-white p-4">{form ? <EnquiryForm code={code} w={w} lang={lang} centres={form.centres} /> : <p className="text-base">{w.eLink}</p>}</div>
    </PublicFrame>
  );
}
