import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { Panel, PanelHead } from '@/components/hq/ui';
import { todayIST } from '@/lib/appointments';
import { place } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { ReviewForm } from '../ReviewForms';

/** Add a public review by hand. */
export default async function ReviewNew() {
  const { role, permissions } = await requireStaff(); if (!permissions.has('review.reply') && !permissions.has('marketing.manage')) notFound();
  const crm = createClient().schema('crm');
  const [c, d] = await Promise.all([crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'), crm.from('consultant').select('id, full_name, centre_id').eq('active', true).is('deleted_at', null).order('full_name').limit(1000)]);
  const centres = ((c.data ?? []) as { id: string; name: string }[]).filter((x) => !role?.centre_id || x.id === role.centre_id).map((x) => ({ value: x.id, label: place(x.name) ?? x.name }));
  return (
    <>
      <SubHead back="Reviews" backTo="/marketing/reviews" title="Add a review" note="By hand, until Google Business Profile is connected." />
      <ReviewForm today={todayIST()} centres={centres} doctors={((d.data ?? []) as { id: string; full_name: string; centre_id: string | null }[]).map((x) => ({ value: x.id, label: x.full_name, centre: x.centre_id }))}>
        <Panel><PanelHead title="What happens next" /><ul className="space-y-1.5 p-3 text-grid text-slate-700"><li>With 3 stars or fewer a reply is asked for within a day, and the review stands under “Waiting for a reply”.</li><li>Every review counts in the average of the hospital and of the doctor.</li><li>Is it from somebody who is still with us or went home lately? Then their feedback page is the better place to put things right.</li></ul></Panel>
      </ReviewForm>
    </>
  );
}
