import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { pageWords, type AdWord } from '@/lib/ad-words';
import { modelOn, askModel } from '@/lib/ai-model';
import { AD_SCHEMA, adAsk, adHow, adTexts, ADVERT } from '@/lib/ask-ai';
import { place } from '@/lib/line';
import { getActiveRole, getPermissions, getStaffProfile } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 40;
const Body = z.object({ campaign: z.string().uuid(), place: z.enum(['whatsapp', 'meta_title', 'meta_text', 'google_title', 'google_text']), language: z.enum(['en', 'gu', 'hi']), say: z.string().trim().max(600) });
type Row = { centre_id: string | null; speciality: { name: string } | null; centre: { name: string } | null };

/** Up to three texts for an advertisement, from what the campaign and its landing page say. Texts with a word that may not be used are never shown. */
export async function POST(request: NextRequest) {
  const profile = await getStaffProfile(); if (!profile) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const role = getActiveRole(profile); if (!(await getPermissions()).has('marketing.manage')) return NextResponse.json({ error: 'You are not allowed to write for this campaign.' }, { status: 403 });
  if (!modelOn()) return NextResponse.json({ error: 'The language model is not connected.' }, { status: 404 });
  const b = Body.safeParse(await request.json().catch(() => null)); if (!b.success) return NextResponse.json({ error: 'Pick where the text is shown, and the language.' }, { status: 400 });
  const crm = createClient().schema('crm');
  const [c, page, words] = await Promise.all([
    crm.from('campaign').select('centre_id, speciality:speciality_id(name), centre:centre_id(name)').eq('id', b.data.campaign).is('deleted_at', null).maybeSingle(),
    crm.from('landing_page').select('title, blocks').eq('campaign_id', b.data.campaign).is('deleted_at', null).order('status', { ascending: false }).limit(1).maybeSingle(),
    crm.from('ad_word').select('word, why, stop').eq('active', true).limit(1000)]);
  const k = c.data as unknown as Row | null; if (!k || words.error) return NextResponse.json({ error: 'This campaign was not found.' }, { status: 404 });
  const lp = page.data as { title: string; blocks: unknown } | null; const list = (words.data ?? []) as AdWord[];
  const f = { place: b.data.place, language: b.data.language, speciality: k.speciality?.name ?? null, hospital: k.centre ? place(k.centre.name) : null, say: b.data.say, page: lp ? pageWords(lp.title, lp.blocks).replace(/ # /g, '\n') : '' };
  const r = await askModel('draft', adHow(f), role?.centre_id ?? null, { system: ADVERT, text: adAsk(f), schema: AD_SCHEMA, room: 8000 }, (text) => { const t = adTexts(text, f, list); return t.length ? { value: t, clear: true } : null; });
  return 'value' in r ? NextResponse.json({ texts: r.value }, { headers: { 'cache-control': 'no-store' } }) : NextResponse.json({ error: r.why || 'No text kept to the rules for advertisements. Say a little more about what it should say, and try again.' }, { status: 502 });
}
