import { AskUs } from '@/components/public/AskUs';

export const metadata = { title: 'Health1 Hospitals: ask us to call you' };
export const dynamic = 'force-dynamic';

/** The same page without a code, for whoever types the address. */
export default function EnquirePage({ searchParams }: { searchParams: { l?: string } }) { return <AskUs self="/enquire" picked={searchParams.l} />; }
