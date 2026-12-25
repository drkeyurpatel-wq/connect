import Link from '@/components/shared/Link';

export type RailStop = { key: string; label: string; value: string; sub?: string; href?: string; tone?: 'calm' | 'warn' | 'late' };
export type RailStage = { label: string; stops: RailStop[] };

const toneClass = {
  calm: 'text-slate-900',
  warn: 'text-amber-800',
  late: 'text-red-800',
} as const;

/**
 * Today's numbers laid out along the patient's journey, in the order a patient moves through Health1.
 * The rail line joins the stages; a stop that needs attention carries a coloured dot on the rail. Every number with a link opens its list.
 */
export function JourneyRail({ title, note, stages }: { title: string; note: string; stages: RailStage[] }) {
  if (stages.length === 0) return null;
  return (
    <section aria-labelledby="rail-title" className="rounded-2xl bg-white px-4 pb-4 pt-4 shadow-[0_1px_0_rgba(15,118,110,0.08)] ring-1 ring-slate-200">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="rail-title" className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-slate-600">{note}</p>
      </div>
      <ol className="-mx-4 mt-3 flex snap-x gap-0 overflow-x-auto px-4 pb-1">
        {stages.map((st, si) => (
          <li key={st.label} className="relative min-w-[9.75rem] flex-1 snap-start pr-4 md:min-w-[11.5rem]">
            <div className="relative flex items-center">
              <span className={`h-[3px] flex-1 ${si === 0 ? 'bg-gradient-to-r from-transparent to-brand/60' : 'bg-brand/60'}`} aria-hidden />
              <span className="mx-1 h-3 w-3 shrink-0 rounded-full border-2 border-brand bg-white" aria-hidden />
              <span className={`h-[3px] flex-1 ${si === stages.length - 1 ? 'bg-gradient-to-l from-transparent to-brand/60' : 'bg-brand/60'}`} aria-hidden />
            </div>
            <h3 className="mt-2 text-sm font-semibold text-brand">{st.label}</h3>
            <ul className="mt-1 space-y-1">
              {st.stops.map((s) => {
                const body = (
                  <>
                    <span className={`block text-[1.75rem] font-semibold leading-none ${toneClass[s.tone ?? 'calm']}`}>{s.value}</span>
                    <span className="mt-1 block text-sm leading-snug text-slate-700">
                      {s.tone && s.tone !== 'calm' ? <span className={`mr-1.5 inline-block h-2 w-2 rounded-full align-middle ${s.tone === 'late' ? 'bg-red-600' : 'bg-amber-500'}`} aria-hidden /> : null}
                      {s.label}
                    </span>
                    {s.sub ? <span className="block text-xs text-slate-500">{s.sub}</span> : null}
                  </>
                );
                return (
                  <li key={s.key}>
                    {s.href ? (
                      <Link href={s.href} className="block rounded-lg px-2 py-2 -mx-2 hover:bg-teal-50 focus-visible:bg-teal-50">{body}</Link>
                    ) : <div className="px-0 py-2">{body}</div>}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}
