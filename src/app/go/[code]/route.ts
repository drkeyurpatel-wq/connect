import { NextResponse, type NextRequest } from 'next/server';
import { createAnonClient } from '@/lib/supabase/anon';

/** The short link behind every QR code: counts the click, then sends the person to the campaign's landing page, its outside page or the Health1 enquiry form. */
export async function GET(request: NextRequest, { params }: { params: { code: string } }) {
  const code = params.code.toLowerCase();
  const fallback = new URL(`/enquire/${encodeURIComponent(code)}`, request.url);
  if (!/^[a-z0-9]{4,12}$/.test(code)) return NextResponse.redirect(fallback);
  const device = /mobile|android|iphone/i.test(request.headers.get('user-agent') ?? '') ? 'mobile' : 'desktop';
  const { data } = await createAnonClient().schema('crm').rpc('api_campaign_click', { p_code: code, p_device: device });
  const row = data as { campaign_code: string; target_url: string | null; page_slug?: string | null } | null;
  if (row?.page_slug) return NextResponse.redirect(new URL(`/p/${row.page_slug}`, request.url));
  if (!row?.target_url) return NextResponse.redirect(fallback);
  const target = new URL(row.target_url);
  target.searchParams.set('utm_source', 'qr');
  target.searchParams.set('utm_campaign', row.campaign_code);
  return NextResponse.redirect(target);
}
