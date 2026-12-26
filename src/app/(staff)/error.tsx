'use client';

import { btn, Panel } from '@/components/hq/ui';

/** Shown inside the frame when a screen fails to load. The menu still works; the details stay in the server log. */
export default function ScreenError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Panel className="mx-auto mt-6 max-w-lg px-6 py-8 text-center lg:mt-14">
      <h1 className="text-xl font-semibold tracking-tight">This screen did not load</h1>
      <p className="mt-2 text-grid text-slate-700">Try again. If it keeps happening, tell your supervisor which screen it was.</p>
      <button type="button" onClick={() => reset()} className={`${btn('main', 'md')} mt-5 max-lg:h-12`}>Try again</button>
    </Panel>
  );
}
