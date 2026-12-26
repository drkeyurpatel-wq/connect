import Link from '@/components/shared/Link';
import { Chip, cx, type Tone } from '@/components/hq/ui';

export type BoardCard = { id: string; title: string; line?: React.ReactNode; href?: string; tone?: Tone; badge?: string };
/** `count`: how many are in the stage, when not all of them are shown. */
export type BoardColumn = { id: string; title: string; count?: number; cards: BoardCard[] };

const EDGE: Record<Tone, string> = { good: 'border-l-emerald-500', warn: 'border-l-amber-500', bad: 'border-l-red-600', info: 'border-l-ai-600', none: 'border-l-slate-300' };

/** A column for each stage, a card for each patient, the longest wait first. Scrolls sideways where it does not fit. */
export function Board({ columns, empty }: { columns: BoardColumn[]; empty: string }) {
  return (
    <div className="-mx-3 overflow-x-auto px-3 pb-2 lg:mx-0 lg:px-0" tabIndex={0} role="group" aria-label="Stages">
      <div className="flex min-w-full gap-2">
        {columns.map((col) => (
          <section key={col.id} aria-label={col.title} className="flex w-60 shrink-0 flex-col rounded-lg border border-line bg-slate-50 lg:w-auto lg:min-w-[190px] lg:flex-1 lg:basis-0">
            <h2 className="flex items-baseline justify-between gap-2 border-b border-line px-2.5 py-2 text-grid font-semibold"><span className="min-w-0 truncate">{col.title}</span><span className="tabular-nums text-slate-600" data-keep-words>{(col.count ?? col.cards.length).toLocaleString('en-IN')}</span></h2>
            {col.cards.length === 0 ? <p className="px-2.5 py-4 text-center text-xs text-slate-600">{empty}</p> : (
              <ul className="space-y-1.5 p-1.5">{col.cards.map((card) => {
                const body = <span className={cx('block rounded-md border border-l-4 border-line bg-white px-2 py-1.5', EDGE[card.tone ?? 'none'], card.href && 'hover:border-slate-400')}><span className="block truncate text-grid font-semibold" data-keep-words>{card.title}</span>{card.line ? <span className="block text-xs text-slate-600">{card.line}</span> : null}{card.badge ? <span className="mt-1 block"><Chip tone={card.tone}>{card.badge}</Chip></span> : null}</span>;
                return <li key={card.id}>{card.href ? <Link href={card.href} className="block">{body}</Link> : body}</li>; })}</ul>)}
            {(col.count ?? 0) > col.cards.length ? <p className="mt-auto px-2.5 pb-2 text-xs text-slate-600"><span>The longest waiting are shown</span>: <span data-keep-words>{col.cards.length}</span></p> : null}
          </section>))}
      </div>
    </div>
  );
}
