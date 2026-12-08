// Røyktest mot den publiserte sida (https): lasting, Web Bluetooth-mock, service worker, ingen konsollfeil.
import { req } from './deps.mjs';
import { readFileSync } from 'node:fs';
const { chromium } = req('playwright-core');
const URL_ = process.argv[2] || 'https://korshaug.github.io/trakk/';
const b = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript({ content: readFileSync(new URL('./ble-mock.js', import.meta.url), 'utf8') });
const page = await ctx.newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push(e.message));
await page.goto(URL_ + '#/hjem', { waitUntil: 'networkidle' });
await page.click('[data-chip="trainer"]');
await page.waitForSelector('[data-chip="trainer"][data-state="tilkoblet"]', { timeout: 10000 });
for (const h of ['#/okter', '#/plan/assistent', '#/historikk', '#/innstillinger', '#/hjem']) { await page.goto(URL_ + h); await page.waitForTimeout(500); }
const sw = await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()));
const fontOk = await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('700 40px Saira'); });
console.log({ sw, fontOk, title: await page.title(), feil: errs });
await b.close();
