import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { networkOptions } from '@/lib/network';
import { requireStaff } from '@/lib/staff';
import { ReferrerForm } from '../../NetForms';

/** Add a referring doctor, clinic or hospital. */
export default async function ReferrerNew() {
  const { role, permissions } = await requireStaff(); if (!permissions.has('network.manage')) notFound();
  const { centres, staff, specialities } = await networkOptions(null, role?.centre_id);
  return <><SubHead back="Referring doctors" backTo="/network" title="Add a referring doctor" note="Somebody who sends patients to Health1" /><ReferrerForm centres={centres} staff={staff} specialities={specialities} /></>;
}
