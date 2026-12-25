import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { LANGUAGES, TEMPLATES } from '@/lib/pages';
import { StaffShell } from '@/components/staff/StaffShell';
import { NewPageForm } from '../PageForms';

/** Make a landing page from a ready layout. */
export default async function PageNew({ searchParams }: { searchParams: { event?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const [c, e] = await Promise.all([
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('programme').select('id, name').is('deleted_at', null).order('start_date', { ascending: false }).limit(50),
  ]);
  const events = ((e.data ?? []) as { id: string; name: string }[]).map((x) => ({ value: x.id, label: x.name }));
  const forEvent = events.some((x) => x.value === searchParams.event) ? searchParams.event : undefined;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/marketing/pages" className="text-sm font-medium text-brand">‹ Pages</Link>
      <h1 className="mt-2 page-title">Make a page</h1>
      <p className="mt-1 text-sm text-slate-700">The page starts as a draft with sample lines marked ✎. Change them, then put the page live.</p>
      {!permissions.has('marketing.manage') ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot make pages. Ask the marketing head.</p>
      ) : (
        <NewPageForm forEvent={forEvent} events={events}
          centres={((c.data ?? []) as { id: string; name: string }[]).map((x) => ({ value: x.id, label: x.name }))}
          templates={Object.entries(TEMPLATES).map(([value, t]) => ({ value, label: t.label, about: t.about }))}
          languages={Object.entries(LANGUAGES).map(([value, label]) => ({ value, label }))} />
      )}
    </StaffShell>
  );
}
