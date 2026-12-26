import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { BUILD } from '@/lib/build';
import { createAnonClient } from '@/lib/supabase/anon';

export const dynamic = 'force-dynamic';
const Body = z.object({ token: z.string().regex(/^[0-9a-f]{36}$/).optional(), have: z.string().regex(/^[0-9a-f]{32}$/).optional() });
const say = (body: Record<string, unknown>, status = 200) => NextResponse.json({ ...body, build: BUILD }, { status, headers: { 'cache-control': 'no-store' } });

/** What a TV shows, asked for with the key it was given when it was connected. Without a key: a number for a new screen. */
export async function POST(request: NextRequest) {
  const b = Body.safeParse(await request.json().catch(() => ({}))); if (!b.success) return say({ gone: true });
  const { data, error } = await createAnonClient().schema('crm').rpc('api_wall', { p: { ...b.data, from: (request.headers.get('user-agent') ?? '').slice(0, 300), ip: (request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? '').trim() } });
  if (error) return say({ error: 'The screen could not be loaded.' }, 503);
  return say((data as Record<string, unknown> | null) ?? { gone: true });
}
