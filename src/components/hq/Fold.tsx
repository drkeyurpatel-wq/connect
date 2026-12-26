import { ChevronDown } from 'lucide-react';
import { cx } from './ui';

/** Something that is seldom needed: one line, and its form underneath when it is opened. */
export function Fold({ label, open, small, children }: { label: string; open?: boolean; /** Under a line of a list. */ small?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group/fold">
      <summary className={cx('flex cursor-pointer list-none items-center gap-2 font-medium [&::-webkit-details-marker]:hidden', small ? 'min-h-8 text-xs text-teal-800 hover:underline' : 'min-h-10 px-3 text-grid hover:bg-slate-50')}><span className={small ? '' : 'flex-1'}>{label}</span><ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform group-open/fold:rotate-180" aria-hidden /></summary>
      <div className={small ? 'pb-2 pt-1' : 'px-3 pb-3 pt-1'}>{children}</div>
    </details>
  );
}
