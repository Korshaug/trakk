// Skriver aktivitetsfiler i Garmin FIT-format (protokoll 2.0, little endian).
// Kun meldingene en innendørsøkt trenger: file_id, file_creator, event,
// record, lap, session og activity.

const FIT_EPOCH_S = 631065600; // 1989-12-31T00:00:00Z i Unix-sekunder

export const toFitTime = (ms) => Math.round(ms / 1000) - FIT_EPOCH_S;

const T = {
  enum: { id: 0x00, size: 1, inv: 0xff },
  uint8: { id: 0x02, size: 1, inv: 0xff },
  sint16: { id: 0x83, size: 2, inv: 0x7fff },
  uint16: { id: 0x84, size: 2, inv: 0xffff },
  uint32: { id: 0x86, size: 4, inv: 0xffffffff },
  uint32z: { id: 0x8c, size: 4, inv: 0 },
};

const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401,
  0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
];

export function crc16(bytes, start = 0, end = bytes.length, crc = 0) {
  for (let i = start; i < end; i++) {
    const byte = bytes[i];
    let tmp = CRC_TABLE[crc & 0xf];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[byte & 0xf];
    tmp = CRC_TABLE[crc & 0xf];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[(byte >> 4) & 0xf];
  }
  return crc;
}

class ByteWriter {
  constructor() { this.buf = new Uint8Array(1 << 16); this.len = 0; }
  ensure(n) {
    if (this.len + n <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < this.len + n) cap *= 2;
    const nb = new Uint8Array(cap); nb.set(this.buf.subarray(0, this.len)); this.buf = nb;
  }
  u8(v) { this.ensure(1); this.buf[this.len++] = v & 0xff; }
  u16(v) { this.ensure(2); this.buf[this.len++] = v & 0xff; this.buf[this.len++] = (v >>> 8) & 0xff; }
  u32(v) { this.ensure(4); for (let i = 0; i < 4; i++) this.buf[this.len++] = (v >>> (8 * i)) & 0xff; }
  bytes() { return this.buf.subarray(0, this.len); }
}

// Definisjon av meldinger: [feltnummer, type]
const MSG = {
  file_id: { num: 0, fields: [[0, 'enum'], [1, 'uint16'], [2, 'uint16'], [3, 'uint32z'], [4, 'uint32']] },
  file_creator: { num: 49, fields: [[0, 'uint16']] },
  event: { num: 21, fields: [[253, 'uint32'], [0, 'enum'], [1, 'enum'], [4, 'uint8']] },
  record: { num: 20, fields: [[253, 'uint32'], [7, 'uint16'], [3, 'uint8'], [4, 'uint8'], [6, 'uint16'], [5, 'uint32'], [2, 'uint16'], [9, 'sint16']] },
  lap: {
    num: 19,
    fields: [
      [254, 'uint16'], [253, 'uint32'], [0, 'enum'], [1, 'enum'], [2, 'uint32'], [7, 'uint32'], [8, 'uint32'],
      [9, 'uint32'], [11, 'uint16'], [13, 'uint16'], [14, 'uint16'], [15, 'uint8'], [16, 'uint8'], [17, 'uint8'],
      [18, 'uint8'], [19, 'uint16'], [20, 'uint16'], [24, 'enum'], [25, 'enum'], [39, 'enum'], [33, 'uint16'], [41, 'uint32'],
    ],
  },
  session: {
    num: 18,
    fields: [
      [254, 'uint16'], [253, 'uint32'], [0, 'enum'], [1, 'enum'], [2, 'uint32'], [5, 'enum'], [6, 'enum'], [7, 'uint32'],
      [8, 'uint32'], [9, 'uint32'], [11, 'uint16'], [14, 'uint16'], [15, 'uint16'], [16, 'uint8'], [17, 'uint8'],
      [18, 'uint8'], [19, 'uint8'], [20, 'uint16'], [21, 'uint16'], [25, 'uint16'], [26, 'uint16'], [28, 'enum'],
      [34, 'uint16'], [35, 'uint16'], [36, 'uint16'], [45, 'uint16'], [48, 'uint32'], [22, 'uint16'],
    ],
  },
  activity: { num: 34, fields: [[253, 'uint32'], [0, 'uint32'], [1, 'uint16'], [2, 'enum'], [3, 'enum'], [4, 'enum'], [5, 'uint32']] },
};

const LOCAL = { file_id: 0, file_creator: 1, event: 2, record: 3, lap: 4, session: 5, activity: 6 };

class FitEncoder {
  constructor() { this.w = new ByteWriter(); this.defined = new Set(); }

  define(name) {
    const m = MSG[name];
    const w = this.w;
    w.u8(0x40 | LOCAL[name]);
    w.u8(0); // reservert
    w.u8(0); // little endian
    w.u16(m.num);
    w.u8(m.fields.length);
    for (const [fnum, type] of m.fields) { w.u8(fnum); w.u8(T[type].size); w.u8(T[type].id); }
    this.defined.add(name);
  }

  /** values: objekt { feltnummer: verdi }. Manglende verdier skrives som «ugyldig». */
  write(name, values) {
    if (!this.defined.has(name)) this.define(name);
    const w = this.w;
    w.u8(LOCAL[name]);
    for (const [fnum, type] of MSG[name].fields) {
      const t = T[type];
      let v = values[fnum];
      if (v == null || !Number.isFinite(v)) v = t.inv;
      else {
        v = Math.round(v);
        if (type === 'sint16') v = Math.max(-32767, Math.min(32766, v)) & 0xffff;
        else v = Math.max(0, Math.min(t.inv - 1, v));
        if (type === 'uint32z' && v === 0) v = 1;
      }
      if (t.size === 1) w.u8(v); else if (t.size === 2) w.u16(v); else w.u32(v);
    }
  }

  finish() {
    const data = this.w.bytes();
    const out = new Uint8Array(14 + data.length + 2);
    const dv = new DataView(out.buffer);
    out[0] = 14;
    out[1] = 0x20; // protokoll 2.0
    dv.setUint16(2, 2132, true); // profilversjon 21.32
    dv.setUint32(4, data.length, true);
    out[8] = 0x2e; out[9] = 0x46; out[10] = 0x49; out[11] = 0x54; // ".FIT"
    dv.setUint16(12, crc16(out, 0, 12), true);
    out.set(data, 14);
    dv.setUint16(14 + data.length, crc16(out, 0, 14 + data.length), true);
    return out;
  }
}

const SPORT_CYCLING = 2;
const SUB_INDOOR = 6;
const SUB_VIRTUAL = 58; // virtual_activity: rute i SIM-modus

/**
 * Lag en FIT-aktivitet.
 * ride = {
 *   startedAt: ms, endedAt: ms,
 *   samples: [{ t: ms, power, hr, cad, speed (m/s), dist (m) }],   // 1 Hz, kun når klokka går
 *   pauses: [{ start: ms, end: ms }],
 *   laps: [{ start: ms, end: ms }],
 *   ftp, serial
 * }
 */
export function encodeActivity(ride, stats) {
  const enc = new FitEncoder();
  const ts = toFitTime;
  const samples = ride.samples;
  const start = ride.startedAt;
  const end = ride.endedAt || (samples.length ? samples[samples.length - 1].t : start);

  enc.write('file_id', { 0: 4, 1: 255, 2: 1, 3: ride.serial || 20261208, 4: ts(start) });
  enc.write('file_creator', { 0: 100 });
  enc.write('event', { 253: ts(start), 0: 0, 1: 0, 4: 0 }); // timer start

  // Hendelser i tidsrekkefølge: pauser og runder flettes inn mellom målepunktene.
  const pauses = [...(ride.pauses || [])].sort((a, b) => a.start - b.start);
  const laps = (ride.laps && ride.laps.length ? ride.laps : [{ start, end }]).slice().sort((a, b) => a.start - b.start);

  const lapStats = laps.map((l, k) =>
    summarize(samples.filter((s) => s.t >= l.start && (s.t < l.end || (k === laps.length - 1 && s.t <= l.end + 999))), l, pauses));
  let pi = 0;
  let li = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    while (pi < pauses.length && pauses[pi].start <= s.t) {
      enc.write('event', { 253: ts(pauses[pi].start), 0: 0, 1: 4, 4: 0 }); // stop_all
      if (pauses[pi].end && pauses[pi].end <= s.t) enc.write('event', { 253: ts(pauses[pi].end), 0: 0, 1: 0, 4: 0 });
      pi++;
    }
    while (li < laps.length && laps[li].end < s.t) { writeLap(enc, laps[li], lapStats[li], li); li++; }
    enc.write('record', {
      253: ts(s.t),
      7: s.power,
      3: s.hr > 0 ? s.hr : null,
      4: s.cad,
      6: s.speed != null ? s.speed * 1000 : null,
      5: s.dist != null ? s.dist * 100 : null,
      2: s.alt != null ? (s.alt + 500) * 5 : null,
      9: s.grade != null ? s.grade * 100 : null,
    });
  }
  while (li < laps.length) { writeLap(enc, laps[li], lapStats[li], li); li++; }

  enc.write('event', { 253: ts(end), 0: 0, 1: 4, 4: 0 }); // timer stop_all

  const all = stats || summarize(samples, { start, end }, pauses);
  enc.write('session', {
    254: 0, 253: ts(end), 0: 8, 1: 1, 2: ts(start), 5: SPORT_CYCLING, 6: ride.rute ? SUB_VIRTUAL : SUB_INDOOR,
    7: (end - start), 8: all.timerMs, 9: all.dist * 100, 11: all.kcal,
    14: all.avgSpeed * 1000, 15: all.maxSpeed * 1000,
    16: all.avgHr || null, 17: all.maxHr || null, 18: all.avgCad, 19: all.maxCad,
    20: all.avgPower, 21: all.maxPower, 25: 0, 26: laps.length, 28: 0,
    34: all.np, 35: all.tss != null ? all.tss * 10 : null, 36: all.if != null ? all.if * 1000 : null,
    45: ride.ftp || null, 48: all.work, 22: ride.rute ? ride.rute.hm : null,
  });
  const tzOffsetS = -new Date(start).getTimezoneOffset() * 60;
  enc.write('activity', { 253: ts(end), 0: all.timerMs, 1: 1, 2: 0, 3: 26, 4: 1, 5: ts(end) + tzOffsetS });
  return enc.finish();
}

function writeLap(enc, lap, st, index) {
  const ts = toFitTime;
  enc.write('lap', {
    254: index, 253: ts(lap.end), 0: 9, 1: 1, 2: ts(lap.start),
    7: lap.end - lap.start, 8: st.timerMs, 9: st.dist * 100, 11: st.kcal,
    13: st.avgSpeed * 1000, 14: st.maxSpeed * 1000, 15: st.avgHr || null, 16: st.maxHr || null,
    17: st.avgCad, 18: st.maxCad, 19: st.avgPower, 20: st.maxPower,
    24: 0, 25: SPORT_CYCLING, 39: SUB_INDOOR, 33: st.np, 41: st.work,
  });
}

/** Enkle snittverdier for et utvalg målepunkter (1 Hz). Felles med sammendraget. */
export function summarize(samples, span, pauses = []) {
  const n = samples.length;
  let pw = 0, maxP = 0, hrSum = 0, hrN = 0, maxHr = 0, cadSum = 0, cadN = 0, maxCad = 0, spSum = 0, maxSp = 0;
  for (const s of samples) {
    const p = s.power || 0;
    pw += p; if (p > maxP) maxP = p;
    if (s.hr > 0) { hrSum += s.hr; hrN++; if (s.hr > maxHr) maxHr = s.hr; }
    if (s.cad > 0) { cadSum += s.cad; cadN++; if (s.cad > maxCad) maxCad = s.cad; }
    const sp = s.speed || 0; spSum += sp; if (sp > maxSp) maxSp = sp;
  }
  const first = samples[0];
  const last = samples[n - 1];
  const dist = n ? Math.max(0, (last.dist || 0) - (first.dist || 0)) + (first.speed || 0) : 0;
  const np = normalizedPower(samples.map((s) => s.power || 0));
  const work = Math.round(pw); // J (1 Hz)
  return {
    timerMs: n * 1000,
    elapsedMs: span ? span.end - span.start : n * 1000,
    avgPower: n ? Math.round(pw / n) : 0,
    maxPower: Math.round(maxP),
    np: Math.round(np),
    avgHr: hrN ? Math.round(hrSum / hrN) : 0,
    maxHr: Math.round(maxHr),
    avgCad: cadN ? Math.round(cadSum / cadN) : 0,
    maxCad: Math.round(maxCad),
    avgSpeed: n ? spSum / n : 0,
    maxSpeed: maxSp,
    dist,
    work,
    kcal: Math.round(work / 1000), // ~1 kcal per kJ ved 24 % virkningsgrad
  };
}

/** Normalisert effekt (Coggan): 30 s glidende snitt, 4. potens, snitt, 4. rot. */
export function normalizedPower(powers) {
  const n = powers.length;
  if (n === 0) return 0;
  if (n < 30) return powers.reduce((a, b) => a + b, 0) / n;
  let acc = 0;
  let s4 = 0;
  let cnt = 0;
  for (let i = 0; i < n; i++) {
    acc += powers[i];
    if (i >= 30) acc -= powers[i - 30];
    if (i >= 29) { s4 += (acc / 30) ** 4; cnt++; }
  }
  return (s4 / cnt) ** 0.25;
}

/** Beste snitteffekt over et vindu (sekunder). */
export function bestPower(powers, win) {
  if (powers.length < win) return null;
  let acc = 0;
  let best = 0;
  for (let i = 0; i < powers.length; i++) {
    acc += powers[i];
    if (i >= win) acc -= powers[i - win];
    if (i >= win - 1 && acc > best) best = acc;
  }
  return Math.round(best / win);
}
