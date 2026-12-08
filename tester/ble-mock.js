// Etterligner en JetBlack-trener (FTMS + pulsbro) og et pulsbelte for Web Bluetooth.
// Lastes inn i siden før appen starter (Playwright addInitScript).
(() => {
  const ALIAS = { heart_rate: 0x180d, heart_rate_measurement: 0x2a37, battery_service: 0x180f, device_information: 0x180a };
  const id = (u) => (typeof u === 'number' ? u : ALIAS[u] ?? parseInt(String(u).slice(4, 8), 16));
  const log = (window.__bleLog = []);
  const state = (window.__trainer = { mode: 'sim', target: 0, grade: 0, failAbove: window.__failAbove || 99999, power: 0, hr: 95, controlGranted: false, connects: 0, dropped: false });

  class Char extends EventTarget {
    constructor(uuid) { super(); this.uuid = uuid; this.value = null; this.notifying = false; }
    async startNotifications() { this.notifying = true; return this; }
    async readValue() {
      if (this.uuid === 0x2ad8) return new DataView(new Uint8Array([0, 0, 0x08, 0x07, 1, 0]).buffer); // 0–1800 W
      throw new DOMException('Ikke lesbar', 'NotSupportedError');
    }
    async writeValueWithResponse(data) {
      const b = new Uint8Array(data.buffer ? data.buffer.slice(data.byteOffset || 0, (data.byteOffset || 0) + data.byteLength) : data);
      log.push({ t: performance.now(), bytes: [...b] });
      const op = b[0];
      let result = 0x01;
      if (op === 0x00) state.controlGranted = true;
      else if (!state.controlGranted) result = 0x05;
      else if (op === 0x05) { state.mode = 'erg'; state.target = b[1] | (b[2] << 8); }
      else if (op === 0x11) { state.mode = 'sim'; state.grade = new DataView(b.buffer).getInt16(3, true) / 100; }
      setTimeout(() => this.emit(new Uint8Array([0x80, op, result])), 15);
    }
    emit(arr) { if (!this.notifying) return; this.value = new DataView(arr.buffer); this.dispatchEvent(new Event('characteristicvaluechanged')); }
  }

  function makeDevice(name, kind) {
    const chars = {};
    const services = {};
    const add = (svc, ...cs) => { services[svc] = { uuid: svc, getCharacteristic: async (u) => { const c = chars[id(u)]; if (!c || !cs.includes(id(u))) throw new DOMException('Ingen slik karakteristikk', 'NotFoundError'); return c; } }; for (const c of cs) chars[c] = chars[c] || new Char(c); };
    if (kind === 'trainer') { add(0x1826, 0x2ad2, 0x2ad9, 0x2ad8, 0x2acc); add(0x180d, 0x2a37); }
    else add(0x180d, 0x2a37);
    const dev = new EventTarget();
    dev.name = name; dev.id = name.replace(/\s/g, '');
    dev.gatt = {
      connected: false, device: dev,
      async connect() { await new Promise((r) => setTimeout(r, 30)); this.connected = true; state.connects++; state.controlGranted = false; return this; },
      disconnect() { this.connected = false; },
      async getPrimaryService(u) { if (!this.connected) throw new DOMException('Ikke koblet', 'NetworkError'); const s = services[id(u)]; if (!s) throw new DOMException('Ingen slik tjeneste', 'NotFoundError'); return s; },
    };
    dev.__chars = chars;
    return dev;
  }

  const trainer = makeDevice('Victory Smart 1234', 'trainer');
  const strap = makeDevice('HRM-Pro:555', 'strap');
  window.__drop = () => { trainer.gatt.connected = false; trainer.dispatchEvent(new Event('gattserverdisconnected')); };

  // 4 Hz data fra treneren
  setInterval(() => {
    if (!trainer.gatt.connected) return;
    const tgt = state.mode === 'erg' ? state.target : 150 + state.grade * 15;
    const failing = state.mode === 'erg' && state.target > state.failAbove;
    const want = failing ? tgt * 0.45 : tgt;
    state.power += (want - state.power) * 0.5;
    const p = Math.max(0, Math.round(state.power + (Math.random() - 0.5) * 6));
    const cad = failing ? 40 : 88;
    const kmh = Math.cbrt(p / 0.0045) * 0.9;
    const buf = new DataView(new ArrayBuffer(8));
    buf.setUint16(0, (1 << 2) | (1 << 6), true);
    buf.setUint16(2, Math.round(kmh * 100), true);
    buf.setUint16(4, cad * 2, true);
    buf.setInt16(6, p, true);
    trainer.__chars[0x2ad2].emit(new Uint8Array(buf.buffer));
    state.hr += (60 + p * 0.38 - state.hr) * 0.02;
    if (!window.__noTrainerHr) trainer.__chars[0x2a37].emit(new Uint8Array([0x00, Math.round(state.hr)]));
    if (strap.gatt.connected) strap.__chars[0x2a37].emit(new Uint8Array([0x10, Math.round(state.hr) + 1, 0x00, 0x04]));
  }, 250);

  const bluetooth = {
    async requestDevice(opts) {
      const wantsHr = JSON.stringify(opts).includes('heart_rate') && !JSON.stringify(opts.filters || []).includes('6182');
      const dev = opts.acceptAllDevices ? trainer : wantsHr ? strap : trainer;
      log.push({ t: performance.now(), request: dev.name });
      return dev;
    },
    async getDevices() { return [trainer]; },
    async getAvailability() { return true; },
  };
  Object.defineProperty(Navigator.prototype, 'bluetooth', { get: () => bluetooth, configurable: true });
})();
