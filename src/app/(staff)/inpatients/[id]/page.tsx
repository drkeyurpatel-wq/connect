import { notFound } from 'next/navigation';
import { StayRoom } from '@/components/hq/StayRoom';
import { mayOpen } from '@/lib/rights';
import { requireStaff } from '@/lib/staff';
import { STAY_PARTS, type StayPart, type StayRoomData } from '@/lib/stay-room';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One patient in bed, for every desk that looks after the patient: plan, tests, theatre, insurer, requests, family and going home. */
export default async function StayPage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string; part?: string; ask?: string } }) {
  const { permissions, consultantId } = await requireStaff();
  if (!permissions.has('bed.view') || !uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').rpc('stay_page', { p_id: params.id });
  const d = data as StayRoomData | null;
  if (!d) notFound();
  const has = (p: string) => permissions.has(p); const wish = searchParams.part ?? searchParams.tab; const part = (STAY_PARTS.find(([k]) => k === wish)?.[0] ?? null) as StayPart | null;
  const back = part === 'home' && mayOpen('/discharge', has) ? { href: '/discharge', label: 'Going home' } : mayOpen('/inpatients', has) ? { href: '/inpatients', label: 'Patients in bed' } : { href: '/', label: 'My work' };
  return (
    <StayRoom key={`${params.id}${part}`} back={back} first={d} at={new Date().toISOString()} start={part} ask={searchParams.ask === '1'}
      may={{ doctor: Boolean(consultantId), chart: mayOpen('/people/x', has), case: mayOpen('/cases/x', has), bookOt: mayOpen('/ot/new', has), bed: mayOpen('/beds/x', has), tests: mayOpen('/diagnostics', has), care: mayOpen('/home-care/new', has), links: mayOpen('/inpatients/x/links', has) }} />
  );
}
