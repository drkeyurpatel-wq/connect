/** The Health1 Connect mark: the same on sign-in, error pages and the staff header. */
export function BrandMark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const box = size === 'lg' ? 'h-10 w-10 text-base' : 'h-8 w-8 text-sm';
  return (
    <span className="flex items-center gap-2 text-lg font-semibold text-brand">
      <span className={`grid place-items-center rounded-lg bg-brand font-bold text-brand-fg ${box}`} aria-hidden>H1</span>
      <span><span className="text-slate-900">Health1</span> Connect</span>
    </span>
  );
}
