import { notFound } from 'next/navigation';
import { Back, HeadSlip } from '@/components/line/HeadSlip';
import { Stub } from '@/components/line/Slip';
import { dayMonth, dayWord } from '@/lib/due';
import { plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { KeepBed } from '../../BedForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Free = { id: string; code: string; ward: string; room: string };
type Keep = { id: string; person: string; name: string; h1: string; practice: boolean; what: string | null; doctor: string | null; planned: string | null; room: string | null; closed: boolean; kept: { id: string; code: string; ward: string } | null; beds: Free[] };

/** Keeps a free bed for one patient who is coming in. The rooms the family asked for stand first. */
export default async function KeepBedPage({ params }: { params: { case: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('bed.manage') || !uuid.test(params.case)) notFound();
  const { data } = await createClient().schema('crm').rpc('bed_keep_page', { p_case: params.case });
  const c = data as Keep | null;
  if (!c) notFound();
  const list = c.beds.map((b) => ({ id: b.id, code: b.code, ward: b.ward.toLowerCase().includes(b.room.toLowerCase()) ? b.ward : `${b.ward}, ${b.room}` }));
  return (
    <div className="max-w-3xl">
      <Back href="/beds">Beds</Back>
      <HeadSlip stub={<Stub ticket={c.kept?.code ?? null} icon="arrivals" time={!c.kept && c.planned ? dayMonth(c.planned) : undefined} />} person={c.person} name={c.name} h1={c.h1} practice={c.practice}>
        <p className="text-lg font-semibold" data-keep-words>{[c.what ?? 'Admission', plain(c.doctor)].filter(Boolean).join(', ')}</p>
        <p className="text-base">{c.planned ? <><span>Comes in</span> <b data-keep-words>{dayWord(c.planned)}</b></> : <span>No admission date yet</span>}{c.room ? <>, <span>wants</span> <b data-keep-words>{c.room}</b></> : null}</p>
        {c.kept ? <p className="text-base font-semibold text-teal-800"><span>Kept</span>: <span data-keep-words>{c.kept.code}, {c.kept.ward}</span></p> : null}
      </HeadSlip>
      {c.closed || !c.planned ? <p className="mt-6 rounded-lg bg-amber-50 p-4 text-base text-amber-950">{c.closed ? 'This patient is no longer waiting for an admission.' : 'A bed is kept once the admission date is fixed.'}</p>
        : <section className="mt-6"><h2 className="mb-3 text-lg font-semibold">{c.kept ? 'Take another bed' : 'Which bed?'}</h2><KeepBed caseId={c.id} beds={list} /></section>}
    </div>
  );
}
