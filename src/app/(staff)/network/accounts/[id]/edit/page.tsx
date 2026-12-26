import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { plain } from '@/lib/line';
import { asFormValues, networkOptions } from '@/lib/network';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { AccountForm } from '../../../NetForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Change what is known about a company. */
export default async function AccountEdit({ params }: { params: { id: string } }) {
  const { role, permissions } = await requireStaff(); if (!uuid.test(params.id) || !permissions.has('network.manage')) notFound();
  const { data } = await createClient().schema('crm').from('corporate_account').select('id, centre_id, kind, name, contact_name, contact_mobile, contact_email, employee_count, credit_days, owner_staff_id, notes, active').eq('id', params.id).is('deleted_at', null).maybeSingle();
  if (!data) notFound();
  const { centres, staff } = await networkOptions((data as { owner_staff_id: string | null }).owner_staff_id, role?.centre_id); const current = asFormValues(data as Record<string, unknown>); current.contact_mobile = current.contact_mobile.replace(/^\+91/, '');
  return <><SubHead back={plain(current.name)} backTo={`/network/accounts/${params.id}`} title="Change details" /><AccountForm centres={centres} staff={staff} current={current} /></>;
}
