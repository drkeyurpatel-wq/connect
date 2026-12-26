import { notFound } from 'next/navigation';
import { FindFirst } from '@/components/hq/FindFirst';
import { SubHead } from '@/components/hq/Table';
import { btn } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { todayIST } from '@/lib/appointments';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { AddHomeCareForm } from '../HomeForms';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const id = (v?: string) => (v && ID.test(v) ? v : null);

/** Asks for care at home. From a stay or a patient it goes straight to the plan. */
export default async function NewHomeCarePage({ searchParams }: { searchParams: { person?: string; stay?: string } }) {
  const { permissions } = await requireStaff(); if (!['discharge.work', 'followup.work', 'stay.plan', 'admission.manage'].some((k) => permissions.has(k))) notFound(); const person = id(searchParams.person); const stay = id(searchParams.stay) ?? '';
  const p = person ? ((await createClient().schema('crm').from('person').select('id, full_name, health1_id, area, city, pincode').eq('id', person).is('deleted_at', null).maybeSingle()).data as { id: string; full_name: string; health1_id: string; area: string | null; city: string | null; pincode: string | null } | null) : null;
  const back = stay ? { back: 'Hospital stay', backTo: `/inpatients/${stay}` } : { back: 'Home care', backTo: '/home-care' };
  if (!p) return <div className="max-w-2xl"><SubHead {...back} title="Arrange care at home" note="For a patient who has gone home or goes home soon." /><div className="mt-3"><FindFirst to="/home-care/new" add={permissions.has('person.edit') && permissions.has('contact.view') ? '/people/new?next=homecare' : null} /></div></div>;
  return (
    <div className="max-w-5xl">
      <SubHead {...back} title="Arrange care at home" note={<><span>for</span> <Link href={`/people/${p.id}`} className="font-semibold text-slate-900 hover:underline"><span data-keep-words>{p.full_name}</span></Link><span data-keep-words>, {p.health1_id}</span></>}>{stay ? null : <Link href="/home-care/new" className={btn()}>Another patient</Link>}</SubHead>
      <div className="mt-3"><AddHomeCareForm personId={p.id} stayId={stay} today={todayIST()} address={[p.area, p.city, p.pincode].filter(Boolean).join(', ')} mobile="" /></div>
    </div>
  );
}
