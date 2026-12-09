// Smal skjerm (390 px) via en iframe-sele på samme opprinnelse (headless Chrome på Windows klemmer vinduer til ~500 px).
import { req } from './deps.mjs';
import { serve } from './server.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
const { chromium } = req('playwright-core');
const OUT = process.env.SHOTS || './skjermbilder';
mkdirSync(OUT, { recursive: true });
const server = await serve(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 900, height: 1000 } });
await ctx.addInitScript({ content: readFileSync(new URL('./ble-mock.js', import.meta.url), 'utf8') });
const page = await ctx.newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text() + (m.location()?.url ? ' ' + m.location().url : '')); });
page.on('pageerror', (e) => errs.push(e.message));
await page.goto(base + 'manifest.webmanifest');
const results = [];
for (const hash of (process.argv[2] || '#/hjem,#/okter,#/plan,#/historikk,#/innstillinger,#/plan/assistent').split(',')) {
  await page.setContent(`<html><body style="margin:0;background:#333"><iframe id="f" src="${base}${hash}" style="width:390px;height:2400px;border:0;display:block"></iframe></body></html>`);
  await page.waitForTimeout(1800);
  const fr = page.frames().find((f) => f.url().startsWith(base) && f !== page.mainFrame());
  const m = await fr.evaluate(() => ({ w: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, text: document.querySelector('main')?.innerText.slice(0, 60) }));
  results.push([hash, m]);
  await page.screenshot({ path: `${OUT}/smal-${hash.replace(/[#/]+/g, '-').replace(/^-|-$/g, '')}.png`, clip: { x: 0, y: 0, width: 390, height: Math.min(2400, m.h) } });
}
for (const r of results) console.log(r[0], JSON.stringify(r[1]));
// Selen-siden (setContent) ber om /favicon.ico; det er ikke appen.
console.log('feil:', errs.filter((e) => !e.includes('/favicon.ico')));
await browser.close(); server.close();
