// Lese og skrive Zwift-øktfiler (.zwo).
import { makeWorkout } from './model.js';
import { uid } from '../util.js';

// Attributter i .zwo-filer skrives med ulik store/små bokstaver av ulike verktøy.
function attrs(el) {
  const out = {};
  for (const a of el.attributes) out[a.name.toLowerCase()] = a.value;
  return out;
}
const num = (v) => (v == null || v === '' ? undefined : Number(v));

function textOf(doc, tag) {
  const el = [...doc.getElementsByTagName('*')].find((e) => e.tagName.toLowerCase() === tag);
  return el ? el.textContent.trim() : '';
}

// Verdier over 3 tolkes som watt (noen verktøy eksporterer absolutte verdier).
function pw(v) {
  if (v == null || Number.isNaN(v)) return { v: undefined, unit: 'ftp' };
  return v > 3 ? { v, unit: 'w' } : { v, unit: 'ftp' };
}

/**
 * Tolk innholdet i en .zwo-fil. Kaster en Error med norsk melding hvis filen ikke kan brukes.
 */
export function parseZwo(xmlText, filename = 'økt.zwo') {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) {
    throw new Error(`«${filename}» er ikke gyldig XML.`);
  }
  const workoutEl = [...doc.getElementsByTagName('*')].find((e) => e.tagName.toLowerCase() === 'workout');
  if (!workoutEl) throw new Error(`«${filename}» mangler <workout>-delen og ser ikke ut som en Zwift-økt.`);

  const sport = textOf(doc, 'sporttype').toLowerCase();
  if (sport && sport !== 'bike') throw new Error(`«${filename}» er en ${sport === 'run' ? 'løpeøkt' : 'økt for ' + sport}, ikke sykkel.`);

  const name = textOf(doc, 'name') || filename.replace(/\.zwo$/i, '');
  const description = textOf(doc, 'description');
  const author = textOf(doc, 'author') || 'Ukjent';
  const tags = [...doc.getElementsByTagName('*')]
    .filter((e) => e.tagName.toLowerCase() === 'tag')
    .map((e) => e.getAttribute('name') || e.getAttribute('Name'))
    .filter(Boolean);

  const steps = [];
  const texts = [];
  let t = 0;
  let warnings = [];

  const pushTexts = (el, blockStart) => {
    for (const child of el.children) {
      if (child.tagName.toLowerCase() !== 'textevent') continue;
      const a = attrs(child);
      const msg = a.message || child.textContent.trim();
      if (!msg) continue;
      texts.push({ t: blockStart + (num(a.timeoffset) || 0), msg, dur: num(a.duration) || 10 });
    }
  };

  for (const el of workoutEl.children) {
    const tag = el.tagName.toLowerCase();
    const a = attrs(el);
    const dur = Math.round(num(a.duration) || 0);
    const cadence = num(a.cadence);
    const start = t;

    if (tag === 'warmup' || tag === 'cooldown' || tag === 'ramp') {
      const lo = pw(num(a.powerlow));
      const hi = pw(num(a.powerhigh));
      let p0 = lo.v ?? num(a.power) ?? 0.5;
      let p1 = hi.v ?? p0;
      // Oppvarming stiger alltid, nedtrapping synker alltid (Zwift tegner dem slik).
      if (tag === 'warmup' && p0 > p1) [p0, p1] = [p1, p0];
      if (tag === 'cooldown' && p0 < p1) [p0, p1] = [p1, p0];
      if (dur > 0) {
        steps.push({
          type: p0 === p1 ? 'steady' : 'ramp', dur, p0, p1, unit: lo.unit, cadence,
          role: tag === 'warmup' ? 'warmup' : tag === 'cooldown' ? 'cooldown' : 'work',
          label: tag === 'warmup' ? 'Oppvarming' : tag === 'cooldown' ? 'Nedtrapping' : undefined,
        });
      }
      t += dur;
    } else if (tag === 'steadystate' || tag === 'solidstate') {
      let p = pw(num(a.power));
      if (p.v == null) {
        const lo = num(a.powerlow);
        const hi = num(a.powerhigh);
        if (lo != null && hi != null) p = pw((lo + hi) / 2);
        else if (lo != null || hi != null) p = pw(lo ?? hi);
      }
      if (p.v == null) { warnings.push('Et SteadyState-steg manglet effekt og ble satt til 60 %.'); p = { v: 0.6, unit: 'ftp' }; }
      if (dur > 0) steps.push({ type: 'steady', dur, p0: p.v, unit: p.unit, cadence });
      t += dur;
    } else if (tag === 'intervalst') {
      const reps = Math.max(1, Math.round(num(a.repeat) || 1));
      const on = Math.round(num(a.onduration) || 0);
      const off = Math.round(num(a.offduration) || 0);
      const onLo = num(a.poweronlow);
      const onHi = num(a.poweronhigh);
      const offLo = num(a.powerofflow);
      const offHi = num(a.poweroffhigh);
      const onP = pw(num(a.onpower) ?? (onLo != null && onHi != null ? (onLo + onHi) / 2 : 1.0));
      const offP = pw(num(a.offpower) ?? (offLo != null && offHi != null ? (offLo + offHi) / 2 : 0.5));
      for (let i = 1; i <= reps; i++) {
        if (on > 0) steps.push({ type: 'steady', dur: on, p0: onP.v, unit: onP.unit, cadence, role: 'work', label: `Drag ${i} av ${reps}` });
        if (off > 0) steps.push({ type: 'steady', dur: off, p0: offP.v, unit: offP.unit, cadence: num(a.cadenceresting), role: 'rest', label: 'Pause' });
      }
      t += reps * (on + off);
    } else if (tag === 'freeride' || tag === 'free') {
      if (dur > 0) steps.push({ type: 'free', dur, cadence, label: 'Fri tråkking' });
      t += dur;
    } else if (tag === 'maxeffort') {
      if (dur > 0) steps.push({ type: 'max', dur, role: 'work', label: 'Maks innsats' });
      t += dur;
    } else if (tag === 'textevent') {
      const msg = a.message || el.textContent.trim();
      if (msg) texts.push({ t: num(a.timeoffset) || 0, msg, dur: num(a.duration) || 10 });
      continue;
    } else {
      warnings.push(`Ukjent steg «${el.tagName}» ble hoppet over.`);
      continue;
    }
    pushTexts(el, start);
  }

  if (!steps.length) throw new Error(`«${filename}» inneholder ingen steg appen kan kjøre.`);

  const w = makeWorkout({
    id: uid('zwo-'),
    name,
    description,
    author,
    source: 'zwo',
    steps,
    texts: texts.sort((x, y) => x.t - y.t),
    meta: { tags, filename, warnings },
  });
  return w;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f3 = (v) => (Math.round(v * 1000) / 1000).toString();

/** Lag .zwo-tekst av en økt (andeler av FTP; watt-steg regnes om med ftp). */
export function toZwo(w, ftp = 250) {
  const frac = (s, v) => (s.unit === 'w' ? v / ftp : v);
  const lines = [];
  const steps = w.steps;
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    const cad = s.cadence ? ` Cadence="${Math.round(s.cadence)}"` : '';
    // Slå sammen gjentatte drag/pause-par til IntervalsT.
    if (s.type === 'steady' && steps[i + 1]?.type === 'steady') {
      const a = s;
      const b = steps[i + 1];
      let reps = 1;
      while (
        steps[i + 2 * reps]?.type === 'steady' && steps[i + 2 * reps + 1]?.type === 'steady' &&
        steps[i + 2 * reps].dur === a.dur && steps[i + 2 * reps].p0 === a.p0 &&
        steps[i + 2 * reps + 1].dur === b.dur && steps[i + 2 * reps + 1].p0 === b.p0
      ) reps++;
      if (reps >= 2) {
        lines.push(`    <IntervalsT Repeat="${reps}" OnDuration="${a.dur}" OffDuration="${b.dur}" OnPower="${f3(frac(a, a.p0))}" OffPower="${f3(frac(b, b.p0))}"${cad}/>`);
        i += 2 * reps - 1;
        continue;
      }
    }
    if (s.type === 'steady') {
      lines.push(`    <SteadyState Duration="${s.dur}" Power="${f3(frac(s, s.p0))}"${cad}/>`);
    } else if (s.type === 'ramp') {
      const tag = s.role === 'warmup' ? 'Warmup' : s.role === 'cooldown' ? 'Cooldown' : 'Ramp';
      lines.push(`    <${tag} Duration="${s.dur}" PowerLow="${f3(frac(s, s.p0))}" PowerHigh="${f3(frac(s, s.p1))}"${cad}/>`);
    } else if (s.type === 'max') {
      lines.push(`    <MaxEffort Duration="${s.dur}"/>`);
    } else {
      lines.push(`    <FreeRide Duration="${s.dur}" FlatRoad="1"/>`);
    }
  }
  const textLines = (w.texts || []).map((x) => `    <textevent timeoffset="${Math.round(x.t)}" message="${esc(x.msg)}"/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<workout_file>
  <author>${esc(w.author || 'Tråkk')}</author>
  <name>${esc(w.name)}</name>
  <description>${esc(w.description || '')}</description>
  <sportType>bike</sportType>
  <tags/>
  <workout>
${lines.concat(textLines).join('\n')}
  </workout>
</workout_file>
`;
}
