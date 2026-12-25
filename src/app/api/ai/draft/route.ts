import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { mask, unmask } from '@/lib/ai-mask';
import { modelOn, askModel } from '@/lib/ai-model';
import { messageFor, WRITING } from '@/lib/ask-ai';
import { getActiveRole, getStaffProfile } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 40;
const Body = z.object({ person: z.string().uuid(), text: z.string().trim().min(5).max(1000), how: z.enum(['simpler', 'shorter', 'warmer', 'gu', 'hi', 'en']) });

/** Another wording for a message a person is writing. Names, numbers and dates stay on our server; the answer only fills the text box. */
export async function POST(request: NextRequest) {
  const profile = await getStaffProfile(); if (!profile) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  if (!modelOn()) return NextResponse.json({ error: 'The language model is not connected.' }, { status: 404 });
  const b = Body.safeParse(await request.json().catch(() => null)); if (!b.success) return NextResponse.json({ error: 'Write the message first.' }, { status: 400 });
  const { data: names, error } = await createClient().schema('crm').rpc('ai_names', { p_person: b.data.person }); if (error) return NextResponse.json({ error: 'This patient is not in your list.' }, { status: 403 });
  const m = mask(b.data.text, (names ?? []) as string[]);
  const r = await askModel('draft', b.data.how, getActiveRole(profile)?.centre_id ?? null, { system: WRITING, text: messageFor(b.data.how, m), room: 8000 }, (text) => { const out = unmask(text, m); return out && out.length <= 1000 ? { value: out, clear: true } : null; });
  return 'value' in r ? NextResponse.json({ text: r.value }, { headers: { 'cache-control': 'no-store' } }) : NextResponse.json({ error: r.why || 'The answer changed a name, a date or a number, so it was thrown away. Your text is as it was.' }, { status: 502 });
}
