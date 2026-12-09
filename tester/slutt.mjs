// Slutten av økta: treff per drag, «Hvordan føltes økta?» på TV-en, sykle videre, lagre, tid i soner.
import { req } from './deps.mjs';
import { serve } from './server.mjs';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
const { chromium } = req('playwright-core');
const OUT = process.env.SHOTS || './skjermbilder';
mkdirSync(OUT, { recursive: true });
const server = await serve(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const zwo = `<workout_file><name>Slutt-test 3 × 1 min</name><sportType>bike</sportType><workout><Warmup Duration="30" PowerLow="0.5" PowerHigh="0.6"/><IntervalsT Repeat="3" OnDuration="60" OffDuration="30" OnPower="1.05" OffPower="0.5"/><Cooldown Duration="30" PowerLow="0.55" PowerHigh="0.45"/></workout></workout_file>`;
const step = (t) => console.log('· ' + t);

async function oppsett(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript({ content: readFileSync(new URL('./ble-mock.js', import.meta.url), 'utf8') });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(base + '?hastighet=10#/okter');
  await page.click('[data-chip="trainer"]');
  await page.waitForSelector('[data-chip="trainer"][data-state="tilkoblet"]');
  await page.setInputFiles('#zwo-input', { name: 's.zwo', mimeType: 'application/xml', buffer: Buffer.from(zwo) });
  await page.waitForSelector('.lib-detail [data-start]');
  return { ctx, page, errs };
}

async function start(page) {
  await page.click('.lib-detail [data-start]');
  await page.click('#dlg button[value="start"]');
  await page.waitForSelector('#ride-root');
}

const overflow = (page) => page.evaluate(() => ({
  side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  knapper: [...document.querySelectorAll('.rs-v, .r-slutt .r-btn, .rs-h, .rs-sub, .rs-ned')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className + ' ' + e.scrollWidth + '/' + e.clientWidth),
  utenfor: [...document.querySelectorAll('.r-slutt, .r-chart, .r-main')].filter((e) => e.getBoundingClientRect().bottom > innerHeight + 1).map((e) => e.className),
}));

// ---------- 1. TV 1080p: hele flyten ----------
{
  const { ctx, page, errs } = await oppsett(1920, 1080);
  const soner = await page.$$eval('.lib-detail .sf-leg li', (li) => li.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  assert.ok(soner.length >= 2, 'tid i soner i øktdetaljen: ' + soner);
  step('øktdetalj: tid i soner ' + soner.join(' | '));
  await page.locator('.lib-detail').screenshot({ path: `${OUT}/slutt-detalj.png` });

  await start(page);
  await page.waitForFunction(() => document.querySelectorAll('#r-treff .tr').length >= 1, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/slutt-treff-underveis.png` });
  step('treffmerke etter første drag: ' + (await page.textContent('#r-treff .tr')).trim() + ' · på mål ' + (await page.textContent('#r-paamal')).trim());

  await page.waitForSelector('#r-slutt:not([hidden])', { timeout: 60000 });
  const tr = await page.$$eval('#r-treff .tr', (a) => a.map((x) => x.className + ':' + x.textContent.trim()));
  assert.equal(tr.length, 3, 'tre treffmerker: ' + tr);
  assert.match(await page.textContent('#rs-sub'), /av 3 drag på mål/);
  assert.match(await page.textContent('#rs-ned'), /Lagrer om \d+ s/);
  const of1 = await overflow(page);
  assert.equal(of1.side, 0); assert.deepEqual(of1.knapper, []); assert.deepEqual(of1.utenfor, []);
  await page.screenshot({ path: `${OUT}/slutt-panel-1080.png` });
  step('panelet etter økta: ' + (await page.textContent('#rs-sub')).trim() + ' · ' + (await page.textContent('#rs-ned')).trim());

  await page.keyboard.press('3');
  await page.waitForSelector('[data-fol="hard"][aria-pressed="true"]');
  await page.waitForTimeout(300);
  const valgt = await page.$eval('[data-fol="hard"]', (b) => getComputedStyle(b).backgroundColor);
  step('valgt svar har fyll ' + valgt);
  await page.screenshot({ path: `${OUT}/slutt-svar.png` });
  await page.keyboard.press('v');
  await page.waitForSelector('#r-slutt', { state: 'hidden' });
  await page.waitForTimeout(1200);
  assert.equal((await page.textContent('#r-step-nm')).trim(), 'Fri tråkking');
  assert.match(await page.textContent('#r-step-left'), /^\+\d+:\d\d/);
  assert.ok(await page.$eval('[data-act="next"]', (b) => b.disabled), 'neste er slått av etter økta');
  await page.screenshot({ path: `${OUT}/slutt-videre.png` });
  step('sykle videre: ' + (await page.textContent('#r-step-left')).trim() + ' etter økta');

  await page.keyboard.press('Enter');
  await page.waitForURL(/#\/okt\//, { timeout: 20000 });
  await page.waitForSelector('#fb .h-sec:has-text("Takk! Dette endret seg")', { timeout: 15000 });
  assert.match(await page.textContent('#fb'), /Hard · anstrengelse 7\/10 \(anslått fra svaret på sykkelen\)/);
  await page.click('[data-goy="4"]');
  await page.waitForFunction(() => /gøy 4\/5/.test(document.querySelector('#fb')?.textContent || ''));
  assert.equal(await page.$('[data-goy]'), null, 'gøy-knappene forsvinner etter svar');
  const laps = await page.$$eval('table.laps tbody tr td:first-child', (td) => td.map((x) => x.textContent.trim()));
  const treffTabell = await page.$$eval('table.laps tbody tr', (tr) => tr.filter((r) => /Drag/.test(r.cells[0].textContent)).map((r) => r.cells[4].textContent.trim()));
  const treffTv = tr.map((x) => x.split(':')[1].trim());
  assert.deepEqual(treffTabell, treffTv, 'samme treff i tabellen som på TV-en');
  assert.ok(laps.includes('Etter økta'), 'runde for tida etter økta: ' + laps);
  assert.ok(await page.$('.sum-soner .sf-bar i'), 'tid i soner i oppsummeringen');
  await page.screenshot({ path: `${OUT}/slutt-oppsummering.png`, fullPage: true });
  step('oppsummering: svaret fra sykkelen lagret, gøy 4/5, runder ' + laps.join(', '));
  assert.deepEqual(errs, []);
  await ctx.close();
}

// ---------- 2. 1280×720 i landskap: nedtellingen lagrer av seg selv ----------
{
  const { ctx, page, errs } = await oppsett(1280, 720);
  await start(page);
  await page.keyboard.press('l');
  await page.waitForSelector('#r-slutt:not([hidden])', { timeout: 60000 });
  await page.waitForTimeout(800);
  const of2 = await overflow(page);
  assert.equal(of2.side, 0); assert.deepEqual(of2.knapper, []); assert.deepEqual(of2.utenfor, []);
  await page.screenshot({ path: `${OUT}/slutt-panel-720-landskap.png` });
  step('720p landskap: panelet får plass');
  await page.waitForURL(/#\/okt\//, { timeout: 30000 });
  await page.waitForSelector('#fb-form');
  step('nedtellingen lagret økta av seg selv, skjemaet venter på svar');
  // Planen: en gjennomført økt uten svar får «Hvordan føltes den?».
  const rideId = decodeURIComponent(page.url().split('#/okt/')[1]);
  await page.evaluate(async (rid) => {
    const { kv } = await import('./js/store.js');
    const { generatePlan } = await import('./js/plan/engine.js');
    const { initialLevels } = await import('./js/plan/progress.js');
    const idag = new Date().toISOString().slice(0, 10);
    const plan = generatePlan({ mal: 'ftp', malNavn: '', malDato: '', harDato: false, timer: 6, dager: [0, 1, 2, 3, 4, 5, 6], langDag: 5, maksOkt: 120, erfaring: 'noe', ftp: 200, ftpKjent: true, vekt: 78, annen: null, liker: [], misliker: [], start: 'denne' }, { today: idag, levels: initialLevels('noe'), funScores: {} });
    const s = plan.uker[0].okter.find((x) => x.type === 'okt');
    s.status = 'gjort'; s.rideId = rid;
    await kv.set('plan', plan);
  }, rideId);
  await page.goto(base + '#/plan');
  await page.reload();
  await page.waitForSelector(`a[href="#/okt/${rideId}"]:has-text("Hvordan føltes den?")`, { timeout: 15000 });
  step('planen spør om økta uten svar');
  assert.deepEqual(errs.filter((e) => !/WebGL|three/i.test(e)), []);
  await ctx.close();
}

// ---------- 3. Mobil 390 px: panelet bryter pent ----------
{
  const { ctx, page, errs } = await oppsett(390, 844);
  await start(page);
  await page.waitForSelector('#r-slutt:not([hidden])', { timeout: 60000 });
  await page.waitForTimeout(500);
  const of3 = await overflow(page);
  assert.equal(of3.side, 0, 'ingen sidelengs rulling på mobil');
  await page.screenshot({ path: `${OUT}/slutt-panel-390.png` });
  step('390 px: ' + JSON.stringify(of3));
  assert.deepEqual(errs, []);
  await ctx.close();
}

await browser.close(); server.close();
console.log('ALLE STEG OK');
