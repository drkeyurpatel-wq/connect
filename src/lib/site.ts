import { headers } from 'next/headers';

/**
 * The address that links and QR codes for patients and staff start with. A preview of the app asks everybody for a Vercel login, so what is made
 * there leads to the live site (both work on the same data). Everywhere else it is the address the page was opened with.
 */
export function siteOrigin(): string {
  const live = process.env.VERCEL_ENV === 'preview' ? process.env.VERCEL_PROJECT_PRODUCTION_URL : undefined;
  if (live) return `https://${live}`;
  const h = headers();
  return `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? ''}`;
}
