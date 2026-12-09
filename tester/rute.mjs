// Ruter i SIM-modus ende til ende: velg rute, stigningen sendes til treneren, fart fra fysikk,
// stigningstider, rekord, .fit med høyde, og spøkelset på andre tur.
// Kjør: TRAKK_DEPS=<node_modules med playwright-core og @garmin/fitsdk> node tester/rute.mjs
import { req } from './deps.mjs';
import { serve } from './server.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = req('playwright-core');
const { Decoder, Stream } = req('@garmin/fitsdk');
const OUT = process.env.SHOTS || './skjermbilder';
mkdirSync(OUT, { recursive: true });

const server = await serve(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.addInitScript({ content: readFileSync(new URL('./ble-mock.js', import.meta.url), 'utf8') });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => { errors.push('pageerror: ' + e.message); console.log('PAGEERROR', e.stack); });
const step = (s) => console.log('·', s);
const shot = (name, opts = {}) => page.screenshot({ path: `${OUT}/${name}.png`, ...opts });

await page.goto(base + '?hastighet=60#/hjem');
await page.click('[data-chip="trainer"]');
await page.waitForSelector('[data-chip="trainer"][data-state="tilkoblet"]');
await page.evaluate(async () => { const { app } = await import('./js/app.js'); app.profile.vekt = 75; await app.saveProfile(); });

// 1. Biblioteket: ruter
await page.goto(base + '?hastighet=60#/okter');
await page.click('[data-cat="ruter"]');
await page.click('[data-key="rute:stolsvegen"]');
await page.waitForSelector('.lib-detail h2:has-text("Stølsvegen")');
await shot('rute-bibliotek');
step('ruter i biblioteket');

// 2. Start med 100 % stigning på treneren
await page.click('.lib-detail [data-start]');
await page.waitForSelector('#dlg[open] .prep-h');
await page.click('#dlg label.choice:has-text("100 %")');
await shot('rute-dialog');
await page.click('#dlg button[value="start"]');
await page.waitForSelector('.rute-ride');

// 3. Inn i Stølsbakken: treneren får stigningen, farten faller
await page.waitForFunction(() => window.__trainer.grade >= 4, null, { timeout: 60000 });
await page.waitForTimeout(400);
const iBakken = await page.evaluate(() => ({ grade: window.__trainer.grade, seg: document.querySelector('#r-seg').textContent, fart: document.querySelector('#r-speed').textContent }));
assert.match(iBakken.seg, /^Stølsbakken · .* km igjen/);
assert.ok(parseFloat(iBakken.fart.replace(',', '.')) < 25, 'farten faller i bakken: ' + iBakken.fart);
await shot('rute-tv-bakke');
step(`i bakken: treneren ${iBakken.grade} %, ${iBakken.fart}, «${iBakken.seg}»`);
await page.keyboard.press('ArrowDown');
await page.waitForFunction(() => document.querySelector('#r-diff').textContent.trim() === '75 %');
step('stigningsfølelse ned til 75 %');

// 4. I mål: oppsummering med rute og første-gang-tekst
await page.waitForSelector('.rute-sum', { timeout: 120000 });
const sum = (await page.textContent('.rute-sum')).replace(/\s+/g, ' ');
assert.match(sum, /Første tur på ruta/);
assert.match(sum, /Stølsbakken/);
await shot('rute-oppsummering', { fullPage: true });
step('i mål: ' + sum.slice(0, 110));

// 5. .fit: virtuell sykling, høyde og stigning i målepunktene, total stigning
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#dl-fit')]);
const fitPath = `${OUT}/rute.fit`;
await dl.saveAs(fitPath);
const dec = new Decoder(Stream.fromByteArray(new Uint8Array(readFileSync(fitPath))));
assert.ok(dec.isFIT() && dec.checkIntegrity());
const { messages, errors: fitErr } = dec.read();
assert.equal(fitErr.length, 0);
const sess = messages.sessionMesgs[0];
assert.equal(sess.subSport, 'virtualActivity');
assert.ok(sess.totalAscent > 350, 'stigning ' + sess.totalAscent);
const rec = messages.recordMesgs;
const alt = rec.map((r) => r.altitude ?? r.enhancedAltitude).filter((x) => x != null);
assert.ok(alt.length > rec.length * 0.9 && Math.max(...alt) > 400, 'høyde i målepunktene');
assert.ok(Math.abs(rec[rec.length - 1].distance - 12500) < 30, 'distanse ' + rec[rec.length - 1].distance);
step(`.fit: ${rec.length} punkter, ${sess.totalAscent} hm, ${Math.round(rec[rec.length - 1].distance)} m, maks ${Math.round(Math.max(...alt))} moh`);

// 6. Andre tur: spøkelset fra rekorden
await page.goto(base + '?hastighet=60#/okter');
await page.click('[data-cat="ruter"]');
await page.waitForSelector('[data-key="rute:stolsvegen"] .sub:has-text("rekord")');
await page.click('[data-key="rute:stolsvegen"]');
await page.click('.lib-detail [data-start]');
await page.waitForSelector('#dlg[open] .prep-h');
assert.match(await page.textContent('#dlg .prep'), /Rekorden din er/);
await page.click('#dlg button[value="start"]');
await page.waitForSelector('#r-gm');
await page.waitForFunction(() => /rekorden/.test(document.querySelector('#r-ghost').textContent), null, { timeout: 30000 });
await page.waitForTimeout(1500);
const ghost = await page.textContent('#r-ghost');
await shot('rute-tv-spokelse');
step('spøkelse: ' + ghost);
await page.click('[data-act="end"]');
await page.click('#dlg button[value="ok"], #dlg .btn.primary');
await page.waitForSelector('.rute-sum', { timeout: 30000 });
assert.match(await page.textContent('.rute-sum'), /Avsluttet etter/);
step('avsluttet tidlig: rekorden står');

// 7. Smal skjerm: oppsummeringen uten sidelengs rulling
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
const sw = await page.evaluate(() => document.documentElement.scrollWidth);
if (sw > 390) {
  const brede = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > 392).slice(0, 8).map((e) => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().right)}`));
  console.log(brede.join('\n'));
}
await shot('rute-oppsummering-390', { fullPage: true });
assert.ok(sw <= 390, 'sidelengs rulling ' + sw);

assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), []);
console.log('Ingen konsollfeil.\nALLE STEG OK');
await browser.close();
server.close();
