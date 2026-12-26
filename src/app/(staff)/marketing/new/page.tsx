import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { Panel, PanelHead } from '@/components/hq/ui';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { CampaignForm } from '../MarketingForms';

const NEXT: [string, string][] = [
  ['You get a code and a link', 'Print the code on the hoarding, or put the link into the ad.'], ['Enquiries come in at once', 'The call centre sees each one with the name of the campaign.'],
  ['You see what it brought', 'Who was reached, who came, who was admitted, and what one patient cost.'],
];

/** Adds a campaign. Each hoarding, ad or banner gets its own, so that each can be counted. */
export default async function CampaignNewPage({ searchParams }: { searchParams: { kind?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('marketing.manage')) notFound();
  const crm = createClient().schema('crm'); const camp = searchParams.kind === 'camp';
  const [s, c, sp] = await Promise.all([crm.from('source').select('id, name').eq('active', true).order('display_order'), crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'), crm.from('speciality').select('id, name').eq('active', true).is('deleted_at', null).order('name')]);
  // A marketing head of one hospital makes campaigns for that hospital only.
  const own = role?.centre_id ?? null;
  const options = (v: unknown) => ((v ?? []) as { id: string; name: string }[]).map((x) => ({ value: x.id, label: x.name }));
  return (
    <div>
      <SubHead back={camp ? 'Health camps' : 'Campaigns'} backTo={camp ? '/camps' : '/marketing'} title={camp ? 'New camp' : 'New campaign'} />
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,46rem)_minmax(0,1fr)]">
        <Panel><CampaignForm kind={camp ? 'camp' : undefined} sources={options(s.data)} centres={options(c.data).filter((x) => !own || x.value === own)} specialities={options(sp.data)} all={!own} /></Panel>
        <Panel className="overflow-hidden"><PanelHead title="What happens then" /><ol className="divide-y divide-line">{NEXT.map(([t, w], i) => <li key={t} className="flex gap-3 px-3 py-2.5 text-grid"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-teal-50 text-xs font-semibold text-teal-900" aria-hidden>{i + 1}</span><span><b className="font-semibold">{t}</b><span className="block text-slate-600">{w}</span></span></li>)}</ol></Panel>
      </div>
    </div>
  );
}
