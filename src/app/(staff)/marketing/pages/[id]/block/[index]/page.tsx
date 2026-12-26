import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { BLOCKS, readBlocks, type BlockType } from '@/lib/pages';
import { SubHead } from '@/components/hq/Table';
import { Panel } from '@/components/hq/ui';
import { BlockForm } from '../../../PageForms';

const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
/** Add a block to a page, or change one. */
export default async function BlockEdit({ params, searchParams }: { params: { id: string; index: string }; searchParams: { type?: string } }) {
  const { permissions } = await requireStaff(); if (!permissions.has('marketing.manage') || !ID.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').from('landing_page').select('id, title, blocks').eq('id', params.id).is('deleted_at', null).maybeSingle();
  const page = data as { id: string; title: string; blocks: unknown } | null;
  if (!page) notFound();
  const blocks = readBlocks(page.blocks);
  const isNew = params.index === 'new';
  const current = isNew ? null : blocks[Number(params.index)];
  const type = (isNew ? searchParams.type : current?.type) as BlockType | undefined;
  if (!type || !(type in BLOCKS) || (!isNew && !current)) notFound();
  const values: Record<string, string> = {};
  if (current) {
    for (const f of BLOCKS[type].fields) {
      const v = current[f.key];
      values[f.key] = Array.isArray(v) ? v.join('\n') : f.kind === 'rupees' && typeof v === 'number' ? String(v / 100) : v === undefined ? '' : String(v);
    }
  }
  return (
    <div>
      <SubHead back={page.title} backTo={`/marketing/pages/${page.id}`} title={BLOCKS[type].label} note={BLOCKS[type].about} />
      <Panel className="mt-3 max-w-2xl"><BlockForm id={page.id} index={params.index} type={type} fields={BLOCKS[type].fields} values={values} isNew={isNew} /></Panel>
    </div>
  );
}
