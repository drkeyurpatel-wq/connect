'use client';

import Link from '@/components/shared/Link';
import { BrandMark } from '@/components/shared/BrandMark';

/** Shown when a screen fails to load. Offers a retry; the details stay in the server log, not on the screen. */
export default function ScreenError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="card w-full max-w-sm p-6">
        <BrandMark />
        <h1 className="mt-5 text-xl font-semibold">This screen did not load</h1>
        <p className="mt-2 text-base text-slate-700">Try again. If it keeps happening, tell your supervisor which screen it was.</p>
        <button type="button" onClick={() => reset()} className="mt-5 h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg">Try again</button>
        <Link href="/" className="mt-3 flex h-12 items-center justify-center rounded-lg border border-slate-300 px-4 text-base font-medium">Go to My work</Link>
      </div>
    </main>
  );
}
