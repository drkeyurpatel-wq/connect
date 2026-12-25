import { dayWord, dueOf } from '@/lib/due';
import { KIND } from '@/lib/work';
import { DueText, Go, Slip, Stub, Who } from './Slip';

export type LineItem = {
  person_id: string; name: string; h1: string; age: number | null; sex: string | null; ticket: string | null; stop: string; kind: string; id: string; what: string | null; doctor: string | null;
  state: string; state_on: string | null; due_at: string | null; late: boolean; nobody: boolean; days_late: number | null; desk: string | null; staff: string | null; task_id: string | null;
  more: { stop: string; kind: string; id: string; what: string | null; doctor: string | null; state: string; state_on: string | null }[];
};

const STOP_ICON: Record<string, string> = { enquiry: 'leads', appointment: 'appointments', opd: 'opd', tests: 'tests', surgery: 'surgery', bed: 'beds', theatre: 'theatre', home: 'discharge', followup: 'followups' };

/** "Not called yet", "Admission date was 23 Dec": the state in fixed words, with its date after it. */
export function State({ state, on }: { state: string; on: string | null }) {
  return <><span>{state}</span>{on ? <span> {dayWord(on)}</span> : null}</>;
}

/** Patients on the line, each with what is open, who has it and since when. */
export function LineRows({ rows }: { rows: LineItem[] }) {
  return (
    <ul className="mt-4 space-y-2.5">
      {rows.map((r) => {
        const due = r.late || r.nobody ? null : dueOf(r.due_at);
        const late = r.late || r.nobody;
        return (
          <Slip key={r.person_id} stub={<Stub ticket={r.ticket} icon={STOP_ICON[r.stop] ?? 'work'} tone={late ? 'late' : 'plain'} />}
            side={<>
              {r.nobody ? <span className="block font-semibold text-red-700">Nobody has this</span> : null}
              {r.late && !r.nobody ? <span className="block font-semibold text-red-700">{r.days_late && r.days_late > 0 ? <>{r.days_late} {r.days_late === 1 ? 'day late' : 'days late'}</> : 'Late today'}</span> : null}
              <DueText due={due} className="block" />
              {r.desk ? <span className="block text-sm text-slate-600"><span>{r.desk}</span>{r.staff ? <span data-keep-words>, {r.staff}</span> : null}</span> : null}
            </>}
            action={<Go href={`/people/${r.person_id}`}>Open</Go>}
            below={r.more.length > 0 ? <p className="mt-1.5 text-sm text-slate-600">Also open: {r.more.map((m, i) => <span key={m.id}>{i > 0 ? ', ' : ''}<span>{KIND[m.kind] ?? m.kind}</span>{m.what ? <span data-keep-words> ({m.what})</span> : null}</span>)}</p> : null}>
            <Who id={r.person_id} name={r.name} age={r.age} sex={r.sex} h1={r.h1} />
            {r.state === 'Waiting for' && r.what ? <><span className="block break-words text-base text-slate-900"><span>Waiting for</span>: <span data-keep-words>{r.what}</span></span>{r.doctor ? <span className="block text-base text-slate-600" data-keep-words>{r.doctor}</span> : null}</> : (
              <><span className="block text-base text-slate-900"><State state={r.state} on={r.state_on} /></span>
                {r.what || r.doctor ? <span className="block break-words text-base text-slate-600" data-keep-words>{[r.what, r.doctor].filter(Boolean).join(', ')}</span> : null}</>)}
          </Slip>
        );
      })}
    </ul>
  );
}
