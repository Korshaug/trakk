// Felles modell for strukturerte økter.
//
// En økt er en liste med steg. Effekt er oppgitt som andel av FTP (0.75 = 75 %),
// eller i watt når unit === 'w' (fra .zwo-filer med absolutte verdier).
//
// steg = {
//   type: 'steady' | 'ramp' | 'free' | 'max',
//   dur: sekunder,
//   p0: start (andel FTP), p1: slutt (kun ramp),
//   unit?: 'ftp' | 'w',
//   cadence?: rpm-forslag,
//   label?: visningsnavn ('Drag 3 av 5'),
//   role?: 'warmup' | 'work' | 'rest' | 'cooldown' | 'test'
// }

export const ZONES = [
  { n: 1, navn: 'Restitusjon', kort: 'Rest', max: 0.55 },
  { n: 2, navn: 'Utholdenhet', kort: 'Uth', max: 0.75 },
  { n: 3, navn: 'Tempo', kort: 'Tempo', max: 0.9 },
  { n: 4, navn: 'Terskel', kort: 'Terskel', max: 1.05 },
  { n: 5, navn: 'VO2maks', kort: 'VO2', max: 1.2 },
  { n: 6, navn: 'Anaerob', kort: 'Anaerob', max: 1.5 },
  { n: 7, navn: 'Nevromuskulær', kort: 'Sprint', max: Infinity },
];

/** Sekunder i starten av et drag som ikke teller i treffet: ERG-treneren bruker litt tid på å nå et nytt mål. */
export const TREFF_INNSVING = 8;

/** Coggan-sone (1–7) for en andel av FTP. */
export function zoneOf(frac) {
  for (const z of ZONES) if (frac <= z.max + 1e-9) return z.n;
  return 7;
}

/** Seilers tresonemodell: 1 = under LT1, 2 = mellom terskler, 3 = over LT2. */
export function seilerZone(frac) {
  if (frac <= 0.76) return 1;
  if (frac <= 1.0) return 2;
  return 3;
}

export function totalDuration(w) {
  let t = 0;
  for (const s of w.steps) t += s.dur;
  return t;
}

/** Starttid (s) for hvert steg, pluss total til slutt. */
export function stepStarts(w) {
  const out = [];
  let t = 0;
  for (const s of w.steps) { out.push(t); t += s.dur; }
  out.push(t);
  return out;
}

/** Andel av FTP i et steg ved tid tInStep (sekunder inn i steget). */
export function stepFracAt(step, tInStep, ftp) {
  const toFrac = (v) => (step.unit === 'w' ? v / ftp : v);
  if (step.type === 'ramp') {
    const k = step.dur > 0 ? Math.min(1, Math.max(0, tInStep / step.dur)) : 0;
    return toFrac(step.p0 + (step.p1 - step.p0) * k);
  }
  if (step.type === 'free' || step.type === 'max') return null;
  return toFrac(step.p0);
}

/** Målwatt i et steg (null for fritt). */
export function stepWattsAt(step, tInStep, ftp, intensity = 1) {
  const f = stepFracAt(step, tInStep, ftp);
  return f == null ? null : Math.round(f * ftp * intensity);
}

/** Finn steget som gjelder på tid t (sekunder fra start). */
export function locate(w, t, starts = stepStarts(w)) {
  const n = w.steps.length;
  if (t <= 0) return { index: 0, tInStep: 0 };
  for (let i = 0; i < n; i++) {
    if (t < starts[i + 1]) return { index: i, tInStep: t - starts[i] };
  }
  return { index: n - 1, tInStep: w.steps[n - 1].dur, done: true };
}

/** Effekt (andel FTP) sekund for sekund, for TSS, sonetid og grafer. Fritt = 0.6. */
export function fracSeries(w, ftp = 250) {
  const out = [];
  for (const s of w.steps) {
    for (let i = 0; i < s.dur; i++) {
      const f = stepFracAt(s, i + 0.5, ftp);
      out.push(f == null ? (s.type === 'max' ? 1.3 : 0.6) : f);
    }
  }
  return out;
}

/** Normalisert effekt (andel FTP), IF og TSS beregnet fra stegene. */
export function workoutLoad(w, ftp = 250) {
  const fr = fracSeries(w, ftp);
  const n = fr.length;
  if (!n) return { tss: 0, if: 0, np: 0, kj: 0, dur: 0 };
  let s4 = 0;
  let cnt = 0;
  let acc = 0;
  const win = [];
  for (let i = 0; i < n; i++) {
    win.push(fr[i]); acc += fr[i];
    if (win.length > 30) acc -= win.shift();
    if (i >= 29) { s4 += (acc / 30) ** 4; cnt++; }
  }
  const np = cnt ? (s4 / cnt) ** 0.25 : fr.reduce((a, b) => a + b, 0) / n;
  const avg = fr.reduce((a, b) => a + b, 0) / n;
  const tss = (n * np * np) / 3600 * 100;
  return { tss: Math.round(tss), if: np, np, avg, kj: Math.round((avg * ftp * n) / 1000), dur: n };
}

/** Andel tid i Seilers tre soner. */
export function seilerDistribution(w, ftp = 250) {
  const fr = fracSeries(w, ftp);
  const d = [0, 0, 0];
  for (const f of fr) d[seilerZone(f) - 1]++;
  const n = fr.length || 1;
  return d.map((x) => x / n);
}

/** Høyeste sone med minst 3 min (eller 60 s for sone 5+) – brukes som øktens «sone». */
export function dominantZone(w, ftp = 250) {
  const fr = fracSeries(w, ftp);
  const counts = new Array(8).fill(0);
  for (const f of fr) counts[zoneOf(f)]++;
  for (let z = 7; z >= 1; z--) {
    const need = z >= 5 ? 60 : 180;
    if (counts[z] >= need) return z;
  }
  return 1;
}

/** Slå sammen like naboer og fjern tomme steg. */
export function normalizeSteps(steps) {
  const out = [];
  for (const s of steps) {
    if (!s || !(s.dur > 0)) continue;
    const step = { ...s, dur: Math.round(s.dur) };
    if (step.dur <= 0) continue;
    out.push(step);
  }
  return out;
}

export function makeWorkout({ id, name, description = '', steps, texts = [], meta = {}, source = 'innebygd', author = 'Tråkk' }) {
  return { id, name, description, author, source, steps: normalizeSteps(steps), texts, meta };
}
