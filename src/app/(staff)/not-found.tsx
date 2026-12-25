import Link from '@/components/shared/Link';

/** A staff link that leads nowhere, or to something this person may not open. */
export default function NotFound() {
  return (
    <div className="max-w-xl">
      <h1 className="page-title">This page is not here</h1>
      <p className="mt-2 text-base text-slate-700">It may be closed already, or it belongs to a desk you do not work for. If a colleague sent you the link, ask them.</p>
      <Link href="/" className="mt-6 inline-flex h-12 items-center rounded-lg bg-brand px-6 text-base font-semibold text-brand-fg">Go to my home screen</Link>
    </div>
  );
}
