'use client';

import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import Link from '@/components/shared/Link';
import { otReasons } from '@/app/(staff)/queue-actions';
import { cancelCase, saveDetails } from '@/app/(staff)/ot/actions';
import type { Reason } from '@/lib/answers';
import { clock } from '@/lib/due';
import { plain } from '@/lib/line';
import { OUT_TO } from '@/lib/ot';
import { Act, Field, field, Go, Pick } from './step-parts';
import { btn, cx } from './ui';

export type TeamOp = { id: string; at: string; end: string; room: string | null; status: string; anaesthetist: string | null; implant_needed: boolean | null; implant_ready: boolean; equipment: string | null; out_at?: string | null; out_to?: string | null };
const IMPLANT: [string, string][] = [['no', 'Not needed'], ['waiting', 'Not here yet'], ['ready', 'It is here']];

/**
 * The booked operation on the page of the patient: when, who and with what, and for the theatre desk the team and implant, another time or theatre, and
 * the way to cancel. The same on the page of the operation and on the page of the stay.
 */
export function TheatreTeam({ o, surgeon, book, can, onDone }: { o: TeamOp | null; surgeon: string | null; /** Where the theatre is booked for this patient, for the desk that books. */ book: string | null; can: boolean; onDone: () => void }) {
  const [open, setOpen] = useState<'' | 'team' | 'cancel'>(''); const close = () => { setOpen(''); onDone(); };
  if (!o) return book ? <Link href={book} className={btn('main', 'md')}><span>Book the theatre</span><ArrowRight className="h-4 w-4" aria-hidden /></Link> : <p className="text-grid text-slate-600">The theatre desk books the time.</p>;
  const over = o.status === 'out'; const before = o.status === 'booked' || o.status === 'sent_for';
  const rows: [string, React.ReactNode, boolean?][] = [['Time', <span key="t" data-keep-words>{clock(o.at)} – {clock(o.end)}</span>], ['Theatre', <span key="r" data-keep-words>{o.room}</span>], ['Surgeon', <span key="s" data-keep-words>{plain(surgeon)}</span>],
    ['Anaesthetist', o.anaesthetist ? <span key="a" data-keep-words>{plain(o.anaesthetist)}</span> : <span key="a">Not written yet</span>, !o.anaesthetist && !over],
    ...(o.implant_needed ? [['Implant', <span key="i">{o.implant_ready ? 'Here' : 'Not here yet'}</span>, !o.implant_ready && !over] as [string, React.ReactNode, boolean]] : o.implant_needed === null && !over ? [['Implant', <span key="i">Nobody has said yet</span>, true] as [string, React.ReactNode, boolean]] : []),
    ...(o.equipment ? [['Special equipment', <span key="e" data-keep-words>{o.equipment}</span>] as [string, React.ReactNode]] : []), ...(o.out_at ? [['Out of theatre', <span key="o"><span data-keep-words>{clock(o.out_at)}</span>{o.out_to ? <>, <span>{OUT_TO[o.out_to] ?? o.out_to}</span></> : null}</span>] as [string, React.ReactNode]] : [])];
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-grid sm:flex sm:flex-wrap">{rows.map(([k, v, bad]) => <div key={k}><dt className="text-xs text-slate-600">{k}</dt><dd className={cx('font-medium', bad && 'text-amber-800')}>{v}</dd></div>)}</dl>
      {can && !over ? <div className="flex flex-wrap gap-1.5">
        <button type="button" aria-expanded={open === 'team'} onClick={() => setOpen(open === 'team' ? '' : 'team')} className={cx(btn(!o.anaesthetist || o.implant_needed === null ? 'main' : 'plain'), 'max-lg:h-11')}>Team, implant, equipment</button>
        {before ? <><Link href={`/ot/new?move=${o.id}`} className={cx(btn(), 'max-lg:h-11')}>Another time or theatre</Link>
          <button type="button" aria-expanded={open === 'cancel'} onClick={() => setOpen(open === 'cancel' ? '' : 'cancel')} className={cx(btn(), 'max-lg:h-11')}>Cancel the operation</button></> : null}</div> : null}
      {open === 'team' ? <Team o={o} onDone={close} /> : open === 'cancel' ? <Cancel id={o.id} onDone={close} /> : null}
    </div>
  );
}

function Team({ o, onDone }: { o: TeamOp; onDone: () => void }) {
  const [implant, setImplant] = useState(o.implant_needed === null ? '' : !o.implant_needed ? 'no' : o.implant_ready ? 'ready' : 'waiting');
  return (
    <Act action={saveDetails} fields={{ booking_id: o.id }} onDone={onDone} className="space-y-3 rounded-md bg-slate-50 p-3">
      <div className="grid gap-3 sm:grid-cols-2"><Field label="Anaesthetist"><input name="anaesthetist" maxLength={120} defaultValue={o.anaesthetist ?? ''} autoComplete="off" className={field} /></Field><Field label="Special equipment"><input name="equipment" maxLength={200} defaultValue={o.equipment ?? ''} autoComplete="off" className={field} /></Field></div>
      <Pick name="implant" label="Implant or special items" options={IMPLANT} value={implant} onPick={setImplant} /><Go wide={false}>Save</Go>
    </Act>
  );
}

function Cancel({ id, onDone }: { id: string; onDone: () => void }) {
  const [list, setList] = useState<Reason[] | null>(null); const [why, setWhy] = useState('');
  useEffect(() => { let on = true; void otReasons().then((x) => { if (on) setList(x); }); return () => { on = false; }; }, []);
  if (!list) return <div className="h-20 animate-pulse rounded-md bg-slate-100" aria-busy="true" />;
  return (
    <Act action={cancelCase} fields={{ booking_id: id }} onDone={onDone} className="space-y-3 rounded-md bg-slate-50 p-3">
      <Pick name="reason_code" label="Why?" options={list.map((r) => [r.code, r.name])} value={why} onPick={setWhy} />
      <p className="text-grid text-slate-600">The counsellor is asked to fix a new date and to tell the patient.</p><Go wide={false}>Cancel the operation</Go>
    </Act>
  );
}
