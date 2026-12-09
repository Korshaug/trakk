// Felles tilstand for appen og lagring av den.
import { kv, rides, workouts } from './store.js';
import { initialLevels } from './plan/progress.js';
import { getFolder, folderPermission } from './files/folder.js';
import { icon, esc } from './ui/dom.js';

/** Versjonen som vises i Innstillinger. Øk sammen med CACHE i sw.js. */
export const VERSJON = '0.2';

export const DEFAULT_SETTINGS = {
  lyd: true,
  autoPause: true,
  wattSnitt: 3,
  visning: 'tall', // 'tall' | 'landskap'
  simulator: false,
  ukemaal: 180, // minutter når planen ikke har økter den uka
};

export const app = {
  profile: { ftp: 200, ftpDato: null, ftpKilde: null, vekt: null, makspuls: null },
  settings: { ...DEFAULT_SETTINGS },
  levels: initialLevels('noe'),
  funScores: {},
  levelHistory: [],
  ftpHistory: [],
  plan: null,
  rides: [],
  imported: [],
  folder: null,
  folderPerm: 'none',
  timeScale: 1,

  async load() {
    const [profile, settings, levels, funScores, levelHistory, ftpHistory, plan] = await Promise.all([
      kv.get('profil'), kv.get('innstillinger'), kv.get('nivaa'), kv.get('goy'), kv.get('nivaahistorikk'), kv.get('ftphistorikk'), kv.get('plan'),
    ]);
    if (profile) this.profile = { ...this.profile, ...profile };
    if (settings) this.settings = { ...DEFAULT_SETTINGS, ...settings };
    if (levels) this.levels = levels;
    this.funScores = funScores || {};
    this.levelHistory = levelHistory || [];
    this.ftpHistory = ftpHistory || [];
    this.plan = plan || null;
    await this.refreshRides();
    this.imported = await workouts.list();
    this.folder = await getFolder();
    this.folderPerm = await folderPermission(this.folder);
  },

  async refreshRides() { this.rides = await rides.list(); },
  saveProfile() { return kv.set('profil', this.profile); },
  saveSettings() { return kv.set('innstillinger', this.settings); },
  savePlan() { return kv.set('plan', this.plan); },
  async saveLevels() {
    this.levelHistory.push({ t: Date.now(), levels: { ...this.levels } });
    if (this.levelHistory.length > 400) this.levelHistory.shift();
    await kv.set('nivaa', this.levels);
    await kv.set('nivaahistorikk', this.levelHistory);
  },
  saveFun() { return kv.set('goy', this.funScores); },

  async setFtp(ftp, kilde) {
    this.profile.ftp = Math.round(ftp);
    this.profile.ftpDato = Date.now();
    this.profile.ftpKilde = kilde;
    this.ftpHistory.push({ t: Date.now(), ftp: Math.round(ftp), kilde });
    await this.saveProfile();
    await kv.set('ftphistorikk', this.ftpHistory);
  },
};

// ---------- små UI-tjenester ----------

let toastRoot = null;
export function toast(msg, kind = 'ok', ms = 5000) {
  toastRoot = toastRoot || document.getElementById('toasts');
  const ico = kind === 'ok' ? 'check-circle' : kind === 'warn' ? 'warning' : kind === 'bad' ? 'warning-circle' : 'info';
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `${icon(ico, { size: 20 })}<div>${esc(msg)}</div>`;
  toastRoot.appendChild(el);
  setTimeout(() => { el.classList.add('leaving'); setTimeout(() => el.remove(), 260); }, ms);
}

/** Bekreftelsesdialog. Returnerer true/false. */
export function confirmDialog({ title, body = '', ok = 'OK', cancel = 'Avbryt', danger = false }) {
  const dlg = document.getElementById('dlg');
  dlg.innerHTML = `
    <form method="dialog">
      <div class="dlg-body"><h2 class="h-sec">${esc(title)}</h2>${body ? `<p class="prose">${esc(body)}</p>` : ''}</div>
      <div class="dlg-foot">
        <button class="btn quiet sm" value="nei">${esc(cancel)}</button>
        <button class="btn sm ${danger ? 'danger' : 'primary'}" value="ja" autofocus>${esc(ok)}</button>
      </div>
    </form>`;
  dlg.showModal();
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ja'), { once: true });
  });
}

export function navigate(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
