// Rask røyktest: last appen, ta skjermbilder, samle konsollfeil.
import { req } from './deps.mjs';
import { serve } from './server.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
const { chromium } = req('playwright-core');
const OUT = process.env.SHOTS || './skjermbilder';
mkdirSync(OUT, { recursive: true });
const server = await serve(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await ctx.addInitScript({ content: readFileSync(new URL('./ble-mock.js', import.meta.url), 'utf8') });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));
for (const [name, hash] of [['hjem', '#/hjem'], ['okter', '#/okter'], ['plan', '#/plan'], ['assistent', '#/plan/assistent'], ['historikk', '#/historikk'], ['innstillinger', '#/innstillinger']]) {
  await page.goto(base + hash);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  console.log(name, await page.evaluate(() => ({ w: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth, title: document.title })));
}
console.log('FEIL:', errors.length ? errors.join('\n') : 'ingen');
await browser.close(); server.close();
