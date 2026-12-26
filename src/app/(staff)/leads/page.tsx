import { redirect } from 'next/navigation';
import { Plus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { btn } from '@/components/hq/ui';

/** Enquiries: everyone who asked and has no appointment yet, whoever is late or most likely to go elsewhere first. */
export default function LeadsPage({ searchParams }: { searchParams: SearchParams }) {
  if (searchParams.tab === 'closed') redirect('/leads/closed');
  return <QueuePage list="enquiry" params={searchParams} actions={(has) => (
    <>
      <Link href="/leads/closed" className={btn('quiet')}>Closed</Link>{has('lead.import') ? <Link href="/leads/import" className={`${btn('quiet')} hidden md:inline-flex`}>Upload a list</Link> : null}
      {has('lead.work') ? <Link href="/leads/new" className={btn()}><Plus className="h-4 w-4" aria-hidden /><span>New enquiry</span></Link> : null}
    </>)} />;
}
