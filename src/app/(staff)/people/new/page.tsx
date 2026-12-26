import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { AFTER, afterAdding } from '@/lib/after-adding';
import { requireStaff } from '@/lib/staff';
import { AddPersonForm } from './AddPersonForm';

/** A new patient, with whoever may be the same person beside the form. */
export default async function NewPersonPage({ searchParams }: { searchParams: { q?: string; next?: string } }) {
  const { permissions } = await requireStaff(); if (!permissions.has('person.edit') || !permissions.has('contact.view')) notFound();
  const q = (searchParams.q ?? '').trim().slice(0, 80); const digits = q.replace(/\D/g, ''); const number = digits.length >= 4 && !/\p{L}/u.test(q); const next = afterAdding(searchParams.next); const [href, name] = next ? AFTER[next].back : ['/people', 'Find a patient'];
  return <div><SubHead back={name} backTo={href} title="Add a patient" note="Mobile number and name are enough. The rest can follow." /><AddPersonForm start={{ name: number ? '' : q, mobile: number ? digits : '' }} next={next} /></div>;
}
