/** Shown inside the frame while the next screen is being prepared. It appears only when that takes longer than a blink. */
export default function Loading() {
  return (
    <div className="appear-late" aria-busy="true" aria-label="Loading">
      <div className="h-9 w-56 rounded-lg bg-slate-100" />
      <div className="mt-3 h-5 w-80 max-w-full rounded bg-slate-100" />
      <div className="mt-6 space-y-3">{Array.from({ length: 5 }, (_, i) => <div key={i} className="h-24 rounded-lg bg-slate-100" />)}</div>
    </div>
  );
}
