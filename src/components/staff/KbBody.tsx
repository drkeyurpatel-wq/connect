import { kbBlocks } from '@/lib/knowledge';

/** Shows an article body: "Say:" lines as a quote to read out, "- " lines as a list. */
export function KbBody({ body }: { body: string }) {
  return (
    <div className="space-y-2 text-base leading-relaxed">
      {kbBlocks(body).map((b, i) => b.type === 'list'
        ? <ul key={i} className="list-disc space-y-1 pl-6">{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
        : b.type === 'say'
          ? <p key={i} className="rounded-lg border-l-4 border-brand bg-teal-50 px-3 py-2"><span className="block text-xs font-semibold uppercase text-teal-900">Say</span>{b.text}</p>
          : <p key={i}>{b.text}</p>)}
    </div>
  );
}
