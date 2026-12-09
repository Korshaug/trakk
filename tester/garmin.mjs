// Garmin via intervals.icu, ende til ende mot en falsk intervals.icu (syntetiske data fra garmin-data.mjs).
// Kjør: TRAKK_DEPS=<node_modules med playwright-core> node tester/garmin.mjs [rolig|forsiktig|klar]
import { req } from './deps.mjs';
import { serve } from './server.mjs';
import { lagIcuData } from './garmin-data.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = req('playwright-core');
const OUT = process.env.SHOTS || './skjermbilder';
mkdirSync(OUT, { recursive: true });
const scenario = process.argv[2] || 'forsiktig';
const d = new Date();
const IDAG = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const data = lagIcuData(IDAG, { scenario });

const server = await serve(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript({ content: readFileSync(new URL('./ble-mock.js', import.meta.url), 'utf8') });

const kall = [];
const opplastet = [];
await ctx.route('https://intervals.icu/api/v1/**', async (route) => {
  const r = route.request();
  const u = new URL(r.url());
  const auth = r.headers().authorization || '';
  kall.push(`${r.method()} ${u.pathname}`);
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, accept, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (auth !== 'Basic ' + Buffer.from('API_KEY:riktig-nokkel').toString('base64')) return json({ error: 'unauthorized' }, 401);
  if (r.method() === 'POST' && /\/activities$/.test(u.pathname)) {
    opplastet.push({ name: u.searchParams.get('name'), external_id: u.searchParams.get('external_id'), bytes: r.postDataBuffer()?.length || 0 });
    return json({ icu_athlete_id: 'i123456', id: 'up1', activities: [{ id: 'i777' }] });
  }
  if (/\/athlete\/[^/]+$/.test(u.pathname)) return json(data.athlete);
  if (/\/activities$/.test(u.pathname)) return json(data.acts.filter((a) => a.start_date_local.slice(0, 10) >= u.searchParams.get('oldest')));
  if (/\/wellness$/.test(u.pathname)) return json(data.well.filter((w) => w.id >= u.searchParams.get('oldest')));
  return json({ error: 'ukjent' }, 404);
});

const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/401|Failed to load resource/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const step = (s) => console.log('·', s);
const shot = (name, opts = {}) => page.screenshot({ path: `${OUT}/${name}.png`, ...opts });

// 1. Form uten tilkobling
await page.goto(base + '?hastighet=60#/form');
await page.waitForSelector('#icu-form');
await shot('form-tom', { fullPage: true });
step('tom Form-side viser oppsettet');

// 2. Feil nøkkel gir norsk feilmelding
await page.fill('#icu-key', 'feil');
await page.click('#icu-go');
await page.waitForSelector('#icu-err:not([hidden])');
assert.match(await page.textContent('#icu-err'), /godtok ikke API-nøkkelen/);
await shot('form-feil');
step('feil nøkkel: ' + (await page.textContent('#icu-err')).slice(0, 50) + ' …');

// 3. Riktig nøkkel: kobler til og henter data
await page.fill('#icu-key', 'riktig-nokkel');
await page.click('#icu-go');
await page.waitForSelector('.df .df-title', { timeout: 15000 });
const tittel = await page.textContent('.df .df-title');
const forventet = { rolig: 'Ta det rolig i dag', forsiktig: 'Kjør planen, men lytt til kroppen', klar: 'Klar for planen' }[scenario];
assert.equal(tittel.trim(), forventet);
step(`dagsform (${scenario}): ${tittel}`);
assert.ok(kall.some((k) => /wellness/.test(k)) && kall.some((k) => /activities/.test(k)));
const tiles = await page.locator('.htile').count();
assert.ok(tiles >= 5, `helsefliser: ${tiles}`);
assert.ok(await page.locator('#fit-chart svg path.ln-ctl').count());
assert.ok(await page.locator('#vol-chart rect.g2').count(), 'fotball i ukevolumet');
step(`helsefliser: ${tiles}, fitness-graf og ukevolum med fotball`);
const strava = await page.evaluate(async () => (await import('./js/garmin/icu.js')).icu.cfg.strava);
assert.equal(strava, 1);

// Hover gir verktøytips
await page.locator('#fit-chart').scrollIntoViewIfNeeded();
const fb = await page.locator('#fit-chart').boundingBox();
await page.mouse.move(fb.x + fb.width * 0.7, fb.y + fb.height / 2);
await page.waitForSelector('#fit-chart .ctip:not([hidden])');
step('verktøytips: ' + (await page.textContent('#fit-chart .ctip')).replace(/\s+/g, ' ').slice(0, 70));
await page.locator('#vol-chart').scrollIntoViewIfNeeded();
const vb = await page.locator('#vol-chart').boundingBox();
await page.mouse.move(vb.x + vb.width * 0.9, vb.y + vb.height - 20);
await page.waitForSelector('#vol-chart .ctip:not([hidden])');
await page.mouse.move(0, 0);
await shot('form-tilkoblet', { fullPage: true });

// 4. Forsiden viser dagsform
await page.goto(base + '?hastighet=60#/hjem');
await page.waitForSelector('#home-df .df-title');
await shot('hjem-dagsform');
step('I dag: ' + (await page.textContent('#home-df .df-title')));

// 5. Innstillinger viser tilkoblingen
await page.goto(base + '?hastighet=60#/innstillinger');
await page.waitForSelector('#icu-synk');
assert.match(await page.textContent('main'), /Koblet til som Testutøver/);
await page.locator('#icu-h').scrollIntoViewIfNeeded();
await shot('innstillinger-icu');
step('innstillinger: koblet til');

// 6. Stagnasjonshjelperen bruker Garmin-data
await page.goto(base + '?hastighet=60#/plan/stagnasjon');
await page.waitForSelector('#stag-form');
const stagTekst = await page.textContent('main');
if (scenario === 'rolig') assert.match(stagTekst, /HRV har ligget under normalområdet/);
assert.match(stagTekst, /fylt ut fra Garmin/);
step('stagnasjon: Garmin-tegn og utfylte svar');

// 7. En økt i Tråkk lastes opp til intervals.icu
await page.goto(base + '?hastighet=60#/okter');
await page.click('[data-chip="trainer"]');
await page.waitForSelector('[data-chip="trainer"][data-state="tilkoblet"]');
const zwo = `<workout_file><name>Kort test</name><sportType>bike</sportType><workout><SteadyState Duration="120" Power="0.6"/></workout></workout_file>`;
await page.setInputFiles('#zwo-input', { name: 't.zwo', mimeType: 'application/xml', buffer: Buffer.from(zwo) });
await page.waitForSelector('.lib-detail [data-start]');
await page.click('.lib-detail [data-start]');
await page.click('#dlg button[value="start"]');
await page.waitForFunction(() => location.hash.startsWith('#/okt/'), null, { timeout: 30000 });
await page.waitForFunction(() => true);
for (let i = 0; i < 40 && !opplastet.length; i++) await page.waitForTimeout(100);
assert.equal(opplastet.length, 1, 'én opplasting');
assert.match(opplastet[0].external_id, /^trakk-/);
assert.ok(opplastet[0].bytes > 200);
step(`opplastet: «${opplastet[0].name}» (${opplastet[0].external_id}, ${opplastet[0].bytes} byte)`);

// 7b. «Hvordan føltes økta?» står øverst etter økta, og svaret viser hva som endret seg.
await page.waitForSelector('.fb-top #fb-form');
await page.click('#fb-form label.choice:has-text("Svært hard")');
await page.click('#fb-form button[type="submit"]');
await page.waitForSelector('.fb-svar');
assert.match(await page.textContent('.fb-svar'), /Takk! Dette endret seg/);
await page.locator('.fb-svar').screenshot({ path: `${OUT}/tilbakemelding-svar.png` });
step('tilbakemelding: ' + (await page.textContent('.fb-svar .fb-plan')).replace(/\s+/g, ' ').trim().slice(0, 80));

// 8. Smal skjerm (390 px) via iframe på samme opprinnelse
await page.setViewportSize({ width: 900, height: 3200 });
await page.goto(base + 'manifest.webmanifest');
await page.setContent(`<html><body style="margin:0;background:#333"><iframe id="f" src="${base}#/form" style="width:390px;height:3200px;border:0;display:block"></iframe></body></html>`);
await page.waitForTimeout(2500);
const fr = page.frames().find((f) => f.url().startsWith(base) && f !== page.mainFrame());
const m = await fr.evaluate(() => ({ w: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, df: !!document.querySelector('.df') }));
assert.ok(m.df, 'dagsform på smal skjerm');
assert.ok(m.sw <= m.w, `sidelengs rulling ${m.sw}/${m.w}`);
await page.screenshot({ path: `${OUT}/form-390.png`, clip: { x: 0, y: 0, width: 390, height: Math.min(3200, m.h) } });
step(`390 px uten sidelengs rulling (${m.sw}/${m.w})`);

assert.deepEqual(errors, []);
console.log('Ingen konsollfeil.\nALLE STEG OK');
await browser.close();
server.close();
