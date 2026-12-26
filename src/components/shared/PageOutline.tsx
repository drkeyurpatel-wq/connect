/** The outline of a list, shown in the frame while the next screen is on its way. */
export function PageOutline() {
  return (
    <div aria-hidden>
      <div className="h-9 w-56 rounded-lg bg-slate-100" />
      <div className="mt-3 h-5 w-80 max-w-full rounded bg-slate-100" />
      <div className="mt-6 space-y-3">{Array.from({ length: 5 }, (_, i) => <div key={i} className="h-24 rounded-lg bg-slate-100" />)}</div>
    </div>
  );
}
