import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** Opens the patient's stay for a "give your opinion" task, at the opinions section. */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const ok = /^[0-9a-f-]{36}$/i.test(params.id);
  const { data } = ok ? await createClient().schema('crm').from('cross_consult').select('admission_id').eq('id', params.id).maybeSingle() : { data: null };
  const admission = (data as { admission_id: string } | null)?.admission_id;
  return NextResponse.redirect(new URL(admission ? `/inpatients/${admission}?tab=tests#opinions` : '/inpatients', request.url));
}
