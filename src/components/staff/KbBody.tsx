import { kbBlocks } from '@/lib/knowledge';

/** The text of an article: what to read out stands on green, a list as a list. */
export function KbBody({ body, small }: { body: string; /** Beside a form, where the page itself is read. */ small?: boolean }) {
  return (
    <div className={small ? 'space-y-2 text-grid leading-normal text-slate-800' : 'space-y-2.5 text-name leading-relaxed text-slate-800'}>
      {kbBlocks(body).map((b, i) => b.type === 'list'
        ? <ul key={i} className="list-disc space-y-1 pl-5 marker:text-slate-400">{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
        : b.type === 'say'
          ? <p key={i} className="rounded-r-md border-l-[3px] border-brand bg-teal-50 px-3 py-2"><span className="mr-1.5 text-xs font-semibold text-teal-900">Say</span><span>{b.text}</span></p>
          : <p key={i}>{b.text}</p>)}
    </div>
  );
}
