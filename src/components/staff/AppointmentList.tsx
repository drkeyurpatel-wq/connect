import Link from '@/components/shared/Link';
import { formatDateTimeIST } from '@/lib/format';
import { STATUS_LABEL } from '@/lib/appointments';

export type AppointmentRow = { id: string; slot_start: string; status: string; consultant_name: string; type_name: string };

/** A short list of someone's appointments, used on the lead screen and the patient screen. */
export function AppointmentList({ rows, bookHref }: { rows: AppointmentRow[]; bookHref: string | null }) {
  return (
    <>
      {rows.length === 0 ? <p className="text-sm text-slate-600">No appointments yet.</p> : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/appointments/${r.id}`} className="block rounded-lg border border-slate-200 p-3 text-sm hover:border-brand">
                <span className="font-medium">{formatDateTimeIST(r.slot_start)}</span>
                <span className="text-slate-600"> · {r.consultant_name} · {r.type_name}</span>
                <span className="mt-1 block text-xs font-semibold text-slate-700">{STATUS_LABEL[r.status] ?? r.status}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {bookHref ? (
        <Link href={bookHref} className="mt-3 flex h-12 items-center justify-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Book appointment</Link>
      ) : null}
    </>
  );
}
