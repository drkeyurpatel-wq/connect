import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { networkOptions } from '@/lib/network';
import { requireStaff } from '@/lib/staff';
import { AccountForm } from '../../NetForms';

/** Add a company, an insurer or a scheme that sends its people to Health1. */
export default async function AccountNew() {
  const { role, permissions } = await requireStaff(); if (!permissions.has('network.manage')) notFound();
  const { centres, staff } = await networkOptions(null, role?.centre_id);
  return <><SubHead back="Companies" backTo="/network?tab=accounts" title="Add a company" note="A company, insurer or scheme that sends its people to Health1" /><AccountForm centres={centres} staff={staff} /></>;
}
