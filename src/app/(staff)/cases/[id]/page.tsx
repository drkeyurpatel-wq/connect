import { notFound } from 'next/navigation';
import { CaseRoom } from '@/components/hq/CaseRoom';
import { LANES, type CaseRoomData, type LaneKey } from '@/lib/case-room';
import { mayOpen } from '@/lib/rights';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One operation, from the doctor's advice to the day the patient comes in, for every desk that prepares it. */
export default async function CasePage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string; part?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').rpc('case_page', { p_case: params.id });
  const d = data as CaseRoomData | null;
  if (!d) notFound();
  const has = (p: string) => permissions.has(p); const wish = searchParams.part ?? searchParams.tab;
  return (
    <CaseRoom key={params.id} back={mayOpen('/cases', has) ? { href: '/cases', label: 'Surgery patients' } : { href: '/', label: 'My work' }} first={d} at={new Date().toISOString()} me={{ staff: profile.staff_id, role: role?.role_id ?? null }} start={{ lane: (LANES.find(([k]) => k === wish)?.[0] ?? null) as LaneKey | null, advice: wish === 'advice' }}
      may={{ chart: mayOpen('/people/x', has), stay: mayOpen('/inpatients/x', has), ot: mayOpen('/ot/x', has), bookOt: mayOpen('/ot/new', has), visit: mayOpen('/opd/x', has), tests: mayOpen('/diagnostics', has), request: mayOpen('/cashless/x', has), print: d.can.money && d.estimates.length > 0, list: mayOpen('/cases/x/checklist', has) }} />
  );
}
