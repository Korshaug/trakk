// Oppstart, ruting og toppfeltet.
import { app, toast, navigate } from './app.js';
import { devices } from './devices.js';
import { initCites, icon, esc } from './ui/dom.js';
import { renderHome } from './ui/views/home.js';
import { renderLibrary } from './ui/views/library.js';
import { renderPlan, renderWizard, renderStagnation } from './ui/views/plan.js';
import { renderHistory } from './ui/views/history.js';
import { renderSummary } from './ui/views/summary.js';
import { renderSettings } from './ui/views/settings.js';
import { renderForm } from './ui/views/form.js';
import { icu } from './garmin/icu.js';
import { autoSynk } from './garmin/data.js';
import { oppdaterPlan } from './plan/dynamisk.js';
import { isRiding, interruptedRide, saveInterrupted } from './ride.js';
import { kv } from './store.js';
import { setSound } from './ui/audio.js';

const routes = [
  [/^#?\/?$|^#\/hjem$/, (r) => renderHome(r), 'hjem', 'I dag'],
  [/^#\/okter$/, (r) => renderLibrary(r), 'okter', 'Økter'],
  [/^#\/plan$/, (r) => renderPlan(r), 'plan', 'Plan'],
  [/^#\/plan\/assistent$/, (r) => renderWizard(r), 'plan', 'Assistenten'],
  [/^#\/plan\/stagnasjon$/, (r) => renderStagnation(r), 'plan', 'Hvorfor står jeg stille?'],
  [/^#\/form$/, (r) => renderForm(r), 'form', 'Form'],
  [/^#\/historikk$/, (r) => renderHistory(r), 'historikk', 'Historikk'],
  [/^#\/okt\/([\w-]+)$/, (r, m) => renderSummary(r, { id: m[1] }), 'historikk', 'Økt'],
  [/^#\/innstillinger$/, (r) => renderSettings(r), 'innstillinger', 'Innstillinger'],
];

let cleanup = null;
let firstRender = true;

async function route() {
  if (isRiding()) return;
  const hash = location.hash || '#/hjem';
  const hit = routes.find(([re]) => re.test(hash)) || routes[0];
  const m = hash.match(hit[0]);
  try { cleanup?.(); } catch { /* ignorer */ }
  cleanup = null;
  const main = document.getElementById('view');
  const box = document.createElement('div');
  main.replaceChildren(box);
  document.title = `${hit[3]} · Tråkk`;
  for (const a of document.querySelectorAll('.nav a')) {
    if (a.dataset.nav === hit[2]) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  try {
    const c = await hit[1](box, m);
    if (typeof c === 'function') cleanup = c;
  } catch (err) {
    console.error(err);
    box.innerHTML = `<div class="empty"><h3>Noe gikk galt</h3><p class="prose">${esc(err.message)}</p><a class="btn quiet" href="#/hjem">Til forsiden</a></div>`;
  }
  if (!firstRender) { window.scrollTo({ top: 0 }); main.focus({ preventScroll: true }); }
  firstRender = false;
}

function renderChips() {
  const el = document.getElementById('dev-chips');
  const t = devices.trainerStatus;
  const p = devices.power(3);
  const hr = devices.heartRate();
  el.innerHTML = `
    <button class="chip" data-chip="trainer" data-state="${t}" title="${t === 'tilkoblet' ? esc(devices.trainerName) : 'Koble til treneren'}">
      <span class="state" aria-hidden="true"></span>${icon('lightning', { size: 16 })}<span class="txt">${t === 'tilkoblet' ? 'Trener' : t === 'frakoblet' ? 'Koble til trener' : 'Kobler …'}</span>${t === 'tilkoblet' ? `<span class="val num">${p == null ? '–' : Math.round(p)}</span>` : ''}
    </button>
    <button class="chip" data-chip="hr" data-state="${hr.hr ? 'tilkoblet' : devices.strapStatus}" title="Puls">
      <span class="state" aria-hidden="true"></span>${icon('heartbeat', { size: 16 })}<span class="val num">${hr.hr || '–'}</span>
    </button>`;
}

async function onChip(e) {
  const c = e.target.closest('[data-chip]');
  if (!c) return;
  if (c.dataset.chip === 'trainer' && devices.trainerStatus === 'frakoblet') {
    try { await devices.connectTrainer({ acceptAll: e.altKey }); } catch { /* vist som melding */ }
  } else if (c.dataset.chip === 'hr' && !devices.heartRate().hr && !devices.strap && devices.trainerStatus !== 'tilkoblet') {
    try { await devices.connectStrap(); } catch { /* vist som melding */ }
  } else navigate('#/hjem');
}

async function showInterrupted() {
  const snap = await interruptedRide();
  if (!snap) return;
  const b = document.getElementById('banner');
  const mins = Math.round(snap.samples.length / 60);
  b.innerHTML = `${icon('warning', { size: 20 })}<span class="grow">«${esc(snap.workout.name)}» ble avbrutt etter ${mins} min. Vil du lagre det som ble tatt opp?</span>
    <button class="btn sm" id="int-save">Lagre</button><button class="btn sm quiet" id="int-drop">Forkast</button>`;
  b.hidden = false;
  b.onclick = async (e) => {
    if (e.target.closest('#int-save')) { b.hidden = true; await saveInterrupted(snap); }
    if (e.target.closest('#int-drop')) { b.hidden = true; await kv.del('aktiv-okt'); toast('Forkastet.'); }
  };
}

async function start() {
  const qs = new URLSearchParams(location.search);
  if (qs.has('hastighet')) app.timeScale = Math.max(1, Math.min(60, +qs.get('hastighet') || 1));
  await app.load();
  await icu.load();
  // Den dynamiske planen: juster dagens og de neste øktene før første visning.
  await oppdaterPlan().catch((err) => console.warn('Kunne ikke tilpasse planen:', err));
  setSound(app.settings.lyd);
  initCites(document.getElementById('dlg-cite'));
  document.getElementById('dev-chips').addEventListener('click', onChip);
  let lastDevMsg = '';
  devices.addEventListener('status', () => {
    renderChips();
    if (devices.message !== lastDevMsg) {
      lastDevMsg = devices.message;
      if (devices.message && !isRiding()) toast(devices.message, /igjen\.$|tilkoblet/.test(devices.message) ? 'ok' : 'warn', 6000);
    }
  });
  renderChips();
  setInterval(renderChips, 1000);
  if (qs.has('sim')) await devices.useSimulator({ ftp: app.profile.ftp, timeScale: app.timeScale });
  window.addEventListener('hashchange', route);
  await route();
  showInterrupted();
  autoSynk();
  window.addEventListener('icu-synk', () => { oppdaterPlan().catch(() => {}); });
  // Hent nye Garmin-data og tilpass planen når appen har ligget i bakgrunnen en stund (ny dag, ny dagsform).
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !isRiding()) { autoSynk(); oppdaterPlan().catch(() => {}); } });
  // Lagre en uferdig økt hvis fanen lukkes midt i.
  window.addEventListener('beforeunload', (e) => { if (isRiding()) { e.preventDefault(); e.returnValue = ''; } });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
}

start().catch((err) => {
  console.error(err);
  document.getElementById('view').innerHTML = `<div class="empty"><h3>Appen kunne ikke starte</h3><p class="prose">${esc(err.message)}</p></div>`;
});
