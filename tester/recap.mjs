// Nye skjermbilder for gjennomgangen: helside fra toppen, uten varsler og uten klistret topplinje midt i bildet.
import { req } from './deps.mjs';
import { serve } from './server.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
const { chromium } = req('playwright-core');
const OUT = process.env.SHOTS || './skjermbilder';
mkdirSync(OUT, { recursive: true });
const server = await serve(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
await ctx.addInitScript({ content: readFileSync(new URL('./ble-mock.js', import.meta.url), 'utf8') });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
const CAPTURE_CSS = '.toasts{display:none!important} .app-header{position:static!important}';
async function full(name) {
  await page.addStyleTag({ content: CAPTURE_CSS });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}
// 1. En kort økt -> oppsummering
const zwo = `<workout_file><name>Testøkt med drag</name><sportType>bike</sportType><workout><Warmup Duration="60" PowerLow="0.5" PowerHigh="0.7"/><IntervalsT Repeat="2" OnDuration="30" OffDuration="30" OnPower="1.05" OffPower="0.55"/><FreeRide Duration="30"/><Cooldown Duration="60" PowerLow="0.6" PowerHigh="0.4"/></workout></workout_file>`;
await page.goto(base + '?hastighet=15#/okter');
await page.click('[data-chip="trainer"]');
await page.waitForSelector('[data-chip="trainer"][data-state="tilkoblet"]');
await page.setInputFiles('#zwo-input', { name: 't.zwo', mimeType: 'application/xml', buffer: Buffer.from(zwo) });
await page.waitForSelector('.lib-detail [data-start]');
await page.click('.lib-detail [data-start]');
await page.click('#dlg button[value="start"]');
await page.waitForURL(/#\/okt\//, { timeout: 60000 });
await page.waitForSelector('#fb-form');
await full('oppsummering');
// 2. Plan
await page.evaluate(async () => {
  const { app } = await import('./js/app.js');
  const { generatePlan } = await import('./js/plan/engine.js');
  app.plan = generatePlan({ mal: 'langtur', malNavn: 'Styrkeprøven', malDato: '2027-06-19', timer: 7, dager: [1, 3, 5, 6], langDag: 5, maksOkt: 150, erfaring: 'noe', ftp: 200, ftpKjent: true, annen: { type: 'Styrke', timer: 1.5, hardhet: 'moderat', dager: [0] }, liker: ['variasjon', 'bakke'], misliker: ['vo2_lange'], start: 'denne' }, { levels: app.levels, funScores: app.funScores });
  await app.savePlan();
});
await page.goto(base + '#/plan');
await page.waitForSelector('.phase-chart');
await full('plan');
await page.goto(base + '#/hjem');
await page.waitForSelector('#start-today, .today');
await full('hjem-med-plan');
// 3. Stagnasjon
await page.goto(base + '#/plan/stagnasjon');
for (const [q, v] of [['sovn', 'lite'], ['stress', 'hoyt'], ['mat', 'ja'], ['syk', 'nei'], ['bein', 'alltid'], ['hvilepuls', 'ja'], ['lyst', 'middels'], ['samme', 'kort'], ['gjennomfort', 'alle'], ['annen', 'nei']]) await page.click(`input[name="${q}"][value="${v}"]`, { force: true });
await page.click('#stag-form button[type="submit"]');
await page.waitForSelector('#stag-result h3');
await full('stagnasjon-resultat');
console.log('feil:', errs);
await browser.close(); server.close();
