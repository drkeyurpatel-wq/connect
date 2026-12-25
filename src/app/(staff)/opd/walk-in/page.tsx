import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { PageHead } from '@/components/line/PageHead';
import { Empty } from '@/components/line/Slip';
import { consultantsAt } from '@/lib/appointments';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { WalkInForm } from '../OpdForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A patient who came without an appointment: known patients are checked in with one choice, new ones are added first. */
export default async function WalkInPage({ searchParams }: { searchParams: { person?: string; q?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('opd.manage')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? profile.home_centre_id;
  const crm = createClient().schema('crm');
  const personId = searchParams.person && uuid.test(searchParams.person) ? searchParams.person : null;
  const [doctors, { data: reasons }, { data: who }] = await Promise.all([
    consultantsAt(centre), crm.from('choice_reason').select('code, name').eq('active', true).is('deleted_at', null).order('display_order'),
    personId ? crm.from('person').select('id, full_name, health1_id').eq('id', personId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const person = who as { id: string; full_name: string; health1_id: string } | null;
  if (personId && !person) notFound();
  const q = (searchParams.q ?? '').trim().slice(0, 80); const digits = q.replace(/\D/g, '');
  return (
    <div>
      <PageHead title={person ? <span data-keep-words>{person.full_name}</span> : 'Patient without appointment'} back={<Link href="/opd" className="mb-1 inline-flex min-h-11 items-center text-base font-medium text-teal-800">‹ <span className="ml-1">OPD today</span></Link>}
        sub={person ? <span data-keep-words>{person.health1_id}</span> : <><span>Been to Health1 before?</span> <Link href="/people" className="font-medium text-teal-800 underline underline-offset-4">Find the patient first</Link></>} />
      {doctors.length === 0 ? <Empty title="No doctor has OPD times here yet">An admin adds them in Settings, under OPD timings.</Empty> : (
        <WalkInForm centre={centre} doctors={doctors.map((d) => ({ ...d, speciality_id: null }))} reasons={((reasons ?? []) as { code: string; name: string }[]).map((r) => ({ value: r.code, label: r.name }))}
          known={person ? { id: person.id, name: person.full_name, h1: person.health1_id } : null} start={{ name: digits.length >= 4 ? '' : q, mobile: digits.length >= 4 ? digits : '' }} />
      )}
    </div>
  );
}
