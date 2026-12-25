import Link from '@/components/shared/Link';
import { BrandMark } from '@/components/shared/BrandMark';

export const metadata = { title: 'Page not found · Health1 Connect' };

/** Shown for any address that leads nowhere: says so plainly and offers the way back. */
export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="card w-full max-w-sm p-6">
        <BrandMark />
        <h1 className="mt-5 text-xl font-semibold">This page is not here</h1>
        <p className="mt-2 text-base text-slate-700">The link may be old or typed wrongly. If someone sent it to you, ask them for a new one.</p>
        <Link href="/" className="mt-5 flex h-12 items-center justify-center rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg">Go to My work</Link>
      </div>
    </main>
  );
}
