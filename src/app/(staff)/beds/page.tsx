import { notFound } from 'next/navigation';
import { BedBoard, type Bed, type BedData } from '@/components/hq/Beds';
import { Failed } from '@/components/line/Slip';
import { getFilters } from '@/lib/filters';
import { ownPatientsOnly, requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const SHOW: Record<string, Bed['s']> = { free: 'ready', cleaning: 'cleaning', taken: 'occupied', kept: 'reserved' };

/** The beds of the hospital, or of the whole network, as they stand on the floor. */
export default async function BedsPage({ searchParams }: { searchParams: { show?: string; open?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('bed.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const { data, error } = await createClient().schema('crm').rpc('bed_board', { p_centre: centre });
  if (error || !data) return <Failed />;
  return <BedBoard key={centre ?? 'all'} first={data as BedData} centre={centre} show={SHOW[searchParams.show ?? ''] ?? null} open={/^[a-z]{2,12}:[0-9a-f-]{36}$/i.test(searchParams.open ?? '') ? (searchParams.open as string) : null} picker={!role?.centre_id} wall={!ownPatientsOnly(profile)} />;
}
