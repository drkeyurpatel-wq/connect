import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { StaffShell } from '@/components/staff/StaffShell';
import { CampaignForm } from '../MarketingForms';

/** Add a campaign. Each hoarding, print ad or banner gets its own, so each has its own QR code. */
export default async function CampaignNewPage({ searchParams }: { searchParams: { kind?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const [s, c] = await Promise.all([
    crm.from('source').select('id, name').eq('active', true).order('display_order'),
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
  ]);
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={searchParams.kind === 'camp' ? '/camps' : '/marketing'} className="text-sm font-medium text-brand">{searchParams.kind === 'camp' ? '‹ Health camps' : '‹ Marketing'}</Link>
      <h1 className="mt-2 page-title">{searchParams.kind === 'camp' ? 'Add a camp' : 'Add campaign'}</h1>
      {!permissions.has('marketing.manage') ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot add campaigns. Ask the marketing head.</p>
      ) : (
        <CampaignForm kind={searchParams.kind === 'camp' ? 'camp' : undefined} sources={((s.data ?? []) as { id: string; name: string }[]).map((x) => ({ value: x.id, label: x.name }))}
          centres={((c.data ?? []) as { id: string; name: string }[]).map((x) => ({ value: x.id, label: x.name }))} />
      )}
    </StaffShell>
  );
}
