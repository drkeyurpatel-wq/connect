import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { requireStaff } from '@/lib/staff';
import { BatchUpload } from './BatchUpload';

/** A day's call recordings, sent in one go. */
export default async function RecordingsPage() {
  const { permissions } = await requireStaff(); if (!permissions.has('call.import')) notFound();
  return (
    <>
      <SubHead back="Calls" backTo="/calls" title="Upload recordings" note="Each file finds its call by the call id in its name." />
      <BatchUpload />
    </>
  );
}
