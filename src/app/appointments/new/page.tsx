import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { addDays, consultantsAt, readDay, slotsFor, todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { BookForm } from '../Forms';
import { SlotPicker } from '../SlotPicker';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

/** Book an appointment for a lead or a patient: pick centre, doctor and day, then tap a time. */
export default async function NewAppointmentPage({ searchParams }: {
  searchParams: { lead?: string; person?: string; centre?: string; consultant?: string; date?: string };
}) {
  const { profile, role, permissions } = await requireStaff();
  const leadId = searchParams.lead && uuid.test(searchParams.lead) ? searchParams.lead : null;
  const personParam = searchParams.person && uuid.test(searchParams.person) ? searchParams.person : null;
  if (!leadId && !personParam) redirect('/people'); // A booking starts from a patient or a lead.
  const crm = createClient().schema('crm');

  type Who = { person_id: string; full_name: string; health1_id: string; centre_id: string | null; speciality_name: string | null };
  let who: Who | null = null;
  if (leadId) {
    const { data } = await crm.from('lead_live').select('person_id, full_name, health1_id, centre_id, speciality_name, closed_at').eq('id', leadId).maybeSingle();
    if (data && !(data as { closed_at: string | null }).closed_at) who = data as Who;
  } else {
    const { data } = await crm.from('person').select('id, full_name, health1_id, centre_id').eq('id', personParam!).is('deleted_at', null).maybeSingle();
    if (data) { const p = data as { id: string; full_name: string; health1_id: string; centre_id: string | null }; who = { person_id: p.id, full_name: p.full_name, health1_id: p.health1_id, centre_id: p.centre_id, speciality_name: null }; }
  }
  if (!who) notFound();
  const back = leadId ? `/leads/${leadId}` : `/people/${who.person_id}`;
  const canBook = permissions.has('appointment.manage');

  const { data: centreRows } = await crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order');
  const centres = (centreRows ?? []) as { id: string; name: string }[];
  const wanted = searchParams.centre ?? who.centre_id ?? role?.centre_id ?? profile.home_centre_id ?? '';
  const centreId = centres.find((c) => c.id === wanted)?.id ?? centres[0]?.id ?? '';
  const doctors = centreId ? await consultantsAt(centreId) : [];
  const doctor = doctors.find((d) => d.id === searchParams.consultant) ?? (doctors.length === 1 ? doctors[0] : null);
  const today = todayIST();
  const picked = readDay(searchParams.date);
  const day = picked < today ? today : picked;
  const [slots, types] = await Promise.all([
    doctor && canBook ? slotsFor(doctor.id, centreId, day) : Promise.resolve([]),
    crm.from('appointment_type').select('code, name').eq('active', true).is('deleted_at', null).order('display_order'),
  ]);
  const keep = new URLSearchParams({ ...(leadId ? { lead: leadId } : { person: who.person_id }), centre: centreId, ...(doctor ? { consultant: doctor.id } : {}) });
  const free = slots.filter((s) => s.booked < s.capacity).length;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={back} className="text-sm font-medium text-brand">‹ Back</Link>
      <h1 className="mt-2 text-xl font-semibold">Book appointment</h1>
      <p className="mt-1 text-base">{who.full_name} <span className="text-slate-600">{who.health1_id}</span>{who.speciality_name ? <span className="text-slate-600"> · asked about {who.speciality_name}</span> : null}</p>

      {!canBook ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot book appointments. Ask the front desk or the call centre.</p>
      ) : (
        <>
          <form className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4 sm:items-end">
            {leadId ? <input type="hidden" name="lead" value={leadId} /> : <input type="hidden" name="person" value={who.person_id} />}
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Centre</span>
              <select name="centre" defaultValue={centreId} className={control}>
                {centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Doctor</span>
              <select name="consultant" defaultValue={doctor?.id ?? ''} className={control}>
                <option value="">Choose…</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}{d.speciality ? ` (${d.speciality})` : ''}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Day</span>
              <input type="date" name="date" defaultValue={day} min={today} className={control} />
            </label>
            <button type="submit" className="h-12 rounded-lg border border-slate-400 bg-white px-5 text-base font-semibold">Show times</button>
          </form>

          {doctors.length === 0 ? (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              No doctor has OPD timings at this centre yet. An admin adds them in Settings, under OPD timings.
            </p>
          ) : !doctor ? (
            <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Choose a doctor and tap Show times.</p>
          ) : (
            <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold">{doctor.name} · {formatDateIST(`${day}T12:00:00+05:30`)}</h2>
                <Link href={`/appointments/new?${keep.toString()}&date=${addDays(day, 1)}`} className="ml-auto flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Next day ›</Link>
              </div>
              {free === 0 ? (
                <p className="mt-3 text-sm text-slate-600">{slots.length === 0 ? 'The doctor has no times left on this day.' : 'Every time on this day is full.'} Try the next day.</p>
              ) : (
                <div className="mt-3">
                  <BookForm hidden={{ ...(leadId ? { lead_id: leadId } : { person_id: who.person_id }), consultant_id: doctor.id, centre_id: centreId }}
                    types={((types.data ?? []) as { code: string; name: string }[]).map((t) => ({ value: t.code, label: t.name }))}>
                    <SlotPicker slots={slots} />
                  </BookForm>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </StaffShell>
  );
}
