import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Plays a recording: checks access, writes who played it, then sends the browser to a link that works for two minutes. */
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return new NextResponse('Not found', { status: 404 });
  const supabase = createClient();
  const { data: path, error } = await supabase.schema('crm').rpc('call_recording_play', { p_call: params.id });
  if (error || !path) return new NextResponse('Not found', { status: 404 });
  const { data: signed } = await supabase.storage.from('call-recordings').createSignedUrl(path as string, 120);
  if (!signed?.signedUrl) return new NextResponse('The recording could not be opened', { status: 404 });
  return NextResponse.redirect(signed.signedUrl, { status: 302, headers: { 'Cache-Control': 'no-store' } });
}
