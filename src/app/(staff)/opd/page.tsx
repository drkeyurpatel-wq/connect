import { notFound } from 'next/navigation';
import { Columns3 } from 'lucide-react';
import Link from '@/components/shared/Link';
import { OpdFlow, type OpdData } from '@/components/hq/OpdFlow';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { btn } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

/** The OPD as it flows, doctor by doctor; or the same patients as a queue. */
export default async function OpdPage({ searchParams }: { searchParams: SearchParams }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('opd.view')) notFound();
  if (searchParams.list || searchParams.view || searchParams.stage) return <QueuePage list="opd" params={searchParams} actions={() => <Link href="/opd" className={btn()}><Columns3 className="h-4 w-4" aria-hidden /><span>Doctor by doctor</span></Link>} />;
  const centre = role?.centre_id ?? getFilters().centre ?? null; const open = typeof searchParams.open === 'string' && /^[a-z_]{2,12}:[0-9a-f-]{36}$/i.test(searchParams.open) ? searchParams.open : null;
  const { data, error } = await createClient().schema('crm').rpc('opd_flow', { p_centre: centre });
  if (error || !data) return <Failed />;
  return <OpdFlow key={centre ?? 'all'} first={data as OpdData} centre={centre} open={open} canList />;
}
