import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { BLOCKS, BLOCK_TYPES, LANGUAGES, SAMPLE, blockSummary, hasSample, readBlocks, type Lang } from '@/lib/pages';
import { StaffShell } from '@/components/staff/StaffShell';
import { PageBlocks } from '@/components/public/PageBlocks';
import { changeBlockOrder } from '../actions';
import { PageDetailsForm, StatusForm } from '../PageForms';

type Page = { id: string; slug: string; title: string; language: Lang; status: string; blocks: unknown; campaign_id: string; programme_id: string | null; programme: { name: string } | null };
const small = 'h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium';

/** One landing page: its blocks, how it looks, and the button that puts it live. */
export default async function PageEdit({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const { data } = await createClient().schema('crm').from('landing_page').select('id, slug, title, language, status, blocks, campaign_id, programme_id, programme:programme_id(name)').eq('id', params.id).is('deleted_at', null).maybeSingle();
  const page = data as unknown as Page | null;
  if (!page) notFound();
  const can = permissions.has('marketing.manage');
  const blocks = readBlocks(page.blocks);
  const live = page.status === 'published';
  const hasForm = blocks.some((b) => b.type === 'form');
  const languages = Object.entries(LANGUAGES).map(([value, label]) => ({ value, label }));

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/marketing/pages" className="text-sm font-medium text-brand">‹ Pages</Link>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <h1 className="break-words text-xl font-semibold">{page.title}</h1>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${live ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-200 text-slate-800'}`}>{live ? 'Live' : 'Draft'}</span>
      </div>
      <p className="mt-1 break-all text-sm text-slate-700">Address: /p/{page.slug}{page.programme ? ` · registration page for ${page.programme.name}` : ''}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {live ? <a href={`/p/${page.slug}`} target="_blank" rel="noopener noreferrer" className={`${small} flex items-center`}>Open the live page</a> : null}
        <Link href={`/marketing/${page.campaign_id}`} className={`${small} flex items-center`}>QR code, short link and numbers</Link>
        {page.programme_id ? <Link href={`/events/${page.programme_id}`} className={`${small} flex items-center`}>Open the event</Link> : null}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          {can ? (
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="text-base font-semibold">{live ? 'This page is live' : 'This page is a draft'}</h2>
              <p className="mt-1 text-sm text-slate-700">{live ? 'Anyone with the address can open it. Changes you save show at once.' : 'Nobody outside can open it yet.'}</p>
              {!live && hasSample(blocks) ? <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Lines that start with {SAMPLE.trim()} are samples. Change or remove them before putting the page live.</p> : null}
              <div className="mt-3"><StatusForm id={page.id} live={live} /></div>
            </section>
          ) : null}

          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-base font-semibold">Blocks, from top to bottom</h2>
            {blocks.length === 0 ? <p className="mt-2 text-sm text-slate-600">No blocks yet. Add one below.</p> : (
              <ol className="mt-3 space-y-2">
                {blocks.map((b, i) => (
                  <li key={i} className="rounded-lg border border-slate-200 p-3">
                    <span className="block text-sm font-semibold">{i + 1}. {BLOCKS[b.type].label}</span>
                    <span className="block break-words text-sm text-slate-700">{blockSummary(b)}</span>
                    {can ? (
                      <span className="mt-2 flex flex-wrap gap-2">
                        <Link href={`/marketing/pages/${page.id}/block/${i}`} className={`${small} flex items-center`}>Change</Link>
                        {(['up', 'down', 'remove'] as const).map((what) => ((what === 'up' && i === 0) || (what === 'down' && i === blocks.length - 1) ? null : (
                          <form key={what} action={changeBlockOrder}>
                            <input type="hidden" name="id" value={page.id} /><input type="hidden" name="index" value={i} /><input type="hidden" name="what" value={what} />
                            <button type="submit" className={small}>{what === 'up' ? 'Move up' : what === 'down' ? 'Move down' : 'Remove'}</button>
                          </form>
                        )))}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
            {can ? (
              <form action={`/marketing/pages/${page.id}/block/new`} className="mt-4 flex flex-wrap items-end gap-2">
                <label className="block grow"><span className="mb-1 block text-sm font-medium">Add a block</span>
                  <select name="type" defaultValue="text" className="h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base">
                    {BLOCK_TYPES.filter((t) => !(t === 'form' && hasForm)).map((t) => <option key={t} value={t}>{BLOCKS[t].label}: {BLOCKS[t].about}</option>)}
                  </select>
                </label>
                <button type="submit" className="h-12 rounded-lg border border-slate-400 bg-white px-5 text-base font-semibold">Add</button>
              </form>
            ) : null}
          </section>

          {can ? (
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="mb-3 text-base font-semibold">Title and language</h2>
              <PageDetailsForm id={page.id} title={page.title} language={page.language} languages={languages} />
            </section>
          ) : null}
        </div>

        <section aria-label="How the page looks">
          <h2 className="text-base font-semibold">How the page looks</h2>
          <div className="mt-2 rounded-xl border border-slate-300 bg-slate-50 p-4">
            <p className="mb-4 text-2xl font-semibold text-brand">Health1 Hospitals</p>
            <PageBlocks blocks={blocks} lang={page.language} form={<p className="rounded-xl border border-dashed border-slate-400 bg-white p-4 text-sm text-slate-600">{page.programme_id ? 'The registration form appears here.' : 'The enquiry form appears here.'}</p>} />
          </div>
        </section>
      </div>
    </StaffShell>
  );
}
