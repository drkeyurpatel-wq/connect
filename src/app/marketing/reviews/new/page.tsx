import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { ReviewForm } from '../ReviewForms';

/** Add a public review by hand. */
export default async function ReviewNew() {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const [c, d] = await Promise.all([
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('consultant').select('id, full_name').eq('active', true).is('deleted_at', null).order('full_name'),
  ]);
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/marketing/reviews" className="text-sm font-medium text-brand">‹ Reviews</Link>
      <h1 className="mt-2 page-title">Add review</h1>
      {!(permissions.has('review.reply') || permissions.has('marketing.manage')) ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot add reviews. Ask the marketing head.</p>
      ) : (
        <ReviewForm today={todayIST()} centres={((c.data ?? []) as { id: string; name: string }[]).map((x) => ({ value: x.id, label: x.name }))}
          doctors={((d.data ?? []) as { id: string; full_name: string }[]).map((x) => ({ value: x.id, label: x.full_name }))} />
      )}
    </StaffShell>
  );
}
