import { redirect } from 'next/navigation';
import Link from '@/components/shared/Link';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { btn } from '@/components/hq/ui';

/** Patients at home after a stay or an OPD visit: calls due, return visits, and problems they told us about. */
export default function RecoveryPage({ searchParams }: { searchParams: SearchParams }) {
  if (searchParams.show === 'closed') redirect('/followups/done');
  return <QueuePage list="followup" params={searchParams} actions={() => <Link href="/followups/done" className={btn('quiet')}>Done today</Link>} />;
}
