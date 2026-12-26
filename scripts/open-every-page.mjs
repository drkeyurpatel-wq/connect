/**
 * Opens every page of the menu in a real browser, on the deployed app or on a copy, signed in as one person. Reads only.
 * It says how long each page takes, which one fails, and whether a tap in the menu brings the page.
 *
 *   BASE=https://… MOBILE=… PIN=… [SHARE=<link from Vercel for a protected preview>] [W=360 H=740] [OUT=<folder for pictures>] [HOURS=64] node scripts/open-every-page.mjs
 *
 * HOURS: how far the clock of a test copy runs ahead; without it the browser and the server show different times, and React complains.
 * Give MOBILE and PIN on the command line only; never write them into a file of the project.
 */
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const { BASE = '', SHARE, MOBILE = '', PIN = '', OUT, HTTPS_PROXY } = process.env, W = Number(process.env.W ?? 1440), H = Number(process.env.H ?? 900);
const local = /localhost|127\.0\.0\.1/.test(BASE); const browser = await chromium.launch(HTTPS_PROXY && !local ? { proxy: { server: HTTPS_PROXY } } : {});
const context = await browser.newContext({ viewport: { width: W, height: H }, isMobile: W < 600, hasTouch: W < 600 });
if (process.env.HOURS) { await context.clock.install({ time: Date.now() + Number(process.env.HOURS) * 3_600_000 }); await context.clock.resume(); }
const page = await context.newPage(); page.setDefaultTimeout(30_000);
let faults = 0; const fault = (m) => { faults += 1; console.log(`  ! ${m}`); };
// Vercel's own toolbar on previews is not part of the app.
page.on('requestfailed', (r) => { if (!/vercel\.live/.test(r.url()) && !/ERR_ABORTED/.test(r.failure()?.errorText ?? '')) fault(`not loaded: ${r.url().replace(BASE, '')}`); });
page.on('pageerror', (e) => fault(`error on the page: ${String(e).slice(0, 300)}`));
page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(BASE)) fault(`${r.status()} ${r.url().replace(BASE, '')}`); });

const open = async (path) => { const t = Date.now(); const r = await page.goto(BASE + path, { waitUntil: 'domcontentloaded' }); return [r?.status(), Date.now() - t]; };
const picture = async (name) => { if (OUT) await page.screenshot({ path: `${OUT}/${name}.png` }); };
if (SHARE) await page.goto(SHARE);
await open('/login'); await page.fill('input[name=mobile]', MOBILE); await page.fill('input[name=pin]', PIN); let t = Date.now(); await page.locator('form button').first().click();
await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 }); console.log(`signed in after ${Date.now() - t} ms`); await page.waitForTimeout(1_200); await picture('home');

const links = [...new Set(await page.locator('aside a[href^="/"], nav a[href^="/"]').evaluateAll((a) => a.map((x) => x.getAttribute('href'))))]; const times = [];
for (const path of links) {
  const [status, ms] = await open(path); await page.waitForTimeout(300); times.push(ms); const text = await page.locator('main').innerText().catch(() => ''); const failed = /could not be loaded|did not load|is not here|went wrong/i.exec(text);
  console.log(`${status} ${String(ms).padStart(5)} ms  ${path}${failed ? `   <- "${text.slice(Math.max(0, failed.index - 40), failed.index + 40).replace(/\s+/g, ' ')}"` : ''}`); if (failed) faults += 1;
}
await open('/'); await page.waitForTimeout(600);
for (const path of links.filter((x) => x !== '/').slice(0, 4)) { const a = page.locator(`aside a[href="${path}"]:visible, nav a[href="${path}"]:visible`).first(); if (!(await a.count())) continue; t = Date.now(); await a.click(); await page.waitForURL((u) => u.pathname === path.split('?')[0]).catch(() => fault(`a tap on ${path} did nothing`)); await page.waitForLoadState('networkidle').catch(() => {}); console.log(`tap on ${path}: ${Date.now() - t} ms`); }
times.sort((a, b) => a - b); console.log(`${times.length} pages, half within ${times[Math.floor(times.length / 2)]} ms, slowest ${times.at(-1)} ms, faults: ${faults}`); await browser.close(); process.exit(faults ? 1 : 0);
