// Ende-til-ende-test i Chrome med en etterlignet JetBlack-trener (Web Bluetooth-mock).
// Kjør: TRAKK_DEPS=<node_modules med playwright-core og @garmin/fitsdk> node tester/e2e.mjs
import { req } from './deps.mjs';
import { serve } from './server.mjs';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = req('playwright-core');
const { Decoder, Stream } = req('@garmin/fitsdk');
const OUT = process.env.SHOTS || new URL('./skjermbilder/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
mkdirSync(OUT, { recursive: true });

const server = await serve(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
await ctx.addInitScript({ content: readFileSync(new URL('./ble-mock.js', import.meta.url), 'utf8') });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const shot = (name, opts = {}) => page.screenshot({ path: `${OUT}/${name}.png`, ...opts });
const step = (s) => console.log('·', s);
const bleWrites = () => page.evaluate(() => window.__bleLog.filter((x) => x.bytes).map((x) => x.bytes));

// ---------- 1. Koble til trener (pulsen kommer via broen) ----------
await page.goto(base + '?hastighet=10#/hjem');
await page.click('[data-chip="trainer"]');
await page.waitForSelector('[data-chip="trainer"][data-state="tilkoblet"]');
await page.waitForFunction(() => document.querySelector('[data-chip="hr"] .val')?.textContent.trim() !== '–', null, { timeout: 8000 });
const w0 = await bleWrites();
assert.deepEqual(w0[0], [0x00], 'første skriv er Request Control');
assert.ok(w0.some((b) => b[0] === 0x07), 'Start/Resume sendt');
step('trener og puls via trenerens pulsbro OK');

// ---------- 2. Importer .zwo ----------
const zwo = `<?xml version="1.0"?><workout_file><author>Test</author><name>Testøkt med drag</name><description>Kort test.</description><sportType>bike</sportType><workout>
<Warmup Duration="60" PowerLow="0.5" PowerHigh="0.7"/>
<IntervalsT Repeat="2" OnDuration="30" OffDuration="30" OnPower="1.05" OffPower="0.55" Cadence="95"><textevent timeoffset="2" message="Hold kadensen oppe!"/></IntervalsT>
<FreeRide Duration="20"/>
<Cooldown Duration="40" PowerLow="0.6" PowerHigh="0.4"/>
</workout></workout_file>`;
await page.goto(base + '?hastighet=10#/okter');
await page.setInputFiles('#zwo-input', { name: 'testokt.zwo', mimeType: 'application/xml', buffer: Buffer.from(zwo) });
await page.waitForSelector('.lib-detail h2:has-text("Testøkt med drag")');
await shot('okter-importert');
step('.zwo importert');

// ---------- 3. Kjør økta ----------
await page.click('.lib-detail [data-start]');
await page.waitForSelector('#dlg[open] .prep');
await shot('klar-dialog');
await page.click('#dlg button[value="start"]');
await page.waitForSelector('#ride-root');
await page.waitForFunction(() => /Drag 1 av 2/.test(document.querySelector('#r-step-nm')?.textContent || ''), null, { timeout: 20000 });
await page.waitForTimeout(800);
await shot('okt-tv-drag');
const ergTargets = (await bleWrites()).filter((b) => b[0] === 0x05).map((b) => b[1] | (b[2] << 8));
assert.ok(ergTargets.includes(210), `ERG-mål 105 % av 200 W = 210 W sendt (fikk ${ergTargets.slice(-6)})`);
step('ERG-mål sendt: ' + [...new Set(ergTargets)].slice(-5).join(', ') + ' W');

await page.keyboard.press('ArrowUp');
await page.waitForTimeout(300);
let t2 = (await bleWrites()).filter((b) => b[0] === 0x05).map((b) => b[1] | (b[2] << 8));
assert.ok(t2.at(-1) > 210, 'intensitet +1 % gir høyere ERG-mål');
await page.keyboard.press('ArrowDown');
await page.keyboard.press(' ');
await page.waitForSelector('#ride-root.paused');
await page.waitForTimeout(400);
await shot('okt-pause');
assert.ok((await bleWrites()).at(-1)[0] === 0x11, 'pause setter treneren i simuleringsmodus');
await page.keyboard.press(' ');
await page.waitForFunction(() => !document.querySelector('#ride-root').classList.contains('paused'));
step('intensitet, pause og fortsett OK');

// Brudd og gjenoppkobling
const before = await page.evaluate(() => window.__trainer.connects);
await page.evaluate(() => window.__drop());
await page.waitForFunction((b) => window.__trainer.connects > b && window.__trainer.controlGranted, before, { timeout: 15000 });
await page.waitForTimeout(500);
const afterDrop = (await bleWrites()).slice(-4).map((b) => b[0]);
assert.ok(afterDrop.includes(0x00), 'ber om kontroll igjen etter brudd');
step('brudd og automatisk gjenoppkobling OK');

await page.keyboard.press('l');
await page.waitForSelector('#ride-root.landscape canvas', { timeout: 10000 });
await page.waitForTimeout(1500);
await shot('okt-landskap');
await page.keyboard.press('l');
step('landskapsvisning OK');

await page.keyboard.press('ArrowRight');
await page.waitForTimeout(200);
await page.waitForURL(/#\/okt\//, { timeout: 60000 });
await page.waitForSelector('.stats');
await page.waitForTimeout(500);
await shot('oppsummering', { fullPage: true });
step('økta ferdig og lagret');

// ---------- 4. .fit-fila ----------
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#dl-fit')]);
const fitPath = `${OUT}/test.fit`;
await dl.saveAs(fitPath);
const bytes = readFileSync(fitPath);
const dec = new Decoder(Stream.fromByteArray(new Uint8Array(bytes)));
assert.ok(dec.isFIT() && dec.checkIntegrity(), 'FIT-integritet');
const { messages, errors: fitErr } = dec.read();
assert.equal(fitErr.length, 0);
const sess = messages.sessionMesgs[0];
assert.equal(sess.subSport, 'indoorCycling');
assert.ok(messages.recordMesgs.length > 150, 'records: ' + messages.recordMesgs.length);
assert.ok(messages.lapMesgs.length >= 5, 'runder: ' + messages.lapMesgs.length);
assert.ok(messages.recordMesgs.some((r) => r.heartRate > 0), 'puls i fila');
step(`.fit: ${messages.recordMesgs.length} målepunkter, ${messages.lapMesgs.length} runder, snitt ${sess.avgPower} W, NP ${sess.normalizedPower} W`);

// ---------- 5. Tilbakemelding ----------
await page.click('input[name="opplevelse"][value="lett"]', { force: true });
await page.click('input[name="goy"][value="5"]', { force: true });
await page.click('#fb-form button[type="submit"]');
await page.waitForSelector('#fb .h-sec:has-text("Takk! Dette endret seg")');
assert.match(await page.textContent('#fb'), /anstrengelse 3\/10/, 'anstrengelsen følger «Lett»');
step('tilbakemelding lagret: ' + (await page.textContent('#fb .fb-plan')).replace(/\s+/g, ' ').trim().slice(0, 70));

// ---------- 6. Ramptest ----------
await page.goto(base + '?hastighet=30#/hjem');
await page.waitForSelector('#ramp-btn');
if (!(await page.$('[data-chip="trainer"][data-state="tilkoblet"]'))) {
  await page.click('[data-chip="trainer"]');
  await page.waitForSelector('[data-chip="trainer"][data-state="tilkoblet"]');
}
await page.evaluate(() => { window.__trainer.failAbove = 250; });
await page.click('#ramp-btn');
await page.click('#dlg button[value="start"]');
await page.waitForSelector('#ride-root');
await page.waitForURL(/#\/okt\//, { timeout: 120000 });
await page.waitForSelector('#accept-ftp');
await shot('ramptest-resultat', { fullPage: true });
const proposed = await page.textContent('#accept-ftp');
await page.click('#accept-ftp');
await page.waitForTimeout(300);
const ftp = await page.evaluate(async () => (await import('./js/app.js')).app.profile.ftp);
assert.ok(ftp > 150 && ftp < 260, 'ny FTP ' + ftp);
step(`ramptest: ${proposed.trim()} → FTP ${ftp} W`);

// ---------- 7. Assistenten og planen ----------
await page.goto(base + '#/plan/assistent');
await page.click('input[name="mal"][value="langtur"]', { force: true });
await page.click('input[name="harDato"]', { force: true });
await page.waitForSelector('#malDato');
await page.fill('#malDato', '2027-06-19');
await page.fill('#malNavn', 'Styrkeprøven');
await page.click('button[type="submit"]');
await page.waitForSelector('#timer');
await page.$eval('#timer', (el) => { el.value = '7'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.click('button[type="submit"]');
await page.click('input[name="erfaring"][value="noe"]', { force: true });
await page.click('button[type="submit"]');
await page.fill('#annenType', 'Styrke');
await page.fill('#annenTimer', '1.5');
await page.click('button[type="submit"]');
await page.click('input[name="liker"][value="variasjon"]', { force: true });
await page.click('input[name="liker"][value="bakke"]', { force: true });
await page.click('button[type="submit"]');
await page.click('input[name="misliker"][value="vo2_lange"]', { force: true });
await page.click('button[type="submit"]');
await page.waitForSelector('legend:has-text("Klar til å lage planen")');
await shot('assistent-oppsummering', { fullPage: true });
await page.click('button[type="submit"]');
await page.waitForURL(/#\/plan$/);
await page.waitForSelector('.phase-chart');
await page.waitForTimeout(400);
await shot('plan', { fullPage: true });
const weeks = await page.$$eval('details.week', (x) => x.length);
assert.ok(weeks > 20, 'uker: ' + weeks);
step(`plan laget: ${weeks} uker`);
await page.hover('.phase-chart g[data-week="5"]');
await page.waitForTimeout(150);
await shot('plan-tooltip', { clip: { x: 0, y: 150, width: 1920, height: 450 } });

await page.goto(base + '#/hjem');
await page.waitForTimeout(500);
await shot('hjem-med-plan', { fullPage: true });

// ---------- 8. Stagnasjon ----------
await page.goto(base + '#/plan/stagnasjon');
for (const [q, v] of [['sovn', 'lite'], ['stress', 'hoyt'], ['mat', 'ja'], ['syk', 'nei'], ['bein', 'alltid'], ['hvilepuls', 'ja'], ['lyst', 'middels'], ['samme', 'kort'], ['gjennomfort', 'alle'], ['annen', 'nei']]) {
  await page.click(`input[name="${q}"][value="${v}"]`, { force: true });
}
await page.click('#stag-form button[type="submit"]');
await page.waitForSelector('#stag-result h3');
const first = await page.textContent('#stag-result h3');
assert.match(first, /restitusjon/i);
await shot('stagnasjon-resultat', { fullPage: true });
step('stagnasjonshjelper: ' + first.trim());

// ---------- 9. Historikk ----------
await page.goto(base + '#/historikk');
await page.waitForSelector('.ride-list');
await shot('historikk');

// ---------- 10. Smal skjerm (iframe-sele, ekte 390 px) og redusert bevegelse ----------
const narrow = await ctx.newPage();
await narrow.goto(base + 'manifest.webmanifest'); // samme opprinnelse som appen, ellers starter den ikke i rammen
await narrow.setContent(`<iframe id="f" src="${base}#/plan" style="width:390px;height:1800px;border:0"></iframe>`);
await narrow.waitForTimeout(2500);
const fr = narrow.frame({ url: /#\/plan/ });
const nw = await fr.evaluate(() => ({ w: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth, text: document.querySelector('main')?.innerText.length || 0 }));
assert.ok(nw.text > 50, 'appen rendret innhold i rammen');
assert.ok(nw.sw <= nw.w, `ingen sidelengs rulling på 390 px (${nw.sw} > ${nw.w})`);
await narrow.screenshot({ path: `${OUT}/mobil-plan.png`, clip: { x: 0, y: 0, width: 390, height: 1800 } });
await fr.evaluate(() => { location.hash = '#/hjem'; });
await narrow.waitForTimeout(1200);
const nw2 = await fr.evaluate(() => ({ w: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth, text: document.querySelector('main')?.innerText.length || 0 }));
assert.ok(nw2.text > 50, 'hjem rendret innhold i rammen');
assert.ok(nw2.sw <= nw2.w, `hjem 390 px: ${nw2.sw} > ${nw2.w}`);
await narrow.screenshot({ path: `${OUT}/mobil-hjem.png`, clip: { x: 0, y: 0, width: 390, height: 1400 } });
step(`390 px uten sidelengs rulling (${nw.w}/${nw2.w})`);

const rm = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
await rm.addInitScript({ content: readFileSync(new URL('./ble-mock.js', import.meta.url), 'utf8') });
const rp = await rm.newPage();
await rp.goto(base + '#/okter');
await rp.waitForTimeout(800);
assert.equal(await rp.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
await rp.screenshot({ path: `${OUT}/redusert-bevegelse.png` });
step('redusert bevegelse rendrer');

writeFileSync(`${OUT}/konsollfeil.txt`, errors.join('\n'));
console.log(errors.length ? `KONSOLLFEIL (${errors.length}):\n` + errors.join('\n') : 'Ingen konsollfeil.');
await browser.close();
server.close();
console.log('ALLE STEG OK');
