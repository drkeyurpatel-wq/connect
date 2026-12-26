import Link from '@/components/shared/Link';

export type BoardCard = {
  id: string;
  title: string;
  line?: string;
  href?: string;
  colour?: 'green' | 'amber' | 'red' | 'none';
  badge?: string;
};
/** `count`: how many are in the stage, when not all of them are shown. */
export type BoardColumn = { id: string; title: string; count?: number; cards: BoardCard[] };

const edge: Record<NonNullable<BoardCard['colour']>, string> = {
  green: 'border-l-emerald-500', amber: 'border-l-amber-500', red: 'border-l-red-600', none: 'border-l-slate-300',
};

/** The one board used for every stage view: a column per stage, a card per patient. Scrolls sideways on a phone. */
export function Board({ columns, empty }: { columns: BoardColumn[]; empty: string }) {
  return (
    <div className="-mx-3 overflow-x-auto px-3 pb-2 sm:-mx-4 sm:px-4">
      <div className="flex gap-3">
        {columns.map((col) => (
          <section key={col.id} className="w-64 shrink-0 rounded-xl bg-slate-100 p-3">
            <h2 className="flex items-baseline justify-between text-sm font-semibold">
              <span>{col.title}</span>
              <span className="text-slate-600">{(col.count ?? col.cards.length).toLocaleString('en-IN')}</span>
            </h2>
            {col.cards.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">{empty}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {col.cards.map((card) => {
                  const body = (
                    <div className={`rounded-lg border border-l-4 border-slate-200 bg-white p-3 ${edge[card.colour ?? 'none']}`}>
                      <div className="break-words text-sm font-medium">{card.title}</div>
                      {card.line ? <div className="mt-0.5 text-xs text-slate-600">{card.line}</div> : null}
                      {card.badge ? <div className="mt-1 text-xs font-medium text-slate-700">{card.badge}</div> : null}
                    </div>
                  );
                  return <li key={card.id}>{card.href ? <Link href={card.href}>{body}</Link> : body}</li>;
                })}
              </ul>
            )}
            {(col.count ?? 0) > col.cards.length ? <p className="mt-3 text-xs text-slate-600">The {col.cards.length} longest waiting are shown.</p> : null}
          </section>
        ))}
      </div>
    </div>
  );
}
