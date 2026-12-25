import { notFound } from 'next/navigation';
import { Back, HeadSlip } from '@/components/line/HeadSlip';
import { Stub } from '@/components/line/Slip';
import { dayMonth, dayWord } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { KeepBed } from '../../BedForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Coming = { id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; consultant_name: string; procedure_name: string | null; procedure_text: string | null; planned_admission_on: string | null; room_type: string | null; closed_at: string | null; is_training: boolean };
type Bed = { id: string; code: string; ward_name: string; room_type: string; status: string; reserved_case_id: string | null };

/** Keeps a free bed for one patient who is coming in. The rooms the family asked for stand first. */
export default async function KeepBedPage({ params }: { params: { case: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('bed.manage') || !uuid.test(params.case)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('admission_case_live').select('id, centre_id, person_id, full_name, health1_id, consultant_name, procedure_name, procedure_text, planned_admission_on, room_type, closed_at, is_training').eq('id', params.case).maybeSingle();
  const c = data as Coming | null;
  if (!c) notFound();
  const [{ data: bs }] = await Promise.all([
    crm.from('bed_live').select('id, code, ward_name, room_type, status, reserved_case_id').eq('centre_id', c.centre_id).in('status', ['ready', 'reserved']).order('ward_order').order('code').limit(1000),
    crm.rpc('log_read', { p_table: 'admission_case', p_row_id: c.id, p_person_id: null, p_centre_id: c.centre_id }),
  ]);
  const beds = (bs ?? []) as Bed[]; const kept = beds.find((b) => b.reserved_case_id === c.id); const free = beds.filter((b) => b.status === 'ready');
  const wish = c.room_type?.toLowerCase() ?? ''; const fits = (b: Bed) => wish !== '' && b.room_type.toLowerCase() === wish;
  const list = [...free.filter(fits), ...free.filter((b) => !fits(b))].map((b) => ({ id: b.id, code: b.code, ward: b.ward_name.toLowerCase().includes(b.room_type.toLowerCase()) ? b.ward_name : `${b.ward_name}, ${b.room_type}` }));
  return (
    <div className="max-w-3xl">
      <Back href="/beds">Beds</Back>
      <HeadSlip stub={<Stub ticket={kept?.code ?? null} icon="arrivals" time={!kept && c.planned_admission_on ? dayMonth(c.planned_admission_on) : undefined} />} person={c.person_id} name={c.full_name} h1={c.health1_id} practice={c.is_training}>
        <p className="text-lg font-semibold" data-keep-words>{[c.procedure_name ?? c.procedure_text ?? 'Admission', c.consultant_name].join(', ')}</p>
        <p className="text-base">{c.planned_admission_on ? <><span>Comes in</span> <b data-keep-words>{dayWord(c.planned_admission_on)}</b></> : <span>No admission date yet</span>}{c.room_type ? <>, <span>wants</span> <b data-keep-words>{c.room_type}</b></> : null}</p>
        {kept ? <p className="text-base font-semibold text-teal-800"><span>Kept</span>: <span data-keep-words>{kept.code}, {kept.ward_name}</span></p> : null}
      </HeadSlip>
      {c.closed_at || !c.planned_admission_on ? <p className="mt-6 rounded-lg bg-amber-50 p-4 text-base text-amber-950">{c.closed_at ? 'This patient is no longer waiting for an admission.' : 'A bed is kept once the admission date is fixed.'}</p>
        : <section className="mt-6"><h2 className="mb-3 text-lg font-semibold">{kept ? 'Take another bed' : 'Which bed?'}</h2><KeepBed caseId={c.id} beds={list} /></section>}
    </div>
  );
}
