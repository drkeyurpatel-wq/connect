import { pct, type Breakdown } from '@/lib/chart';

/** Enquiry to admission: each step as a bar of the enquiries, with the share kept from the step before. */
export function Funnel({ f, note }: { f: Breakdown['funnel']; note?: string }) {
  const steps: [string, number][] = [['Enquiries', f.leads], ['Booked an appointment', f.booked], ['Came to OPD', f.came], ['Advised admission', f.advised], ['Admitted', f.admitted]];
  return (
    <section className="card overflow-hidden">
      <div className="border-b border-slate-200 px-5 py-4"><h3 className="text-sm font-semibold text-slate-900">From enquiry to admission</h3>{note ? <p className="text-xs text-slate-500">{note}</p> : null}</div>
      <ol className="space-y-3 px-5 py-4">
        {steps.map(([label, n], i) => (
          <li key={label}>
            <div className="flex items-baseline justify-between gap-2 text-xs"><span className="text-slate-700">{label}</span>{i > 0 ? <span className="text-slate-500">{pct(n, steps[i - 1][1])}% of the step before</span> : null}</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="h-3 rounded-r-[4px] bg-teal-600" style={{ width: `${Math.max(2, pct(n, Math.max(1, f.leads)) * 0.85)}%`, opacity: 1 - i * 0.12 }} aria-hidden />
              <span className="text-xs font-semibold tabular-nums text-slate-900">{n}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
