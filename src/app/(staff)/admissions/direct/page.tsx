import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Back } from '@/components/line/HeadSlip';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { DirectAdmission } from '../../beds/BedForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Emergency and direct admissions: patient to the bed first, papers after. */
export default async function DirectAdmissionPage({ searchParams }: { searchParams: { centre?: string; person?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('admission.manage')) notFound();
  const crm = createClient().schema('crm'); const wanted = searchParams.centre ?? role?.centre_id ?? profile.home_centre_id ?? '';
  const person = searchParams.person && uuid.test(searchParams.person) ? searchParams.person : null;
  const [{ data: cs }, { data: ds }, { data: bs }, { data: pe }] = await Promise.all([
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('consultant').select('id, full_name, centre_id, speciality:speciality_id(name)').eq('active', true).is('deleted_at', null).order('full_name').limit(1000),
    crm.from('bed_live').select('id, code, ward_name, centre_id').eq('status', 'ready').order('ward_order').order('code').limit(1000),
    person ? crm.from('person').select('id, full_name, health1_id').eq('id', person).is('deleted_at', null).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const centres = (cs ?? []) as { id: string; name: string }[]; const centre = centres.find((c) => c.id === wanted)?.id ?? centres[0]?.id ?? '';
  const doctors = ((ds ?? []) as unknown as { id: string; full_name: string; centre_id: string; speciality: { name: string } | null }[]).filter((d) => d.centre_id === centre).map((d) => ({ value: d.id, label: d.full_name + (d.speciality ? `, ${d.speciality.name}` : '') }));
  const beds = ((bs ?? []) as { id: string; code: string; ward_name: string; centre_id: string }[]).filter((b) => b.centre_id === centre).map((b) => ({ id: b.id, code: b.code, ward: b.ward_name }));
  const p = pe as { id: string; full_name: string; health1_id: string } | null;
  return (
    <div>
      <Back href="/admissions">Coming in</Back>
      <h1 className="page-title">Emergency or direct admission</h1>
      {centres.length > 1 && !role?.centre_id ? <p className="mt-3 flex flex-wrap gap-2">{centres.map((c) => <Link key={c.id} href={`/admissions/direct?centre=${c.id}${person ? `&person=${person}` : ''}`} aria-current={c.id === centre ? 'page' : undefined} data-keep-words className={`inline-flex min-h-12 items-center rounded-lg border px-4 text-base ${c.id === centre ? 'border-teal-700 bg-teal-700 font-semibold text-white' : 'border-slate-300 bg-white'}`}>{c.name}</Link>)}</p> : null}
      {doctors.length === 0 ? <p className="mt-5 rounded-lg bg-amber-50 p-4 text-base text-amber-950">No doctor is set up for this hospital yet. An admin adds them in Settings, under Consultants.</p>
        : <DirectAdmission key={centre} centre={centre} doctors={doctors} beds={beds} person={p ? { id: p.id, label: `${p.full_name}, ${p.health1_id}` } : null} />}
    </div>
  );
}
