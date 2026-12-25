import { redirect } from 'next/navigation';
import Link from '@/components/shared/Link';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { btn } from '@/components/hq/ui';

/** Insurance requests that are open: to send, with the insurer, or waiting for our answer. */
export default function InsurancePage({ searchParams }: { searchParams: SearchParams }) {
  if (searchParams.tab === 'insurers' || searchParams.tab === 'answered' || searchParams.tab === 'us') redirect(`/cashless/answers?tab=${searchParams.tab}`);
  return <QueuePage list="insurance" params={searchParams} actions={(has) => (
    <>
      <Link href="/cashless/answers?tab=insurers" className={btn('quiet')}>Insurers</Link><Link href="/cashless/answers?tab=answered" className={btn('quiet')}>Answered</Link>
      {has('cashless.manage') ? <Link href="/cashless/answers?tab=us" className={btn()}>Patients to start</Link> : null}
    </>)} />;
}
