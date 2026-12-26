import { notFound } from 'next/navigation';
import type { GrievancePageData } from '@/lib/grievance';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { GrievanceRoom } from '../GrievanceRoom';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One grievance: what was said, the clocks, what was found, the outcome and the review, with the next step beside it. */
export default async function GrievancePage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff(); if (!uuid.test(params.id) || !permissions.has('grievance.view')) notFound();
  const { data } = await createClient().schema('crm').rpc('grievance_page', { p_id: params.id }); if (!data) notFound();
  return <GrievanceRoom d={data as GrievancePageData} />;
}
