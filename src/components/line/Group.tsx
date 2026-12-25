/** One part of a list, with its name and how many are in it. A part with nobody in it is left out by the screen. */
export function Group({ title, n, late, children, id }: { title: string; n: number; late?: boolean; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="mt-7 scroll-mt-20 lg:mt-4">
      <h2 className="flex items-center gap-2.5 text-lg font-semibold"><span>{title}</span><span className={`min-w-7 rounded-full px-2 text-center text-base ${late ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-700'}`}>{n}</span></h2>
      <ul className="mt-2.5 space-y-2.5 lg:mt-1.5">{children}</ul>
    </section>
  );
}

/** Links that are not the main thing on the screen, in one quiet row. */
export function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 flex flex-wrap gap-x-6 text-base">{children}</p>;
}
export const quietLink = 'inline-flex min-h-11 items-center font-medium text-teal-800 underline-offset-4 hover:underline';
