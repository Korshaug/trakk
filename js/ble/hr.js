// Pulsmåler (Heart Rate Service 0x180D, Heart Rate Measurement 0x2A37).

/** Tolk en pulsmåling. RR-intervaller i millisekunder (brukes senere til HRV). */
export function parseHeartRate(dv) {
  const flags = dv.getUint8(0);
  let o = 1;
  let hr;
  if (flags & 0x01) { hr = dv.getUint16(o, true); o += 2; } else { hr = dv.getUint8(o); o += 1; }
  const contact = (flags & 0x06) === 0x06 ? true : (flags & 0x06) === 0x04 ? false : null;
  if (flags & 0x08) o += 2; // energi
  const rr = [];
  if (flags & 0x10) {
    while (o + 1 < dv.byteLength) { rr.push(Math.round((dv.getUint16(o, true) / 1024) * 1000)); o += 2; }
  }
  return { hr, contact, rr };
}

export class HeartRateStrap extends EventTarget {
  constructor() {
    super();
    this.device = null;
    this.kind = 'belte';
    this._onDisconnect = () => this.dispatchEvent(new Event('disconnected'));
  }

  get name() { return this.device?.name || 'Pulsbelte'; }
  get connected() { return !!this.device?.gatt?.connected; }

  static async request() {
    if (!navigator.bluetooth) throw new Error('Denne nettleseren har ikke Web Bluetooth. Bruk Chrome på Macen.');
    return navigator.bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }], optionalServices: ['battery_service'] });
  }

  async connect(device) {
    this.device = device;
    device.removeEventListener('gattserverdisconnected', this._onDisconnect);
    device.addEventListener('gattserverdisconnected', this._onDisconnect);
    const server = await device.gatt.connect();
    const svc = await server.getPrimaryService('heart_rate');
    const ch = await svc.getCharacteristic('heart_rate_measurement');
    ch.addEventListener('characteristicvaluechanged', (e) => {
      const d = parseHeartRate(e.target.value);
      if (d.hr > 0) this.dispatchEvent(new CustomEvent('hr', { detail: d }));
    });
    await ch.startNotifications();
  }

  async reconnect() { if (this.device) await this.connect(this.device); }

  disconnect() {
    if (this.device) this.device.removeEventListener('gattserverdisconnected', this._onDisconnect);
    try { this.device?.gatt?.disconnect(); } catch { /* ignorer */ }
    this.device = null;
  }
}
