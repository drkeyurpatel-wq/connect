import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { plain } from '@/lib/line';
import { asFormValues, networkOptions } from '@/lib/network';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { ReferrerForm } from '../../../NetForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Change what is known about a referring doctor. */
export default async function ReferrerEdit({ params }: { params: { id: string } }) {
  const { role, permissions } = await requireStaff(); if (!uuid.test(params.id) || !permissions.has('network.manage')) notFound();
  const { data } = await createClient().schema('crm').from('referrer').select('id, centre_id, kind, full_name, clinic_name, speciality_text, area, city, mobile, clinic_timings, tier, owner_staff_id, notes, active').eq('id', params.id).is('deleted_at', null).maybeSingle();
  if (!data) notFound();
  const { centres, staff, specialities } = await networkOptions((data as { owner_staff_id: string | null }).owner_staff_id, role?.centre_id); const current = asFormValues(data as Record<string, unknown>); current.mobile = current.mobile.replace(/^\+91/, '');
  return <><SubHead back={plain(current.full_name)} backTo={`/network/referrers/${params.id}`} title="Change details" /><ReferrerForm centres={centres} staff={staff} specialities={specialities} current={current} /></>;
}
