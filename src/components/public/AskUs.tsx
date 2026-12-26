import { headers } from 'next/headers';
import { cx } from '@/components/hq/ui';
import { EnquiryForm, type PublicCentre } from '@/app/enquire/[code]/EnquiryForm';
import { LANGUAGES, PUBLIC_WORDS, type Lang } from '@/lib/pages';
import { createAnonClient } from '@/lib/supabase/anon';
import { CallAny } from './CallHospital';
import { PublicFrame } from './PublicFrame';

const OWN: Record<Lang, string> = { en: 'EN', gu: 'ગુ', hi: 'हि' };
/** The language the reader picked, or the language of the phone. */
const languageOf = (picked: string | undefined, phone: string): Lang => (picked && picked in PUBLIC_WORDS ? picked : /^gu\b/i.test(phone) ? 'gu' : /^hi\b/i.test(phone) ? 'hi' : 'en') as Lang;

/**
 * "Ask us to call you": the page behind a printed code, and what anybody finds who opens an old advertisement or a wrong address of ours. Nobody who wants to come is sent away.
 * `self` is the address of this page, `gone` says that another page stood here.
 */
export async function AskUs({ self, code = '', picked, gone }: { self: string; code?: string; picked?: string; gone?: boolean }) {
  const lang = languageOf(picked, headers().get('accept-language') ?? ''); const w = PUBLIC_WORDS[lang];
  const { data } = await createAnonClient().schema('crm').rpc('api_enquiry_form', { p_code: code }); const form = data as { centres: PublicCentre[] | null } | null;
  return (
    <PublicFrame lang={lang} right={<nav aria-label="Language" className="flex overflow-hidden rounded-lg border border-line">{(Object.keys(PUBLIC_WORDS) as Lang[]).map((l) => <a key={l} href={`${self}?l=${l}`} lang={l} title={LANGUAGES[l]} aria-current={l === lang ? 'true' : undefined} className={cx('grid h-11 min-w-11 place-items-center px-2.5 text-sm', l === lang ? 'bg-teal-50 font-semibold text-teal-900' : 'bg-white')}>{OWN[l]}</a>)}</nav>}>
      <h1 className="text-2xl font-semibold leading-tight">{w.title}</h1><p className="mt-1 text-base text-slate-700">{gone ? w.gone : w.sub}</p>
      <div className="mt-4 rounded-xl border border-line bg-white p-4">{form ? <EnquiryForm code={code} w={w} lang={lang} centres={form.centres} page={gone ? self : undefined} /> : <p className="text-base">{w.eOther}</p>}</div>
      <CallAny lang={lang} title={w.orCall} />
    </PublicFrame>
  );
}
