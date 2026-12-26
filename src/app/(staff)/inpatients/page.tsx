import { BedDouble, MonitorPlay, Presentation } from 'lucide-react';
import Link from '@/components/shared/Link';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { btn, cx } from '@/components/hq/ui';
import { ownPatientsOnly, requireStaff } from '@/lib/staff';

/** Every patient in bed or in a day-care chair, with the day they go home. */
export default async function InpatientsPage({ searchParams }: { searchParams: SearchParams }) {
  const { profile } = await requireStaff(); const wall = !ownPatientsOnly(profile);
  return <QueuePage list="bed" params={searchParams} actions={(has) => (
    <>
      <Link href="/inpatients/handover" className={btn('quiet')}><Presentation className="h-4 w-4" aria-hidden /><span>Shift handover</span></Link>{wall && has('bed.view') ? <Link href="/inpatients/wall" className={cx(btn('quiet'), 'hidden lg:inline-flex')}><MonitorPlay className="h-4 w-4" aria-hidden /><span>Wall screen</span></Link> : null}<Link href="/beds" className={btn()}><BedDouble className="h-4 w-4" aria-hidden /><span>Bed board</span></Link>
      {has('stay.service') ? <Link href="/rounds" className={btn()}>Start the round</Link> : null}
    </>)} />;
}
