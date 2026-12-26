import { redirect } from 'next/navigation';
import Link from '@/components/shared/Link';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { btn } from '@/components/hq/ui';

/** Everyone advised an operation or admission, until they are admitted or say no with a reason. */
export default function SurgeryPage({ searchParams }: { searchParams: SearchParams }) {
  if (searchParams.tab === 'lost' || searchParams.view === 'lost') redirect('/cases/lost');
  return <QueuePage list="surgery" params={searchParams} actions={() => <Link href="/cases/lost" className={btn('quiet')}>Lost</Link>} />;
}
