import { btn, Panel } from '@/components/hq/ui';
import Link from '@/components/shared/Link';

/** A staff link that leads nowhere, or to something this person may not open. */
export default function NotFound() {
  return (
    <Panel className="mx-auto mt-6 max-w-lg px-6 py-8 text-center lg:mt-14">
      <h1 className="text-xl font-semibold tracking-tight">This page is not here</h1>
      <p className="mt-2 text-grid text-slate-700">It may be closed already, or it belongs to a desk you do not work for. If a colleague sent you the link, ask them.</p>
      <Link href="/" className={`${btn('main', 'md')} mt-5 max-lg:h-12`}>Go to my home screen</Link>
    </Panel>
  );
}
