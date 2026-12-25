import Link from '@/components/shared/Link';
import { ICONS } from '@/components/staff/icons';
import type { Due } from '@/lib/due';

export type Tone = Due['tone'] | 'plain';

/** The stub at the start of a row, like the paper slip a patient holds: the token number, the bed, a time, the patient's initials, or a picture of the work. */
export function Stub({ ticket, icon, tone = 'plain', time, initials }: { ticket: string | null; icon: string; tone?: Tone; time?: string; initials?: string }) {
  const Icon = ICONS[icon] ?? ICONS.work;
  const token = ticket?.startsWith('Token ') ? ticket.slice(6) : null;
  return (
    <span className={`slip-stub ${tone === 'late' ? 'is-late' : tone === 'soon' ? 'is-soon' : ''}`}>
      {token ? <><span className="text-xs font-medium">Token</span><span className="text-2xl font-bold leading-none">{token}</span></>
        : time ? <><span className="text-lg font-bold leading-none" data-keep-words>{time.split(' ')[0]}</span><span className="text-sm font-medium" data-keep-words>{time.split(' ')[1]}</span></>
        : ticket ? <><span className="text-xs font-medium">Bed</span><span className={`font-bold leading-tight ${ticket.length > 5 ? 'text-sm' : 'text-base'} whitespace-nowrap`} data-keep-words>{ticket}</span></>
        : initials ? <span className="text-xl font-bold" data-keep-words aria-hidden>{initials}</span>
        : <Icon className="h-6 w-6" aria-hidden />}
    </span>
  );
}

/** "Late by 2 h", "By 4:30 pm". Red only for late, amber only for soon, and always with the word. */
export function DueText({ due, className = '' }: { due: Due | null; className?: string }) {
  if (!due) return null;
  return <span className={`${due.tone === 'late' ? 'font-semibold text-red-700' : due.tone === 'soon' ? 'font-semibold text-amber-800' : 'text-slate-600'} ${className}`}>{due.word} {due.time}</span>;
}

const SEX: Record<string, string> = { male: 'M', female: 'F', other: 'O' };
/** "54 M", for telling two patients with the same name apart. */
export function ageSex(age: number | null | undefined, sex: string | null | undefined): string {
  return [age === null || age === undefined ? '' : String(age), sex ? SEX[sex] ?? '' : ''].filter(Boolean).join(' ');
}

/** The patient's name with age, sex and Health1 ID. The name opens the patient's page. */
export function Who({ id, name, age, sex, h1, practice }: { id: string | null; name: string | null; age?: number | null; sex?: string | null; h1?: string | null; practice?: boolean }) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-2.5">
      {id ? <Link href={`/people/${id}`} className="break-words text-lg font-semibold leading-snug text-slate-900 underline-offset-4 hover:underline" data-keep-words>{name}</Link> : <span className="text-lg font-semibold leading-snug" data-keep-words>{name}</span>}
      {ageSex(age, sex) ? <span className="text-sm text-slate-600" data-keep-words>{ageSex(age, sex)}</span> : null}
      {h1 ? <span className="text-sm text-slate-500" data-keep-words>{h1}</span> : null}
      {practice ? <span className="rounded bg-slate-200 px-1.5 text-xs font-medium">Practice</span> : null}
    </span>
  );
}

/** One patient, one row: the stub, who and what, the time, and one button. */
export function Slip({ stub, children, side, action, below, id, marked, group }: { stub: React.ReactNode; children: React.ReactNode; side?: React.ReactNode; action?: React.ReactNode; below?: React.ReactNode; id?: string; marked?: boolean; group?: string }) {
  return (
    <li id={id} data-group={group} className={`slip scroll-mt-24 ${marked ? 'ring-2 ring-teal-700' : ''}`}>
      {stub}
      <div className="min-w-0 flex-1 p-3 sm:px-4 lg:px-3 lg:py-1.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">{children}</div>
          {side ? <div className="min-w-0 flex-1 text-base sm:max-w-[13rem] sm:flex-none sm:text-right">{side}</div> : null}
          {action ? <div className={`shrink-0 ${side ? '' : 'ml-auto'}`}>{action}</div> : null}
        </div>
        {below}
      </div>
    </li>
  );
}

const BUTTON = 'inline-flex min-h-12 min-w-[6.5rem] items-center justify-center rounded-lg px-4 text-base font-semibold active:opacity-80 disabled:opacity-60';
export const buttonClass = (kind: 'main' | 'plain' = 'main') => `${BUTTON} ${kind === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white text-slate-900'}`;
export function Go({ href, children, kind = 'main' }: { href: string; children: React.ReactNode; kind?: 'main' | 'plain' }) {
  return <Link href={href} className={buttonClass(kind)}>{children}</Link>;
}

/** Nothing on a list: say so, and what will bring something here. */
export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mt-6 rounded-lg border border-dashed border-slate-300 px-5 py-8 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {children ? <p className="mx-auto mt-1 max-w-md text-base text-slate-600">{children}</p> : null}
    </div>
  );
}

export function Failed() {
  return <p role="alert" className="mt-6 rounded-lg border border-red-300 bg-red-50 p-4 text-base text-red-900">The list could not be loaded. Refresh the page. If it keeps happening, tell your supervisor.</p>;
}
