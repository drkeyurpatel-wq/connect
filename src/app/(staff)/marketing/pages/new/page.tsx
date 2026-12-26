import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { Panel } from '@/components/hq/ui';
import { LANGUAGES, TEMPLATES } from '@/lib/pages';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { NewPageForm } from '../PageForms';

/** Makes a landing page from a ready layout: for a campaign that is there already, for an event, or with a new campaign of its own. */
export default async function PageNew({ searchParams }: { searchParams: { event?: string; campaign?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('marketing.manage')) notFound();
  const crm = createClient().schema('crm'); const id = searchParams.campaign && /^[0-9a-f-]{36}$/.test(searchParams.campaign) ? searchParams.campaign : null;
  const [c, e, k] = await Promise.all([
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'), crm.from('programme').select('id, name').is('deleted_at', null).order('start_date', { ascending: false }).limit(50),
    id ? crm.from('campaign').select('id, name, centre_id').eq('id', id).is('deleted_at', null).maybeSingle() : null]);
  const events = ((e.data ?? []) as { id: string; name: string }[]).map((x) => ({ value: x.id, label: x.name })); const campaign = (k?.data ?? null) as { id: string; name: string; centre_id: string | null } | null;
  return (
    <div>
      <SubHead back={campaign ? campaign.name : 'Landing pages'} backTo={campaign ? `/marketing/${campaign.id}` : '/marketing/pages'} title="New page" note="It starts as a draft with sample lines marked ✎. Change them, then put it live." />
      <Panel className="mt-3 max-w-3xl"><NewPageForm campaign={campaign} forEvent={events.some((x) => x.value === searchParams.event) ? searchParams.event : undefined} events={events} all={!role?.centre_id} centres={((c.data ?? []) as { id: string; name: string }[]).filter((x) => !role?.centre_id || x.id === role.centre_id).map((x) => ({ value: x.id, label: x.name }))}
        templates={Object.entries(TEMPLATES).map(([value, t]) => ({ value, label: t.label, about: t.about }))} languages={Object.entries(LANGUAGES).map(([value, label]) => ({ value, label }))} /></Panel>
    </div>
  );
}
