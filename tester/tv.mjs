// Skjermbilder av økt-skjermen i flere oppløsninger (TV 1080p/720p, MacBook 16:10).
import { req } from './deps.mjs';
import { serve } from './server.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
const { chromium } = req('playwright-core');
const OUT = process.env.SHOTS || './skjermbilder';
mkdirSync(OUT, { recursive: true });
const server = await serve(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const zwo = `<workout_file><name>Terskel 3 × 12 min</name><sportType>bike</sportType><workout><Warmup Duration="30" PowerLow="0.5" PowerHigh="0.7"/><IntervalsT Repeat="3" OnDuration="720" OffDuration="240" OnPower="0.98" OffPower="0.55"/><Cooldown Duration="300" PowerLow="0.6" PowerHigh="0.4"/></workout></workout_file>`;
for (const [w, h, mode] of [[1920, 1080, 'tall'], [1920, 1080, 'landskap'], [1280, 720, 'tall'], [1440, 900, 'tall']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript({ content: readFileSync(new URL('./ble-mock.js', import.meta.url), 'utf8') });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(base + '?hastighet=4#/okter');
  await page.click('[data-chip="trainer"]');
  await page.waitForSelector('[data-chip="trainer"][data-state="tilkoblet"]');
  await page.setInputFiles('#zwo-input', { name: 't.zwo', mimeType: 'application/xml', buffer: Buffer.from(zwo) });
  await page.waitForSelector('.lib-detail [data-start]');
  await page.click('.lib-detail [data-start]');
  await page.click('#dlg button[value="start"]');
  await page.waitForSelector('#ride-root');
  if (mode === 'landskap') await page.keyboard.press('l');
  await page.waitForFunction(() => /Drag 1 av 3/.test(document.querySelector('#r-step-nm')?.textContent || ''), null, { timeout: 30000 });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${OUT}/tv-${w}x${h}-${mode}.png` });
  const over = await page.evaluate(() => [...document.querySelectorAll('.r-val, .r-foot, .r-step .nm, .r-btn')].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2).map((e) => (e.id || e.className) + ' ' + e.scrollWidth + '/' + e.clientWidth + ' ' + e.scrollHeight + '/' + e.clientHeight));
  const knapp = await page.locator('#r-view span').textContent();
  if (knapp !== (mode === 'landskap' ? 'Tall' : 'Landskap')) errs.push('visningsknappen sier «' + knapp + '»');
  console.log(`${w}x${h} ${mode}: knapp=${knapp} overflow=${JSON.stringify(over)} feil=${errs.length}`, errs.slice(0, 3));
  await ctx.close();
}
await browser.close(); server.close();
