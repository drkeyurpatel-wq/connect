import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Back } from '@/components/line/HeadSlip';
import { todayIST } from '@/lib/appointments';
import { dayMonth, daysFrom } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { BookForm } from '../OtForms';

const note = 'mt-5 max-w-2xl rounded-lg bg-amber-50 p-4 text-base text-amber-950';

/** Books a theatre or cath lab slot for a patient in bed, or one with an admission date. */
export default async function OtNewPage({ searchParams }: { searchParams: { centre?: string; patient?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('ot.manage')) notFound();
  const crm = createClient().schema('crm'); const wanted = searchParams.centre ?? role?.centre_id ?? profile.home_centre_id ?? '';
  const [{ data: cs }, { data: ts }, { data: ip }, { data: ca }] = await Promise.all([
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'), crm.from('theatre').select('id, name, kind, centre_id').eq('active', true).is('deleted_at', null).order('display_order').order('name'),
    crm.from('inpatient_live').select('id, centre_id, full_name, bed_code, procedure_text, admission_case_id').order('full_name').limit(1000), crm.from('admission_case_live').select('id, centre_id, full_name, planned_admission_on, procedure_name, procedure_text, special_items').is('closed_at', null).not('planned_admission_on', 'is', null).order('planned_admission_on').limit(500),
  ]);
  const centres = (cs ?? []) as { id: string; name: string }[]; const centre = centres.find((c) => c.id === wanted)?.id ?? centres[0]?.id ?? '';
  const theatres = ((ts ?? []) as { id: string; name: string; centre_id: string }[]).filter((t) => t.centre_id === centre).map((t) => ({ value: t.id, label: t.name }));
  const cases = (ca ?? []) as { id: string; centre_id: string; full_name: string; planned_admission_on: string; procedure_name: string | null; procedure_text: string | null; special_items: string | null }[]; const beds = (ip ?? []) as { id: string; centre_id: string; full_name: string; bed_code: string | null; procedure_text: string | null; admission_case_id: string | null }[];
  // A patient who is already in bed is booked from the bed, also when the link came from the papers of the admission.
  const inBed = new Set(beds.map((b) => b.admission_case_id)); const today = todayIST();
  const patients = [
    ...beds.filter((p) => p.centre_id === centre).map((p) => ({ value: `a:${p.id}`, label: `${p.full_name}, ${p.bed_code ?? '-'}`, what: p.procedure_text ?? '', items: '', on: today, case: p.admission_case_id })),
    ...cases.filter((c) => c.centre_id === centre && !inBed.has(c.id) && daysFrom(c.planned_admission_on) >= 0).map((c) => ({ value: `c:${c.id}`, label: `${c.full_name}, ${dayMonth(c.planned_admission_on)}`, what: c.procedure_text ?? c.procedure_name ?? '', items: c.special_items ?? '', on: c.planned_admission_on, case: c.id })),
  ];
  const asked = searchParams.patient ?? ''; const preset = patients.find((p) => p.value === asked || (asked.startsWith('c:') && p.case === asked.slice(2)))?.value ?? '';
  return (
    <div>
      <Back href="/ot">Theatre</Back>
      <h1 className="page-title">Book an operation</h1>
      {centres.length > 1 && !role?.centre_id ? <p className="mt-3 flex flex-wrap gap-2">{centres.map((c) => <Link key={c.id} href={`/ot/new?centre=${c.id}`} aria-current={c.id === centre ? 'page' : undefined} data-keep-words className={`inline-flex min-h-12 items-center rounded-lg border px-4 text-base ${c.id === centre ? 'border-teal-700 bg-teal-700 font-semibold text-white' : 'border-slate-300 bg-white'}`}>{c.name}</Link>)}</p> : null}
      {theatres.length === 0 ? <p className={note}>No theatre is set up for this hospital yet. An admin adds them in Settings, under Theatres and cath labs.</p>
        : patients.length === 0 ? <p className={note}>No patient is in bed or has an admission date here, so there is nobody to book.</p> : <BookForm key={centre} patients={patients} theatres={theatres} preset={preset} />}
    </div>
  );
}
