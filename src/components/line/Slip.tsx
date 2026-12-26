import Link from '@/components/shared/Link';

const BUTTON = 'inline-flex min-h-11 min-w-[6rem] items-center justify-center rounded-md px-3.5 text-head font-semibold active:opacity-80 disabled:opacity-60 xl:min-h-9 xl:text-grid';
export const buttonClass = (kind: 'main' | 'plain' = 'main') => `${BUTTON} ${kind === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white text-slate-900'}`;
export function Go({ href, children, kind = 'main' }: { href: string; children: React.ReactNode; kind?: 'main' | 'plain' }) {
  return <Link href={href} className={buttonClass(kind)}>{children}</Link>;
}

export function Failed() {
  return <p role="alert" className="mt-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-grid text-red-900">The list could not be loaded. Refresh the page. If it keeps happening, tell your supervisor.</p>;
}
