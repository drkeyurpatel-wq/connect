import { formatTimeIST } from '@/lib/format';
import type { Slot } from '@/lib/appointments';

/** The times of one day as large buttons. A full time is shown but cannot be picked. */
export function SlotPicker({ slots }: { slots: Slot[] }) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {slots.map((s) => {
        const full = s.booked >= s.capacity;
        return (
          <label key={s.slot_start} className={`relative block ${full ? 'opacity-50' : 'cursor-pointer'}`}>
            <input type="radio" name="slot" value={s.slot_start} disabled={full} required className="peer sr-only" />
            <span className="flex h-14 flex-col items-center justify-center rounded-lg border border-slate-300 bg-white text-base font-medium peer-checked:border-brand peer-checked:bg-brand peer-checked:text-brand-fg peer-focus-visible:ring-2 peer-focus-visible:ring-brand">
              {formatTimeIST(s.slot_start)}
              {full ? <span className="text-xs font-normal">Full</span> : s.capacity > 1 ? <span className="text-xs font-normal">{s.capacity - s.booked} left</span> : null}
            </span>
          </label>
        );
      })}
    </div>
  );
}
