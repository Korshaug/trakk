// Visuell gjennomgang med realistiske data: 4 måneder med økter, plan, nivåhistorikk og Garmin.
// Tar skjermbilder av alle sidene i 1440 og 390 px bredde. Klokka står fast på tirsdag 8. des. 2026.
// Kjør: TRAKK_DEPS=<node_modules med playwright-core> SHOTS=<mappe> node tester/visuell.mjs [scenario]
import { req } from './deps.mjs';
import { serve } from './server.mjs';
import { lagIcuData } from './garmin-data.mjs';
import { readFileSync, mkdirSync } from 'node:fs';

const { chromium } = req('playwright-core');
const OUT = process.env.SHOTS || './skjermbilder';
mkdirSync(OUT, { recursive: true });
const IDAG = '2026-12-08';
const scenario = process.argv[2] || 'forsiktig';
const data = lagIcuData(IDAG, { scenario });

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
await page.clock.setFixedTime(new Date(`${IDAG}T12:00:00`));
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

await page.goto(base + '#/hjem');
await page.waitForSelector('.today');

// ---------- data ----------
const sisteId = await page.evaluate(async (IDAG) => {
  const { kv, rides } = await import('./js/store.js');
  const { generatePlan } = await import('./js/plan/engine.js');
  const { rideStats } = await import('./js/rideStats.js');
  const { initialLevels } = await import('./js/plan/progress.js');
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const dag = (n) => { const d = new Date(`${IDAG}T18:00:00`); d.setDate(d.getDate() + n); return d; };
  const ftpPaa = (n) => (n < -30 ? 235 : 250);
  // [navn, familie, system, blokker [sek, andel av FTP]]
  const TYPER = [
    ['Rolig utholdenhet 75 min', 'utholdenhet', 'utholdenhet', [[4500, 0.66]]],
    ['Terskel 2 × 15 min', 'terskel', 'terskel', [[900, 0.6], [900, 0.97], [300, 0.55], [900, 0.97], [600, 0.55]]],
    ['VO2maks 5 × 4 min', 'vo2_lange', 'vo2', [[900, 0.6], ...Array.from({ length: 5 }, () => [[240, 1.16], [240, 0.5]]).flat(), [600, 0.55]]],
    ['Sweetspot 3 × 12 min', 'sweetspot', 'sweetspot', [[900, 0.6], [720, 0.9], [240, 0.55], [720, 0.9], [240, 0.55], [720, 0.9], [600, 0.55]]],
    ['Sprinter', 'sprint', 'sprint', [[900, 0.6], ...Array.from({ length: 6 }, () => [[12, 3.0], [240, 0.5]]).flat(), [900, 0.6]]],
    ['Tempo 2 × 20 min', 'tempo', 'tempo', [[900, 0.6], [1200, 0.82], [300, 0.55], [1200, 0.82], [600, 0.55]]],
  ];
  const lagSamples = (start, blokker, ftp) => {
    const s = [];
    let t = start;
    let dist = 0;
    for (const [sek, f] of blokker) {
      for (let i = 0; i < sek; i++) {
        const p = Math.max(0, Math.round(ftp * f * (1 + (rnd() - 0.5) * 0.08)));
        const hr = Math.round(95 + 85 * Math.min(1.1, f) + (rnd() - 0.5) * 4);
        const speed = 6 + f * 4;
        dist += speed;
        s.push({ t, power: p, hr, cad: Math.round(85 + (rnd() - 0.5) * 10), speed, dist, target: Math.round(ftp * f) });
        t += 1000;
      }
    }
    return s;
  };
  const OPP = ['lett', 'passe', 'passe', 'hard', 'passe'];
  let id = null;
  let k = 0;
  for (let n = -118; n <= -1; n += rnd() < 0.5 ? 2 : 3) {
    const ftp = ftpPaa(n);
    let [navn, fam, sys, blokker] = TYPER[k++ % TYPER.length];
    // Ramptest for 32 dager siden, og en fri økt med 8 maks-minutter for 5 dager siden (gir FTP-funn).
    if (n >= -33 && n <= -31 && !TYPER.ramp) { TYPER.ramp = 1; navn = 'Ramptest'; fam = 'ramptest'; sys = null; blokker = [[300, 0.45], ...Array.from({ length: 16 }, (_, i) => [60, 0.5 + i * 0.065]), [300, 0.4]]; }
    if (n >= -6 && n <= -4 && !TYPER.fri) { TYPER.fri = 1; navn = 'Fri tur med 8 maks-minutter'; fam = 'utholdenhet'; sys = 'utholdenhet'; blokker = [[900, 0.62], [480, 1.17], [600, 0.6], [180, 1.3], [900, 0.6]]; }
    const start = dag(n).getTime();
    const samples = lagSamples(start, blokker, ftp);
    const ride = {
      id: 'demo-' + n, startedAt: start, endedAt: start + samples.length * 1000, ftp,
      workout: { name: navn, steps: [], meta: { family: fam, system: sys, level: 4 } },
      samples, laps: [], pauses: [], planSession: null, intensity: 1, completion: 1, compliance: 0.97,
      simulert: false, fileSaved: true, fitName: `trakk-${n}.fit`, early: false,
      feedback: fam === 'ramptest' ? null : { opplevelse: OPP[k % OPP.length], rpe: 5 + (k % 4), goy: 3 + (k % 3), kommentar: '' },
    };
    ride.stats = rideStats(ride);
    await rides.put(ride);
    id = ride.id;
  }
  await kv.set('profil', { ftp: 250, ftpDato: dag(-32).getTime(), ftpKilde: 'rampetest', vekt: 78, makspuls: 192 });
  await kv.set('ftphistorikk', [{ t: dag(-120).getTime(), ftp: 235, kilde: 'rampetest' }, { t: dag(-32).getTime(), ftp: 250, kilde: 'rampetest' }]);
  const lv = initialLevels('noe');
  const hist = [];
  for (let n = -90; n <= -1; n += 7) {
    for (const s of Object.keys(lv)) lv[s] = Math.min(10, Math.round((lv[s] + (s === 'utholdenhet' ? 0.25 : s === 'vo2' ? 0.2 : 0.1) * (rnd() + 0.3)) * 10) / 10);
    hist.push({ t: dag(n).getTime(), levels: { ...lv } });
  }
  await kv.set('nivaa', lv);
  await kv.set('nivaahistorikk', hist);
  const a = { mal: 'ftp', malNavn: '', malDato: '', harDato: false, timer: 6, dager: [1, 3, 5, 6], langDag: 5, maksOkt: 150, erfaring: 'noe', ftp: 250, ftpKjent: true, vekt: 78, annen: { type: 'Fotball', timer: 3, hardhet: 'hard', dager: [1, 3] }, liker: ['variasjon'], misliker: [], start: 'denne' };
  await kv.set('plan', generatePlan(a, { today: IDAG, levels: lv, funScores: {} }));
  return id;
}, IDAG);
await page.reload();
await page.waitForSelector('.today');

// Garmin
await page.goto(base + '#/form');
await page.fill('#icu-key', 'riktig-nokkel');
await page.click('#icu-go');
await page.waitForSelector('#kraft-chart', { timeout: 20000 });

const SIDER = [['hjem', '#/hjem', '.uke-panel'], ['plan', '#/plan', '.dyn'], ['form', '#/form', '#kraft-chart'], ['historikk', '#/historikk', '.merke-grid'], ['okt', `#/okt/${sisteId}`, '.reward'], ['okter', '#/okter', '.panel'], ['innstillinger', '#/innstillinger', '#ukemaal']];
for (const bredde of [1440, 390]) {
  await page.setViewportSize({ width: bredde, height: 900 });
  for (const [navn, hash, vent] of SIDER) {
    await page.goto(base + hash);
    await page.waitForSelector(vent, { timeout: 15000 });
    await page.waitForTimeout(400);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    if (sw > bredde) errors.push(`${navn} @${bredde}: sidelengs rulling ${sw}`);
    await page.screenshot({ path: `${OUT}/v02-${navn}-${bredde}.png`, fullPage: true });
    console.log('·', navn, bredde);
  }
}
// Hover på effektkurven
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(base + '#/form');
await page.waitForSelector('#kraft-chart');
const kb = await page.locator('#kraft-chart').boundingBox();
await page.locator('#kraft-chart').scrollIntoViewIfNeeded();
await page.mouse.move(kb.x + kb.width * 0.62, kb.y + kb.height / 2);
await page.locator('#kraft-chart').evaluate((el) => el.closest('.panel').scrollIntoView({ block: 'center' }));
const kb2 = await page.locator('#kraft-chart').boundingBox();
await page.mouse.move(kb2.x + kb2.width * 0.62, kb2.y + kb2.height / 2);
await page.locator('#kraft-chart').evaluate((el) => el.closest('.panel')).catch(() => {});
await page.locator('section:has(#kraft-chart)').screenshot({ path: `${OUT}/v02-effektkurve.png` });
await page.locator('section:has(#fit-chart)').screenshot({ path: `${OUT}/v02-prognose.png` });

console.log(errors.length ? 'FEIL:\n' + errors.join('\n') : 'Ingen feil.');
await browser.close();
server.close();
process.exit(errors.length ? 1 : 0);
