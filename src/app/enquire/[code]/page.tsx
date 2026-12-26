import { AskUs } from '@/components/public/AskUs';

export const metadata = { title: 'Health1 Hospitals: ask us to call you' };
export const dynamic = 'force-dynamic';

/** The public enquiry page a printed code or a short link opens. No sign-in. A code that is not known still brings the form: the patient is asked for the hospital, and the call centre calls. */
export default function EnquirePage({ params, searchParams }: { params: { code: string }; searchParams: { l?: string } }) {
  const code = /^[a-z0-9]{4,12}$/i.test(params.code) ? params.code.toLowerCase() : '';
  return <AskUs self={code ? `/enquire/${code}` : '/enquire'} code={code} picked={searchParams.l} />;
}
