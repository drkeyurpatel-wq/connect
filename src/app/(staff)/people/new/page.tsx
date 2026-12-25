import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { PageHead } from '@/components/line/PageHead';
import { requireStaff } from '@/lib/staff';
import { AddPersonForm } from './AddPersonForm';

export default async function NewPersonPage({ searchParams }: { searchParams: { q?: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('person.edit') || !permissions.has('contact.view')) notFound();
  const q = (searchParams.q ?? '').trim().slice(0, 80); const digits = q.replace(/\D/g, '');
  return (
    <div>
      <PageHead title="Add a patient" back={<Link href="/people" className="mb-1 inline-flex min-h-11 items-center text-base font-medium text-teal-800">‹ <span className="ml-1">Find a patient</span></Link>} />
      <AddPersonForm start={{ name: digits.length >= 4 ? '' : q, mobile: digits.length >= 4 ? digits : '' }} />
    </div>
  );
}
