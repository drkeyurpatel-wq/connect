import Link from '@/components/shared/Link';
import { ageSex } from './Slip';

/** The way back to the list a page came from. */
export function Back({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">‹ <span className="ml-1">{children}</span></Link>;
}

/** The top of a page about one patient: the stub, the name (opens the patient's page), and what this page is about. */
export function HeadSlip({ stub, person, name, age, sex, h1, practice, children, side }: { stub: React.ReactNode; person?: string | null; name: string; age?: number | null; sex?: string | null; h1?: string | null; practice?: boolean; children?: React.ReactNode; side?: React.ReactNode }) {
  return (
    <header className="slip">
      {stub}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-8 gap-y-3 p-3 sm:px-5">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="flex flex-wrap items-baseline gap-x-3">
            {person ? <Link href={`/people/${person}`} className="page-title break-words underline-offset-4 hover:underline" data-keep-words>{name}</Link> : <span className="page-title break-words" data-keep-words>{name}</span>}
            <span className="text-base text-slate-600" data-keep-words>{[ageSex(age, sex), h1].filter(Boolean).join(', ')}</span>
            {practice ? <span className="rounded bg-slate-200 px-1.5 text-xs font-medium">Practice</span> : null}
          </h1>
          {children}
        </div>
        {side}
      </div>
    </header>
  );
}

/** Facts in two columns: what it is, and the value. Empty ones are left out. */
export function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-slate-200 border-y border-slate-200">
      {rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => <div key={k} className="flex flex-wrap justify-between gap-x-6 py-2.5 text-base"><dt className="text-slate-600">{k}</dt><dd className="min-w-0 break-words font-medium" data-keep-words={typeof v === 'string' ? true : undefined}>{v}</dd></div>)}
    </dl>
  );
}
