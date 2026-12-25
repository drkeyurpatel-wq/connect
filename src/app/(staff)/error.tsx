'use client';

/** Shown inside the frame when a screen fails to load. The menu still works; the details stay in the server log. */
export default function ScreenError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="max-w-xl">
      <h1 className="page-title">This screen did not load</h1>
      <p className="mt-2 text-base text-slate-700">Try again. If it keeps happening, tell your supervisor which screen it was.</p>
      <button type="button" onClick={() => reset()} className="mt-6 h-12 rounded-lg bg-brand px-6 text-base font-semibold text-brand-fg">Try again</button>
    </div>
  );
}
