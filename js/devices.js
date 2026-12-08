// Holder styr på trener og puls: tilkobling, gjenoppkobling, siste måleverdier og pulskilde.
import { FtmsTrainer, FTMS_SERVICE } from './ble/ftms.js';
import { HeartRateStrap } from './ble/hr.js';
import { SimTrainer, speedFromPower } from './ble/sim.js';

const now = () => performance.now();

class Devices extends EventTarget {
  constructor() {
    super();
    this.trainer = null;
    this.strap = null;
    this.trainerStatus = 'frakoblet'; // frakoblet | kobler | tilkoblet | gjenoppretter
    this.strapStatus = 'frakoblet';
    this.message = '';
    this.powerLog = []; // [tid, watt]
    this.cadence = null; this.cadenceAt = 0;
    this.speed = null; this.speedAt = 0;
    this.hrTrainer = null; this.hrTrainerAt = 0;
    this.hrStrap = null; this.hrStrapAt = 0;
    this.hrIbd = null; this.hrIbdAt = 0;
    this.trainerConnectedAt = 0;
    this.lastRr = [];
    this.reconnecting = { trainer: false, strap: false };
    this.manualDisconnect = { trainer: false, strap: false };
  }

  emit() { this.dispatchEvent(new Event('status')); }
  setMessage(msg) { this.message = msg; this.emit(); }

  // ---------- Trener ----------

  async connectTrainer({ acceptAll = false, device = null } = {}) {
    this.trainerStatus = 'kobler'; this.setMessage('');
    // Sist brukte trener uten velger (virker når Chrome husker enheten). Feiler det, får neste
    // trykk den vanlige velgeren – den må åpnes direkte fra et klikk, ikke etter en ventetid.
    if (!device && !acceptAll && !this.skipRemembered) {
      const remembered = await this.rememberedTrainer();
      if (remembered) {
        try {
          const t = new FtmsTrainer();
          this._wireTrainer(t);
          await Promise.race([t.connect(remembered), new Promise((_, rej) => setTimeout(() => rej(new Error('tidsavbrudd')), 6000))]);
          this._setTrainer(t);
          return;
        } catch {
          this.skipRemembered = true;
          this.trainerStatus = 'frakoblet';
          this.setMessage(`Fant ikke ${remembered.name} automatisk. Trykk «Koble til» igjen for å velge fra listen.`);
          return;
        }
      }
    }
    try {
      const dev = device || (await FtmsTrainer.request({ acceptAll }));
      const t = new FtmsTrainer();
      this._wireTrainer(t);
      await t.connect(dev);
      this._setTrainer(t);
      try { localStorage.setItem('trakk.trener', dev.name || ''); } catch { /* ignorer */ }
    } catch (e) {
      this.trainerStatus = this.trainer?.connected ? 'tilkoblet' : 'frakoblet';
      if (e.name === 'NotFoundError') this.setMessage('');
      else this.setMessage(e.message || 'Kunne ikke koble til treneren.');
      throw e;
    }
  }

  /** Prøv sist brukte trener uten velger (krever at Chrome husker enheten). */
  async rememberedTrainer() {
    if (!navigator.bluetooth?.getDevices) return null;
    try {
      const list = await navigator.bluetooth.getDevices();
      const name = localStorage.getItem('trakk.trener');
      return list.find((d) => d.name && d.name === name) || null;
    } catch { return null; }
  }

  async useSimulator({ ftp = 250, timeScale = 1 } = {}) {
    const t = new SimTrainer({ ftp, timeScale });
    this._wireTrainer(t);
    await t.connect();
    this._setTrainer(t);
  }

  _setTrainer(t) {
    if (this.trainer && this.trainer !== t) { this.manualDisconnect.trainer = true; this.trainer.disconnect(); }
    this.manualDisconnect.trainer = false;
    this.trainer = t;
    this.trainerStatus = 'tilkoblet';
    this.trainerConnectedAt = now();
    this.emit();
  }

  _wireTrainer(t) {
    t.addEventListener('data', (e) => {
      if (t !== this.trainer && this.trainer) return;
      const d = e.detail;
      const ts = now();
      if (d.power != null) {
        this.powerLog.push([ts, Math.max(0, d.power)]);
        while (this.powerLog.length && ts - this.powerLog[0][0] > 12000) this.powerLog.shift();
      }
      if (d.cadence != null) { this.cadence = d.cadence; this.cadenceAt = ts; }
      if (d.speed != null) { this.speed = d.speed; this.speedAt = ts; }
      if (d.hr > 0) { this.hrIbd = d.hr; this.hrIbdAt = ts; }
      this.dispatchEvent(new CustomEvent('sample', { detail: d }));
    });
    t.addEventListener('hr', (e) => {
      this.hrTrainer = e.detail.hr; this.hrTrainerAt = now();
      if (e.detail.rr?.length) this.lastRr = e.detail.rr;
    });
    t.addEventListener('log', (e) => this.setMessage(e.detail));
    t.addEventListener('disconnected', () => {
      if (t !== this.trainer || this.manualDisconnect.trainer) return;
      this._reconnectLoop('trainer');
    });
  }

  async _reconnectLoop(which) {
    if (this.reconnecting[which]) return;
    this.reconnecting[which] = true;
    const dev = which === 'trainer' ? this.trainer : this.strap;
    if (which === 'trainer') this.trainerStatus = 'gjenoppretter'; else this.strapStatus = 'gjenoppretter';
    this.setMessage(which === 'trainer' ? 'Mistet kontakt med treneren. Kobler til igjen …' : 'Mistet kontakt med pulsbeltet. Kobler til igjen …');
    let delay = 1000;
    for (let attempt = 0; attempt < 40; attempt++) {
      if (this.manualDisconnect[which] || (which === 'trainer' ? this.trainer : this.strap) !== dev) break;
      try {
        await dev.reconnect();
        if (which === 'trainer') { this.trainerStatus = 'tilkoblet'; this.trainerConnectedAt = now(); } else this.strapStatus = 'tilkoblet';
        this.setMessage(which === 'trainer' ? 'Treneren er tilkoblet igjen.' : 'Pulsbeltet er tilkoblet igjen.');
        setTimeout(() => { if (this.message.endsWith('igjen.')) this.setMessage(''); }, 4000);
        this.reconnecting[which] = false;
        return;
      } catch {
        await new Promise((r) => setTimeout(r, delay));
        delay = Math.min(delay * 1.6, 8000);
      }
    }
    this.reconnecting[which] = false;
    if (which === 'trainer') this.trainerStatus = 'frakoblet'; else this.strapStatus = 'frakoblet';
    this.setMessage(which === 'trainer' ? 'Fikk ikke kontakt med treneren igjen. Trykk «Koble til trener».' : 'Fikk ikke kontakt med pulsbeltet igjen.');
  }

  disconnectTrainer() {
    this.manualDisconnect.trainer = true;
    this.trainer?.disconnect();
    this.trainer = null;
    this.trainerStatus = 'frakoblet';
    this.emit();
  }

  // ---------- Pulsbelte ----------

  async connectStrap() {
    this.strapStatus = 'kobler'; this.emit();
    try {
      const dev = await HeartRateStrap.request();
      const s = new HeartRateStrap();
      s.addEventListener('hr', (e) => {
        this.hrStrap = e.detail.hr; this.hrStrapAt = now();
        if (e.detail.rr?.length) this.lastRr = e.detail.rr;
      });
      s.addEventListener('disconnected', () => { if (s === this.strap && !this.manualDisconnect.strap) this._reconnectLoop('strap'); });
      await s.connect(dev);
      if (this.strap) { this.manualDisconnect.strap = true; this.strap.disconnect(); }
      this.manualDisconnect.strap = false;
      this.strap = s;
      this.strapStatus = 'tilkoblet';
      this.emit();
    } catch (e) {
      this.strapStatus = this.strap?.connected ? 'tilkoblet' : 'frakoblet';
      if (e.name !== 'NotFoundError') this.setMessage(e.message || 'Kunne ikke koble til pulsbeltet.');
      else this.emit();
      throw e;
    }
  }

  disconnectStrap() {
    this.manualDisconnect.strap = true;
    this.strap?.disconnect();
    this.strap = null;
    this.strapStatus = 'frakoblet';
    this.emit();
  }

  // ---------- Styring ----------

  async setErg(watts) { if (this.trainer) await this.trainer.setTargetPower(watts); }
  async setFree(grade = 0) { if (this.trainer) await this.trainer.setSimulation(grade); }

  // ---------- Avlesning ----------

  /** Snitteffekt siste n sekunder (null hvis ingen ferske data). */
  power(windowS = 3) {
    const t = now();
    const log = this.powerLog;
    if (!log.length || t - log[log.length - 1][0] > 3500) return null;
    let s = 0, n = 0;
    for (let i = log.length - 1; i >= 0; i--) {
      if (t - log[i][0] > windowS * 1000) break;
      s += log[i][1]; n++;
    }
    return n ? s / n : log[log.length - 1][1];
  }

  /** Puls fra beste kilde: belte > trenerens pulsbro > feltet i Indoor Bike Data. */
  heartRate() {
    const t = now();
    if (this.hrStrap && t - this.hrStrapAt < 5000) return { hr: this.hrStrap, source: 'belte' };
    if (this.hrTrainer && t - this.hrTrainerAt < 5000) return { hr: this.hrTrainer, source: 'trener' };
    if (this.hrIbd && t - this.hrIbdAt < 5000) return { hr: this.hrIbd, source: 'trener' };
    return { hr: null, source: null };
  }

  cadenceNow() { return this.cadence != null && now() - this.cadenceAt < 3500 ? this.cadence : null; }

  speedNow() {
    if (this.speed != null && now() - this.speedAt < 3500) return this.speed;
    const p = this.power(3);
    return p == null ? null : speedFromPower(p);
  }

  /** Treneren er koblet, men ingen puls etter 12 s: foreslå pulsbelte. */
  hrMissing() {
    if (this.trainerStatus !== 'tilkoblet' || this.strap) return false;
    if (now() - this.trainerConnectedAt < 12000) return false;
    return this.heartRate().hr == null;
  }

  get trainerName() { return this.trainer?.name || ''; }
  get isSim() { return this.trainer?.kind === 'sim'; }
}

export const devices = new Devices();
export { FTMS_SERVICE };
