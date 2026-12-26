import { notFound, redirect } from 'next/navigation';
import { requireStaff } from '@/lib/staff';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A new request to an insurer is written on the page of the patient, beside the cost and the papers: from a surgery patient, or from a patient in bed. */
export default async function NewCashlessPage({ searchParams }: { searchParams: { case?: string; stay?: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('cashless.manage')) notFound();
  if (searchParams.stay && uuid.test(searchParams.stay)) redirect(`/inpatients/${searchParams.stay}?part=insurance&ask=1`);
  if (searchParams.case && uuid.test(searchParams.case)) redirect(`/cases/${searchParams.case}?part=insurance&ask=1`);
  redirect('/cashless');
}
