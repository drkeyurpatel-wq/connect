import { Go, Slip, Stub, Who } from './Slip';
import { dayMonth, dayWord, daysFrom } from '@/lib/due';

/** A surgery patient that another desk has made ready for this one: who, what, when the patient comes, and the button to start. */
export type Need = { id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; what: string | null; doctor: string | null; urgency: string; planned_on: string; room_type: string | null; bed: string | null; practice: boolean };

export function NeedRow({ n, icon, href, verb, room }: { n: Need; icon: string; href: string | null; verb: string; room?: boolean }) {
  const away = daysFrom(n.planned_on);
  return (
    <Slip stub={<Stub ticket={n.bed} icon={icon} time={n.bed ? undefined : dayMonth(n.planned_on)} tone={away <= 1 ? 'late' : away <= 3 ? 'soon' : undefined} />}
      side={<span className={away <= 1 ? 'font-semibold text-red-700' : away <= 3 ? 'font-semibold text-amber-800' : 'text-slate-600'}>{n.bed ? <span>In bed already</span> : <><span>Comes in</span> <span data-keep-words>{dayWord(n.planned_on)}</span></>}</span>}
      action={href ? <Go href={href}>{verb}</Go> : null}>
      <Who id={n.person_id} name={n.name} age={n.age} sex={n.sex} h1={n.h1} practice={n.practice} />
      <span className="block break-words text-base font-medium text-slate-900" data-keep-words={n.what ? true : undefined}>{n.what ?? 'What was advised is not filled in'}</span>
      <span className="block text-base text-slate-600"><span data-keep-words>{n.doctor}</span>{room && n.room_type ? <span data-keep-words>, {n.room_type}</span> : null}{n.urgency !== 'planned' ? <>, <span className="font-semibold text-amber-800">{n.urgency === 'emergency' ? 'emergency' : 'urgent'}</span></> : null}</span>
    </Slip>
  );
}
