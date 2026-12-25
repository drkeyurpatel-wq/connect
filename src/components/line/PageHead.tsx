import { HowTo } from './HowTo';

/** The top of a main screen: its name, one line on what it shows, the one main action, and "How this works". */
export function PageHead({ title, sub, action, how, back }: { title: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode; how?: { id: string; steps: string[] }; back?: React.ReactNode }) {
  return (
    <header>
      {back}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0"><h1 className="page-title">{title}</h1>{sub ? <p className="mt-1 text-base text-slate-600">{sub}</p> : null}</div>
        {action ? <div className="flex flex-wrap gap-2">{action}</div> : null}
      </div>
      {how ? <HowTo id={how.id} steps={how.steps} /> : null}
    </header>
  );
}
