import { BedDouble, Siren } from 'lucide-react';
import Link from '@/components/shared/Link';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { btn } from '@/components/hq/ui';

/** Coming in: who is here and has no bed yet, whom the ward has to receive, and who is expected in the next days. */
export default function AdmissionsPage({ searchParams }: { searchParams: SearchParams }) {
  return <QueuePage list="arrivals" params={searchParams} actions={(has) => (
    <>
      <Link href="/beds?show=free" className={btn()}><BedDouble className="h-4 w-4" aria-hidden /><span>Free beds</span></Link>
      {has('admission.manage') ? <Link href="/admissions/direct" className={btn()}><Siren className="h-4 w-4" aria-hidden /><span>Emergency or direct</span></Link> : null}
    </>)} />;
}
