// Fitness Machine Service (FTMS) over Web Bluetooth.
// Tjeneste 0x1826, Indoor Bike Data 0x2AD2, Control Point 0x2AD9.
import { parseHeartRate } from './hr.js';

export const FTMS_SERVICE = 0x1826;
export const INDOOR_BIKE_DATA = 0x2ad2;
export const CONTROL_POINT = 0x2ad9;
export const MACHINE_STATUS = 0x2ada;
export const MACHINE_FEATURE = 0x2acc;
export const POWER_RANGE = 0x2ad8;
export const HR_SERVICE = 0x180d;
export const HR_MEASUREMENT = 0x2a37;

export const OP = {
  REQUEST_CONTROL: 0x00,
  RESET: 0x01,
  SET_TARGET_POWER: 0x05,
  START_RESUME: 0x07,
  STOP_PAUSE: 0x08,
  SET_SIMULATION: 0x11,
  RESPONSE: 0x80,
};

const RESULT_TEXT = {
  0x01: 'ok',
  0x02: 'ikke støttet',
  0x03: 'ugyldig verdi',
  0x04: 'feilet',
  0x05: 'kontroll ikke gitt',
};

/**
 * Tolk Indoor Bike Data (0x2AD2). Returnerer bare feltene som finnes i pakken.
 * Merk: bit 0 «More Data» er invertert – 0 betyr at øyeblikksfart ER med.
 */
export function parseIndoorBikeData(dv) {
  let o = 0;
  const flags = dv.getUint16(o, true); o += 2;
  const out = {};
  const has = (bit) => (flags & (1 << bit)) !== 0;
  if (!has(0)) { out.speed = dv.getUint16(o, true) / 100; o += 2; } // km/t
  if (has(1)) { out.avgSpeed = dv.getUint16(o, true) / 100; o += 2; }
  if (has(2)) { out.cadence = dv.getUint16(o, true) / 2; o += 2; }
  if (has(3)) { out.avgCadence = dv.getUint16(o, true) / 2; o += 2; }
  if (has(4)) { out.distance = dv.getUint16(o, true) | (dv.getUint8(o + 2) << 16); o += 3; }
  if (has(5)) { out.resistance = dv.getInt16(o, true); o += 2; }
  if (has(6)) { out.power = dv.getInt16(o, true); o += 2; }
  if (has(7)) { out.avgPower = dv.getInt16(o, true); o += 2; }
  if (has(8)) { out.energy = dv.getUint16(o, true); o += 5; }
  if (has(9)) { out.hr = dv.getUint8(o); o += 1; }
  if (has(10)) { o += 1; }
  if (has(11)) { out.elapsed = dv.getUint16(o, true); o += 2; }
  if (has(12)) { out.remaining = dv.getUint16(o, true); o += 2; }
  return out;
}

export function encodeTargetPower(watts) {
  const w = Math.max(0, Math.min(32767, Math.round(watts)));
  return new Uint8Array([OP.SET_TARGET_POWER, w & 0xff, (w >> 8) & 0xff]);
}

/** Simuleringsmodus: vind (m/s), stigning (%), rullemotstand (Crr), luftmotstand (Cw kg/m). */
export function encodeSimulation({ wind = 0, grade = 0, crr = 0.004, cw = 0.51 } = {}) {
  const b = new Uint8Array(7);
  const dv = new DataView(b.buffer);
  b[0] = OP.SET_SIMULATION;
  dv.setInt16(1, Math.round(wind * 1000), true);
  dv.setInt16(3, Math.round(grade * 100), true);
  b[5] = Math.max(0, Math.min(255, Math.round(crr * 10000)));
  b[6] = Math.max(0, Math.min(255, Math.round(cw * 100)));
  return b;
}

/**
 * Smart-trener via FTMS. Sender hendelsene:
 *  'data'         detail: { power, cadence, speed, hr, ... }
 *  'hr'           detail: { hr, rr } – fra trenerens pulsbro (0x180D på samme enhet)
 *  'disconnected'
 *  'log'          detail: tekst
 */
export class FtmsTrainer extends EventTarget {
  constructor() {
    super();
    this.device = null;
    this.server = null;
    this.cp = null;
    this.pending = new Map();
    this.queue = Promise.resolve();
    this.hasTrainerHr = false;
    this.powerRange = null;
    this.mode = null; // { kind: 'erg', watts } | { kind: 'sim', grade }
    this.lastSentWatts = null;
    this.kind = 'ftms';
    this._onDisconnect = () => this.dispatchEvent(new Event('disconnected'));
  }

  get name() { return this.device?.name || 'Smart-trener'; }
  get connected() { return !!this.device?.gatt?.connected; }

  static async request({ acceptAll = false } = {}) {
    if (!navigator.bluetooth) throw new Error('Denne nettleseren har ikke Web Bluetooth. Bruk Chrome på Macen.');
    const optionalServices = [FTMS_SERVICE, HR_SERVICE, 'battery_service', 'device_information'];
    return navigator.bluetooth.requestDevice(
      acceptAll ? { acceptAllDevices: true, optionalServices } : { filters: [{ services: [FTMS_SERVICE] }], optionalServices },
    );
  }

  async connect(device) {
    if (this.device && this.device !== device) this.device.removeEventListener('gattserverdisconnected', this._onDisconnect);
    this.device = device;
    device.removeEventListener('gattserverdisconnected', this._onDisconnect);
    device.addEventListener('gattserverdisconnected', this._onDisconnect);
    this.server = await device.gatt.connect();
    const svc = await this.server.getPrimaryService(FTMS_SERVICE).catch(() => {
      throw new Error(`«${this.name}» har ikke FTMS-tjenesten. Velg treneren (ikke Zwift Cog eller klokka) i listen.`);
    });

    const data = await svc.getCharacteristic(INDOOR_BIKE_DATA);
    data.addEventListener('characteristicvaluechanged', (e) => {
      try {
        const d = parseIndoorBikeData(e.target.value);
        this.dispatchEvent(new CustomEvent('data', { detail: d }));
      } catch (err) { this.log('Kunne ikke lese data fra treneren: ' + err.message); }
    });
    await data.startNotifications();

    this.cp = await svc.getCharacteristic(CONTROL_POINT);
    this.cp.addEventListener('characteristicvaluechanged', (e) => this._onResponse(e.target.value));
    await this.cp.startNotifications();

    try {
      const pr = await svc.getCharacteristic(POWER_RANGE);
      const v = await pr.readValue();
      this.powerRange = { min: v.getInt16(0, true), max: v.getInt16(2, true), step: v.getUint16(4, true) };
    } catch { this.powerRange = null; }

    try {
      const st = await svc.getCharacteristic(MACHINE_STATUS);
      st.addEventListener('characteristicvaluechanged', (e) => {
        const code = e.target.value.getUint8(0);
        if (code === 0xff) { // kontroll tatt av en annen app
          this.log('Treneren meldte at kontrollen ble tatt av en annen app. Ber om kontroll på nytt.');
          this.requestControl().then(() => this._reapplyMode()).catch(() => {});
        }
      });
      await st.startNotifications();
    } catch { /* valgfri */ }

    // Pulsbroen i treneren: samme enhet, standard pulstjeneste.
    this.hasTrainerHr = false;
    try {
      const hrs = await this.server.getPrimaryService(HR_SERVICE);
      const hrc = await hrs.getCharacteristic(HR_MEASUREMENT);
      hrc.addEventListener('characteristicvaluechanged', (e) => {
        const d = parseHeartRate(e.target.value);
        if (d.hr > 0) this.dispatchEvent(new CustomEvent('hr', { detail: d }));
      });
      await hrc.startNotifications();
      this.hasTrainerHr = true;
    } catch { this.hasTrainerHr = false; }

    await this.requestControl().catch((e) => this.log('Fikk ikke kontroll over treneren: ' + e.message));
    await this.send(new Uint8Array([OP.START_RESUME])).catch(() => {});
    await this._reapplyMode();
  }

  log(msg) { this.dispatchEvent(new CustomEvent('log', { detail: msg })); }

  _onResponse(dv) {
    if (dv.byteLength < 3 || dv.getUint8(0) !== OP.RESPONSE) return;
    const op = dv.getUint8(1);
    const result = dv.getUint8(2);
    const p = this.pending.get(op);
    if (p) { this.pending.delete(op); clearTimeout(p.timer); p.resolve(result); }
  }

  /** Skriv til kontrollpunktet og vent på svar. Skriv går i kø – FTMS tåler bare én om gangen. */
  send(bytes) {
    const run = async () => {
      if (!this.cp) throw new Error('Ikke koblet til');
      const op = bytes[0];
      const answer = new Promise((resolve, reject) => {
        const timer = setTimeout(() => { this.pending.delete(op); reject(new Error('Treneren svarte ikke')); }, 4000);
        this.pending.set(op, { resolve, timer });
      });
      if (this.cp.writeValueWithResponse) await this.cp.writeValueWithResponse(bytes);
      else await this.cp.writeValue(bytes);
      const result = await answer;
      if (result === 0x05 && op !== OP.REQUEST_CONTROL) {
        await this._raw(new Uint8Array([OP.REQUEST_CONTROL]));
        return this._raw(bytes);
      }
      if (result !== 0x01) throw new Error(`Treneren avviste kommandoen (${RESULT_TEXT[result] || result})`);
      return result;
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }

  async _raw(bytes) {
    const op = bytes[0];
    const answer = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(op); reject(new Error('Treneren svarte ikke')); }, 4000);
      this.pending.set(op, { resolve, timer });
    });
    if (this.cp.writeValueWithResponse) await this.cp.writeValueWithResponse(bytes);
    else await this.cp.writeValue(bytes);
    return answer;
  }

  requestControl() { return this.send(new Uint8Array([OP.REQUEST_CONTROL])); }

  /** ERG: treneren holder effekten uansett kadens. */
  async setTargetPower(watts) {
    let w = Math.round(watts);
    if (this.powerRange && this.powerRange.max > 0) w = Math.max(this.powerRange.min || 0, Math.min(this.powerRange.max, w));
    this.mode = { kind: 'erg', watts: w };
    if (!this.connected) return;
    if (this.lastSentWatts === w) return;
    this.lastSentWatts = w;
    try { await this.send(encodeTargetPower(w)); } catch (e) { this.lastSentWatts = null; this.log(e.message); }
  }

  /** Fri tråkking / sprint: simuleringsmodus med flat vei (eller gitt stigning). */
  async setSimulation(grade = 0) {
    this.mode = { kind: 'sim', grade };
    this.lastSentWatts = null;
    if (!this.connected) return;
    try { await this.send(encodeSimulation({ grade })); } catch (e) { this.log(e.message); }
  }

  async _reapplyMode() {
    this.lastSentWatts = null;
    if (!this.mode) return;
    if (this.mode.kind === 'erg') await this.setTargetPower(this.mode.watts);
    else await this.setSimulation(this.mode.grade);
  }

  /** Koble til på nytt etter brudd (samme enhet, ingen velger). */
  async reconnect() {
    if (!this.device) throw new Error('Ingen enhet');
    await this.connect(this.device);
  }

  disconnect() {
    if (this.device) this.device.removeEventListener('gattserverdisconnected', this._onDisconnect);
    try { this.device?.gatt?.disconnect(); } catch { /* ignorer */ }
    this.device = null;
    this.cp = null;
  }
}
