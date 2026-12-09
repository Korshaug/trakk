// Den dynamiske planen ende til ende: lav dagsform fra Garmin flytter dagens harde økt, angre låser,
// fravær tar bort økter, og rask følelse for en Garmin-aktivitet lagres. Klokka står fast på tirsdag 8. des. 2026.
// Kjør: TRAKK_DEPS=<node_modules med playwright-core> node tester/dynamisk.mjs
import { req } from './deps.mjs';
import { serve } from './server.mjs';
import { lagIcuData } from './garmin-data.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = req('playwright-core');
const OUT = process.env.SHOTS || './skjermbilder';
mkdirSync(OUT, { recursive: true });
const IDAG = '2026-12-08';
const data = lagIcuData(IDAG, { scenario: 'rolig' });

const server = await serve(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript({ content: readFileSync(new URL('./ble-mock.js', import.meta.url), 'utf8') });
await ctx.route('https://intervals.icu/api/v1/**', async (route) => {
  const r = route.request();
  const u = new URL(r.url());
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, accept, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (/\/athlete\/[^/]+$/.test(u.pathname)) return json(data.athlete);
  if (/\/activities$/.test(u.pathname)) return json(data.acts.filter((a) => a.start_date_local.slice(0, 10) >= u.searchParams.get('oldest')));
  if (/\/wellness$/.test(u.pathname)) return json(data.well.filter((w) => w.id >= u.searchParams.get('oldest')));
  return json({}, 404);
});
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date('2026-12-08T12:00:00'));
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const step = (s) => console.log('·', s);
const shot = (name, opts = {}) => page.screenshot({ path: `${OUT}/${name}.png`, ...opts });

// 1. Lag en plan med kjent første uke: tir terskel, tor 30/15, lør langtur, søn rolig.
await page.goto(base + '#/hjem');
await page.waitForSelector('.today');
await page.evaluate(async () => {
  const { generatePlan } = await import('./js/plan/engine.js');
  const { FAMILIES } = await import('./js/plan/library.js');
  const { kv } = await import('./js/store.js');
  const a = { mal: 'ftp', malNavn: '', malDato: '', harDato: false, timer: 6, dager: [1, 3, 5, 6], langDag: 5, maksOkt: 150, erfaring: 'noe', ftp: 250, ftpKjent: true, vekt: 78, annen: { type: 'Fotball', timer: 3, hardhet: 'hard', dager: [1, 3] }, liker: [], misliker: [], start: 'denne' };
  const plan = generatePlan(a, { today: '2026-12-08', levels: {}, funScores: {} });
  const fam = (id) => ({ familie: id, tittel: FAMILIES[id].navn, hvorfor: FAMILIES[id].hvorfor, kilder: FAMILIES[id].kilder, valgt: [] });
  const w = plan.uker[0];
  w.okter = [
    { id: 'tir', dato: '2026-12-08', dag: 1, slot: 'S2', type: 'okt', minutter: 60, nivaaOffset: 0, status: 'planlagt', ...fam('terskel') },
    { id: 'tor', dato: '2026-12-10', dag: 3, slot: 'S3', type: 'okt', minutter: 60, nivaaOffset: 0, status: 'planlagt', ...fam('korte_30_15') },
    { id: 'lor', dato: '2026-12-12', dag: 5, slot: 'lang', type: 'okt', minutter: 120, nivaaOffset: 0, status: 'planlagt', ...fam('utholdenhet') },
    { id: 'son', dato: '2026-12-13', dag: 6, slot: 'S1', type: 'okt', minutter: 60, nivaaOffset: 0, status: 'planlagt', ...fam('utholdenhet') },
  ];
  w.planlagtMin = 300;
  await kv.set('plan', plan);
});
await page.reload();
await page.waitForSelector('#today-title');
assert.match((await page.textContent('#today-title')).trim(), /^Terskel/, 'uten Garmin står terskeløkta');
step('plan lagt inn, dagens økt: terskel');

// 2. Koble til Garmin (lav dagsform) -> planen tilpasser seg.
await page.goto(base + '#/form');
await page.fill('#icu-key', 'riktig-nokkel');
await page.click('#icu-go');
await page.waitForSelector('.df .df-title', { timeout: 15000 });
assert.equal((await page.textContent('.df .df-title')).trim(), 'Ta det rolig i dag');
await page.goto(base + '#/plan');
await page.waitForSelector('.dyn-list .dyn-row');
const rader = await page.$$eval('.dyn-row', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
step('endringer: ' + rader.map((r) => r.slice(0, 70)).join(' | '));
assert.ok(rader.some((r) => /^I dag .*Terskel → Rolig utholdenhet.*Roligere/.test(r)), 'tirsdag blir rolig');
assert.ok(rader.some((r) => /Søndag.*Rolig utholdenhet → Terskel.*Flyttet hit/.test(r)), 'terskel flyttes til søndag');
await page.locator('.dyn').screenshot({ path: `${OUT}/dyn-panel.png` });

// 3. Forsiden viser hvorfor dagens økt er endret.
await page.goto(base + '#/hjem');
await page.waitForSelector('.today .dyn-notis');
assert.match(await page.textContent('.today .dyn-notis'), /Rolig i dag, den harde økta er flyttet til søndag/);
await page.waitForSelector('#home-fb .fb-valg', { timeout: 8000 });
await shot('hjem-dynamisk');
step('forsiden: ' + (await page.textContent('#today-title')).trim() + ' + begrunnelse');

// 4. Rask følelse for siste Garmin-aktivitet.
await page.click('#home-fb [data-folelse$="|9"]');
await page.waitForSelector('.toast:has-text("Lagret")');
const folelse = await page.evaluate(async () => (await import('./js/store.js')).kv.get('folelse'));
assert.equal(Object.values(folelse)[0].rpe, 9);
step('følelse lagret for Garmin-aktiviteten');

// 5. Angre i planen låser økta.
await page.goto(base + '#/plan');
await page.waitForSelector('.dyn-row');
await page.click('.dyn-row:has-text("I dag") [data-angre]');
await page.waitForSelector('.toast:has-text("angret")');
await page.waitForFunction(() => !document.querySelector('.dyn-row'));
const tir = await page.evaluate(async () => { const { app } = await import('./js/app.js'); return app.plan.uker[0].okter.find((s) => s.id === 'tir'); });
assert.equal(tir.familie, 'terskel');
assert.equal(tir.laast, true);
step('angre: tirsdag er terskel igjen og låst');

// 6. Borte torsdag (reise): økta utgår.
await page.click('#borte-ny');
await page.fill('#b-fra', '2026-12-10');
await page.fill('#b-til', '2026-12-10');
await page.click('#borte-form label.choice:has-text("Reise")');
await page.click('#b-lagre');
await page.waitForSelector('.dyn-chip');
assert.ok(await page.locator('.dyn-row:has-text("Torsdag")').count(), 'torsdag står i endringene');
assert.ok(await page.locator('.sess.vekk').count(), 'økta vises som borte');
await shot('plan-dynamisk', { fullPage: true });
step('fravær: torsdag utgår');

// 7. Flytt søndagsøkta til fredag manuelt.
const sonRad = page.locator('details.week.current .sess', { has: page.locator('[data-zwo="son"]') });
console.log('  rad:', (await sonRad.count()), (await sonRad.first().textContent()).replace(/\s+/g, ' ').slice(0, 90));
await sonRad.locator('details > summary').click();
await page.selectOption('[data-flytt="son"]', '4');
await page.waitForSelector('.toast:has-text("Flyttet til fredag")');
const son = await page.evaluate(async () => { const { app } = await import('./js/app.js'); return app.plan.uker[0].okter.find((s) => s.id === 'son'); });
assert.equal(son.dato, '2026-12-11');
step('manuell flytting: søndag -> fredag');

assert.deepEqual(errors, []);
console.log('Ingen konsollfeil.\nALLE STEG OK');
await browser.close();
server.close();
