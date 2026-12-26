import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Opens a patient document for staff: checks access, writes who opened it, then sends the browser to a link that works for two minutes. */
export async function GET(_request: Request, { params }: { params: { id: string; doc: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.doc)) return new NextResponse('Not found', { status: 404 });
  const supabase = createClient();
  const { data: path, error } = await supabase.schema('crm').rpc('document_open', { p_id: params.doc });
  if (error || !path) return new NextResponse('Not found', { status: 404 });
  const { data: signed } = await supabase.storage.from('patient-documents').createSignedUrl(path as string, 120);
  if (!signed?.signedUrl) return new NextResponse('The document could not be opened', { status: 404 });
  return NextResponse.redirect(signed.signedUrl, { status: 302, headers: { 'Cache-Control': 'no-store' } });
}
