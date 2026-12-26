import { ArrowDown, ArrowUp, ExternalLink, Pencil, Plus, X } from 'lucide-react';
import { notFound } from 'next/navigation';
import { PageBlocks } from '@/components/public/PageBlocks';
import { AdWords } from '@/components/hq/CampaignTexts';
import { Sure, Tap } from '@/components/hq/step-parts';
import { SubHead } from '@/components/hq/Table';
import { btn, Chip, cx, field, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { adCheck, pageWords, type AdWord } from '@/lib/ad-words';
import { BLOCKS, BLOCK_TYPES, blockSummary, hasSample, LANGUAGES, readBlocks, SAMPLE, type Lang } from '@/lib/pages';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { changeBlockOrder } from '../actions';
import { PageDetailsForm, StatusForm } from '../PageForms';

const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
type Page = { id: string; slug: string; title: string; language: Lang; status: string; blocks: unknown; campaign_id: string; programme_id: string | null; programme: { name: string } | null; campaign: { name: string; centre_id: string | null } | null };

/** One landing page: its parts from top to bottom, how a phone shows it, and the button that puts it live. */
export default async function PageEdit({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff(); if ((!permissions.has('marketing.view') && !permissions.has('marketing.manage')) || !ID.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const [{ data }, words] = await Promise.all([crm.from('landing_page').select('id, slug, title, language, status, blocks, campaign_id, programme_id, programme:programme_id(name), campaign:campaign_id(name, centre_id)').eq('id', params.id).is('deleted_at', null).maybeSingle(), crm.from('ad_word').select('word, why, stop').eq('active', true).limit(1000)]);
  const page = data as unknown as Page | null; if (!page) notFound();
  const can = permissions.has('marketing.manage'); const blocks = readBlocks(page.blocks); const found = adCheck(pageWords(page.title, blocks), (words.data ?? []) as AdWord[]); const stop = found.some((w) => w.stop); const live = page.status === 'published'; const hasForm = blocks.some((b) => b.type === 'form'); const small = cx(btn('quiet'), 'max-lg:h-11 max-lg:w-11 lg:h-7 lg:w-7 !px-0 justify-center');
  return (
    <div>
      <SubHead back="Landing pages" backTo="/marketing/pages" title={page.title} note={<><Chip tone={live ? 'good' : undefined}>{live ? 'Live' : 'Draft'}</Chip> <span data-keep-words>/p/{page.slug}</span></>}>
        <Link href={`/marketing/${page.campaign_id}`} className={cx(btn(), 'h-11 md:h-8')}>Code, link and numbers</Link>
        {page.programme_id ? <Link href={`/events/${page.programme_id}`} className={cx(btn(), 'h-11 md:h-8')}>The event</Link> : null}
        {live ? <a href={`/p/${page.slug}`} target="_blank" rel="noopener noreferrer" className={cx(btn(), 'h-11 md:h-8')}><ExternalLink className="h-3.5 w-3.5" aria-hidden /><span>Open it</span></a> : null}
        {can ? <StatusForm id={page.id} live={live} /> : null}
      </SubHead>
      {!live && hasSample(blocks) ? <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-grid text-amber-900">The lines that start with {SAMPLE.trim()} only show how it could read. Change or take out those parts before the page goes live.</p> : null}
      {can && found.length ? <div className={cx('mt-3 rounded-md border px-3 py-2', stop ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50')}><p className={cx('text-grid font-semibold', stop ? 'text-red-900' : 'text-amber-900')}>{stop ? (live ? 'This page is live and says what an advertisement of a hospital may not say. Change these words.' : 'Change these words before the page goes live.') : 'Look at these words once more.'}</p><AdWords found={found} /></div> : null}
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_24.5rem]">
        <div className="min-w-0 space-y-3">
          <Panel className="overflow-hidden"><PanelHead title="Parts of the page" note="From top to bottom" />
            {blocks.length === 0 ? <p className="p-3 text-grid text-slate-600">Nothing here yet. Add the first part below.</p> : <ol className="divide-y divide-line">{blocks.map((b, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 px-3 py-2 text-grid"><span className="w-5 shrink-0 text-right tabular-nums text-slate-500" data-keep-words>{i + 1}</span><span className="min-w-0 flex-1 basis-32"><b className="block font-semibold">{BLOCKS[b.type].label}</b><span className="block truncate text-slate-600" data-keep-words>{blockSummary(b)}</span></span>{!live && hasSample([b]) ? <Chip tone="warn">Still a sample</Chip> : null}
                {can ? <span className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end">
                  <Link href={`/marketing/pages/${page.id}/block/${i}`} aria-label={`Change ${BLOCKS[b.type].label}`} title="Change" className={small}><Pencil className="h-3.5 w-3.5" aria-hidden /></Link>
                  {(['up', 'down', 'remove'] as const).map((what) => { const off = (what === 'up' && i === 0) || (what === 'down' && i === blocks.length - 1); const Icon = what === 'up' ? ArrowUp : what === 'down' ? ArrowDown : X; const word = what === 'up' ? 'Move up' : what === 'down' ? 'Move down' : 'Take out'; return (
                    what === 'remove' ? <Sure key={`${what}-${blocks.length}`} action={changeBlockOrder} fields={{ id: page.id, index: String(i), what, type: b.type }} ask="This part and its words leave the page." yes="Take it out" label={`${word}: ${BLOCKS[b.type].label}`} className={small}><Icon className="h-3.5 w-3.5" aria-hidden /></Sure>
                      : <Tap key={what} action={changeBlockOrder} fields={{ id: page.id, index: String(i), what, type: b.type }} disabled={off} label={`${word}: ${BLOCKS[b.type].label}`} className={cx(small, off && 'opacity-30')}><Icon className="h-3.5 w-3.5" aria-hidden /></Tap>); })}</span> : null}
              </li>))}</ol>}
            {can ? <form action={`/marketing/pages/${page.id}/block/new`} className="flex items-end gap-2 border-t border-line p-3"><label className="min-w-0 flex-1"><span className="mb-1 block text-xs font-medium text-slate-600">Add a part</span>
              <select name="type" defaultValue="text" className={field}>{BLOCK_TYPES.filter((t) => !(t === 'form' && hasForm)).map((t) => <option key={t} value={t}>{BLOCKS[t].label}: {BLOCKS[t].about}</option>)}</select></label><button type="submit" className={cx(btn('plain', 'md'), 'max-lg:h-11 lg:h-9')}><Plus className="h-4 w-4" aria-hidden /><span>Add</span></button></form> : null}
          </Panel>
          {can ? <Panel className="overflow-hidden"><PanelHead title="Title and language" /><PageDetailsForm id={page.id} title={page.title} language={page.language} languages={Object.entries(LANGUAGES).map(([value, label]) => ({ value, label }))} /></Panel> : null}
          {page.programme_id ? null : <p className="text-xs text-slate-600">{page.campaign?.centre_id ? 'Enquiries go to the hospital of the campaign.' : 'This page is for all hospitals: the form asks the patient which one is nearest, and the enquiry goes there.'}{live ? ' When you take the page down, whoever opens its old address still finds the form.' : ''}</p>}
        </div>
        <section aria-label="How a phone shows it" className="lg:sticky lg:top-[72px]"><p className="mb-1.5 text-xs font-medium text-slate-600">How a phone shows it</p>
          <div className="max-h-[46rem] overflow-y-auto rounded-[1.75rem] border-[6px] border-slate-800 bg-canvas" data-keep-words tabIndex={0} role="group" aria-label="Preview">
            <div className="brand-bar h-1" aria-hidden />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className="flex h-12 items-center border-b border-line bg-white px-4"><img src="/health1-logo.webp" alt="" className="h-8 w-auto" /></div>
            <PageBlocks phone blocks={blocks} lang={page.language} form={<p className="rounded-lg border border-dashed border-slate-400 p-4 text-center text-base text-slate-600" data-words>{page.programme_id ? 'Here people register' : 'Here patients leave their name and number'}</p>} />
          </div></section>
      </div>
    </div>
  );
}
