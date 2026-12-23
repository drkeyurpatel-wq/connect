/** The Health1 logo with "Connect", the same on sign-in, error pages and patient pages. */
export function BrandMark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const h = size === 'lg' ? 'h-14' : 'h-11';
  return (
    <span className="flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/health1-logo.webp" alt="Health1" className={`${h} w-auto object-contain`} />
      <span className="whitespace-nowrap border-l border-slate-200 pl-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Connect</span>
    </span>
  );
}
