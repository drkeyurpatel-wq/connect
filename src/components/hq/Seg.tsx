import Link from '@/components/shared/Link';
import { cx } from './ui';

export type SegItem = { key: string; label: string; href: string; n?: number; late?: boolean };
/** The views of one list, side by side in one frame. The open one is marked for the eye and for a screen reader. */
export function Seg({ label, items, current }: { label: string; items: SegItem[]; current: string }) {
  return (
    <nav aria-label={label} className="-mx-3 max-w-[calc(100%+1.5rem)] overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:max-w-full sm:px-0">
      <div className="inline-flex min-w-max divide-x divide-line overflow-hidden rounded-md border border-line bg-white">
        {items.map((i) => {
          const on = i.key === current;
          return (
            <Link key={i.key} href={i.href} aria-current={on ? 'page' : undefined} className={cx('flex h-11 items-center gap-1.5 whitespace-nowrap px-3 text-head md:h-8 md:text-grid', on ? 'bg-teal-50 font-semibold text-teal-900' : 'text-slate-700 hover:bg-slate-50')}>
              <span>{i.label}</span>{i.n === undefined ? null : <span className={cx('tabular-nums', i.late && i.n > 0 ? 'font-semibold text-red-700' : 'text-slate-500')}>{i.n.toLocaleString('en-IN')}</span>}
            </Link>);
        })}
      </div>
    </nav>
  );
}
