import type { Facts } from '@/components/hq/StepBox';

/**
 * Whether the panel asks its reader for a step at this moment: the next one in the theatre, a bed to give, a plan to write, a sample to take. While it does, nobody is told that the desk has nothing more to do.
 * A step that waits for somebody else (the patient has to come first, the insurer has to answer) does not count.
 */
export function myTurn(m: Facts): boolean {
  const { theatre: t, stay: s, home: h, order: o, chair: c, check: k, care: v, insurance: q, case: a, opinion: p } = m;
  return Boolean(
    (t && t.can && t.today && !['out', 'cancelled'].includes(t.status))
    || (s && ((s.can_admit && (s.status === 'arrived' || !s.accepted)) || (s.can_plan && s.status !== 'arrived' && !s.plan)))
    || (h && h.can && h.steps.some((x) => x.mine && x.started && !x.done_at))
    || (o && ((o.can_step && Boolean(o.next_step)) || (o.can_see && o.own && o.status === 'reported')))
    || (c && c.can && c.today && ['arrived', 'in_chair'].includes(c.status))
    || (k && ((k.can && k.today && ['arrived', 'reviewed'].includes(k.status)) || (k.can_see && k.status === 'tests_done')))
    || (v && v.can && (v.status === 'requested' || v.missed || v.call))
    || (q && q.can && ['to_send', 'query'].includes(q.status))
    || (a && a.planned_on && ((a.theatre === 'open' && a.can_theatre) || (!a.bed && a.can_bed)))
    || (p && ((p.can && p.status === 'received') || (p.mine && p.status === 'with_doctor'))),
  );
}
