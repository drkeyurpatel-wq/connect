'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { BLOCKS, blockFromForm, hasSample, readBlocks, slugFrom, templateBlocks, TEMPLATES, type Block, type BlockType } from '@/lib/pages';
import { clean } from '@/lib/plain-error';

export type PageState = { error?: string; saved?: boolean; values?: Record<string, string> };

const uuid = z.string().uuid();
const LANGS = ['en', 'gu', 'hi'] as const;

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'Your role cannot change pages. Ask the marketing head.';
  return clean(code, message);
}

/** Makes a new page from a template. The page starts as a draft. */
export async function createPage(_prev: PageState, formData: FormData): Promise<PageState> {
  const keys = ['title', 'slug', 'centre_id', 'template', 'language', 'programme_id', 'campaign_id'];
  const values = Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')]));
  const parsed = z.object({
    title: z.string().trim().min(3).max(120), slug: z.string().trim().max(60), centre_id: uuid.or(z.literal('')), programme_id: uuid.or(z.literal('')), campaign_id: uuid.or(z.literal('')),
    template: z.string().refine((t) => t in TEMPLATES), language: z.enum(LANGS),
  }).safeParse(values);
  if (!parsed.success) return { error: 'Enter a title and pick the kind of page.', values };
  const d = parsed.data;
  if (d.template === 'event' && !d.programme_id) return { error: 'Pick the event this page is for.', values };
  const slug = slugFrom(d.slug || d.title);
  if (slug.length < 3) return { error: 'Type a page address using English letters or numbers, for example knee-care.', values };
  const template = d.programme_id ? 'event' : d.template;
  const { data, error } = await createClient().schema('crm').rpc('landing_page_create', { p: {
    title: d.title, slug, centre_id: d.centre_id, programme_id: d.programme_id, campaign_id: d.campaign_id, template, language: d.language, blocks: templateBlocks(template, d.title),
  } });
  if (error) return { error: plain(error.code, error.message), values };
  revalidatePath('/marketing/pages');
  redirect(`/marketing/pages/${data as string}`);
}

async function loadBlocks(id: string): Promise<{ blocks: Block[]; status: string } | null> {
  const { data } = await createClient().schema('crm').from('landing_page').select('blocks, status').eq('id', id).is('deleted_at', null).maybeSingle();
  const row = data as { blocks: unknown; status: string } | null;
  return row ? { blocks: readBlocks(row.blocks), status: row.status } : null;
}
async function storeBlocks(id: string, blocks: Block[]): Promise<string | null> {
  const { error } = await createClient().schema('crm').from('landing_page').update({ blocks }).eq('id', id);
  revalidatePath(`/marketing/pages/${id}`);
  return error ? plain(error.code, error.message) : null;
}

/** Saves the page's title and language. */
export async function savePageDetails(_prev: PageState, formData: FormData): Promise<PageState> {
  const parsed = z.object({ id: uuid, title: z.string().trim().min(3).max(120), language: z.enum(LANGS) })
    .safeParse({ id: formData.get('id'), title: formData.get('title'), language: formData.get('language') });
  if (!parsed.success) return { error: 'Enter a title of at least 3 letters.' };
  const { error } = await createClient().schema('crm').from('landing_page').update({ title: parsed.data.title, language: parsed.data.language }).eq('id', parsed.data.id);
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/marketing/pages/${parsed.data.id}`); revalidatePath('/marketing/pages');
  return { saved: true };
}

/** Adds a block, or saves changes to one. */
export async function saveBlock(_prev: PageState, formData: FormData): Promise<PageState> {
  const id = uuid.safeParse(formData.get('id'));
  const type = String(formData.get('type') ?? '') as BlockType;
  const index = String(formData.get('index') ?? '');
  if (!id.success || !(type in BLOCKS)) return { error: 'Open the page again and retry.' };
  const values = Object.fromEntries(BLOCKS[type].fields.map((f) => [f.key, String(formData.get(f.key) ?? '')]));
  const made = blockFromForm(type, (k) => values[k] ?? '');
  if (!made.block) return { error: made.error, values };
  const page = await loadBlocks(id.data);
  if (!page) return { error: 'Page not found.', values };
  const blocks = [...page.blocks];
  if (index === 'new') {
    if (blocks.length >= 20) return { error: 'A page can have up to 20 blocks.', values };
    if (type === 'form' && blocks.some((b) => b.type === 'form')) return { error: 'This page already has a form.', values };
    blocks.push(made.block);
  } else {
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= blocks.length || blocks[i].type !== type) return { error: 'This block has changed. Open the page again.', values };
    blocks[i] = made.block;
  }
  const failed = await storeBlocks(id.data, blocks);
  if (failed) return { error: failed, values };
  redirect(`/marketing/pages/${id.data}`);
}

/** Moves a block up or down, or takes it off the page. */
export async function changeBlockOrder(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const id = uuid.safeParse(formData.get('id'));
  const i = Number(formData.get('index'));
  const what = String(formData.get('what') ?? '');
  const again = { error: 'This page was changed meanwhile. Open it again and try once more.' };
  if (!id.success || !Number.isInteger(i)) return again;
  const page = await loadBlocks(id.data);
  // The part has to be the one that was shown: somebody else may have moved the parts.
  if (!page || i < 0 || i >= page.blocks.length || page.blocks[i].type !== String(formData.get('type') ?? page.blocks[i].type)) return again;
  const blocks = [...page.blocks];
  if (what === 'remove') blocks.splice(i, 1);
  else {
    const j = what === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= blocks.length) return again;
    [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
  }
  const failed = await storeBlocks(id.data, blocks);
  return failed ? { error: failed } : {};
}

/** Puts the page live, or takes it down. A page with sample text left in it cannot go live. */
export async function setPageStatus(_prev: PageState, formData: FormData): Promise<PageState> {
  const parsed = z.object({ id: uuid, status: z.enum(['draft', 'published']) }).safeParse({ id: formData.get('id'), status: formData.get('status') });
  if (!parsed.success) return { error: 'Open the page again and retry.' };
  if (parsed.data.status === 'published') {
    const page = await loadBlocks(parsed.data.id);
    if (!page) return { error: 'Page not found.' };
    if (hasSample(page.blocks)) return { error: 'Some sample lines (marked ✎) are still on the page. Change or remove them first.' };
    if (!page.blocks.some((b) => b.type === 'form' || b.type === 'call' || b.type === 'whatsapp')) return { error: 'Add a form, a call button or a WhatsApp button, so people can reach Health1.' };
  }
  const { error } = await createClient().schema('crm').rpc('landing_page_set_status', { p_page: parsed.data.id, p_status: parsed.data.status });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/marketing/pages/${parsed.data.id}`); revalidatePath('/marketing/pages');
  return { saved: true };
}
