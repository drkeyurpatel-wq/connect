import { redirect } from 'next/navigation';
import Link from '@/components/shared/Link';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { btn } from '@/components/hq/ui';

const STAGE: Record<string, string> = { todo: 'to_do', waiting: 'report', see: 'doctor', tell: 'tell', not_done: '' };
/** Every advised test, from "the doctor said so" to "the patient knows the result". */
export default function TestsPage({ searchParams }: { searchParams: SearchParams }) {
  if (searchParams.tab === 'done') redirect('/diagnostics/done');
  if (typeof searchParams.find === 'string') redirect(`/diagnostics?open=order:${encodeURIComponent(searchParams.find)}`);
  if (typeof searchParams.tab === 'string') redirect(STAGE[searchParams.tab] ? `/diagnostics?stage=${STAGE[searchParams.tab]}` : '/diagnostics');
  return <QueuePage list="tests" params={searchParams} actions={() => <Link href="/diagnostics/done" className={btn('quiet')}>Finished</Link>} />;
}
