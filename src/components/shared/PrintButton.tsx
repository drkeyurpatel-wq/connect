'use client';

/** Opens the browser's print box. Hidden on the printed page itself. */
export function PrintButton({ label = 'Print' }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="h-11 rounded-lg bg-brand px-4 text-sm font-semibold text-brand-fg print:hidden">{label}</button>
  );
}
