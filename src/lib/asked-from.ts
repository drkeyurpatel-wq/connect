import { randomUUID } from 'node:crypto';
import { cookies, headers } from 'next/headers';

/** A number that marks this computer or phone. It means nothing elsewhere; the log uses it to say "first time on this device". */
const DEVICE_COOKIE = 'h1_device';
const known = (v: string | undefined): v is string => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v ?? '');

/** From where somebody signs in or sets a PIN: the address that the hosting puts on the request, the browser, and the mark of the device. */
export function askedFrom(): { ip: string; agent: string; device: string } {
  const h = headers(); const had = cookies().get(DEVICE_COOKIE)?.value;
  return { ip: (h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0] ?? '').trim(), agent: (h.get('user-agent') ?? '').slice(0, 300), device: known(had) ? had : randomUUID() };
}
/** Keeps the mark after a sign-in that worked, for as long as browsers allow. */
export function keepDevice(device: string) {
  cookies().set(DEVICE_COOKIE, device, { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 400 * 24 * 3600 });
}
