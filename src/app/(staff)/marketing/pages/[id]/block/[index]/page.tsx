import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { BLOCKS, readBlocks, type BlockType } from '@/lib/pages';
import { StaffShell } from '@/components/staff/StaffShell';
import { BlockForm } from '../../../PageForms';

/** Add a block to a page, or change one. */
export default async function BlockEdit({ params, searchParams }: { params: { id: string; index: string }; searchParams: { type?: string } }) {
  const { profile, role, permissions } = await requireStaff();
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
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/marketing/pages/${page.id}`} className="text-sm font-medium text-brand">‹ {page.title}</Link>
      <h1 className="mt-2 page-title">{isNew ? 'Add' : 'Change'}: {BLOCKS[type].label}</h1>
      <p className="mt-1 text-sm text-slate-700">{BLOCKS[type].about}</p>
      {!permissions.has('marketing.manage') ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot change pages. Ask the marketing head.</p>
      ) : (
        <BlockForm id={page.id} index={params.index} type={type} fields={BLOCKS[type].fields} values={values} isNew={isNew} />
      )}
    </StaffShell>
  );
}
