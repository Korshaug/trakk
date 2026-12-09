// Tretthetsprognose: fitness, tretthet og form de neste ukene hvis du følger planen.
import { sessionWorkout } from './engine.js';
import { workoutLoad } from '../workout/model.js';
import { erBorte } from './adapt.js';
import { addDays, weekday, daysBetween } from '../util.js';

const RAMPTEST_TSS = 30;
// Belastning per time for annen trening når det ikke finnes data fra Garmin (omtrent som puls-TSS).
const ANNEN_PER_TIME = { lett: 35, moderat: 55, hard: 75 };

/** Planlagt belastning per dato for øktene som ikke er gjort. */
export function planLast(plan, { levels, ftp, fra, til }) {
  const last = new Map();
  for (const w of plan?.uker || []) {
    for (const s of w.okter) {
      if (s.dato < fra || s.dato > til || s.status !== 'planlagt' || erBorte(s) || s.type === 'mal') continue;
      let tss = 0;
      if (s.type === 'test') tss = RAMPTEST_TSS;
      else {
        const wo = sessionWorkout(s, levels);
        if (wo) tss = workoutLoad(wo, ftp).tss;
      }
      last.set(s.dato, (last.get(s.dato) || 0) + tss);
    }
  }
  return last;
}

/** Ventet belastning per økt med annen trening: snittet fra Garmin de siste 28 dagene, ellers fra svarene i assistenten. */
export function annenPerOkt(plan, akts, idag) {
  const a = plan?.svar?.annen;
  if (!a || !(a.timer > 0) || !a.dager?.length) return 0;
  const siste = akts.filter((x) => x.kat !== 'sykkel' && x.last > 0 && daysBetween(x.dato, idag) <= 28 && x.dato <= idag);
  if (siste.length >= 3) return siste.reduce((s, x) => s + x.last, 0) / siste.length;
  return ((a.timer / a.dager.length) * (ANNEN_PER_TIME[a.hardhet] || 55));
}

/**
 * Prognose fra i dag og `dager` fram, med de planlagte øktene og den faste andre treningen.
 * kurve: formKurve() fram til i dag. Returnerer punkter med prognose: true (i dag først, justert for det som gjenstår).
 */
export function prognose({ kurve, plan, levels, ftp, akts = [], idag, dager = 21 }) {
  const na = kurve[kurve.length - 1];
  if (!na || na.dato !== idag || !plan) return [];
  const til = addDays(idag, dager);
  const last = planLast(plan, { levels, ftp, fra: idag, til });
  const annen = annenPerOkt(plan, akts, idag);
  const annenDager = new Set(plan.svar?.annen?.dager || []);
  const harAnnenIDag = akts.some((x) => x.dato === idag && x.kat !== 'sykkel');
  const ekstra = (d) => (last.get(d) || 0) + (annenDager.has(weekday(d)) && !(d === idag && harAnnenIDag) ? annen : 0);

  // I dag: legg til det som fortsatt står igjen (formelen er lineær i belastningen).
  const e0 = ekstra(idag);
  let ctl = na.ctl + e0 / 42;
  let atl = na.atl + e0 / 7;
  const out = [{ dato: idag, last: na.last + e0, ctl, atl, tsb: ctl - atl, prognose: true }];
  for (let d = addDays(idag, 1); d <= til; d = addDays(d, 1)) {
    const l = ekstra(d);
    ctl += (l - ctl) / 42;
    atl += (l - atl) / 7;
    out.push({ dato: d, last: l, ctl, atl, tsb: ctl - atl, prognose: true });
  }
  return out;
}

/** Kort oppsummering: laveste form, formen søndag og på måldagen (hvis den er innenfor). */
export function prognoseNokkel(prog, plan) {
  if (prog.length < 2) return null;
  const fram = prog.slice(1);
  const lav = fram.reduce((m, p) => (p.tsb < m.tsb ? p : m), fram[0]);
  const sondag = fram.find((p) => weekday(p.dato) === 6) || null;
  const mal = plan?.svar?.malDato ? prog.find((p) => p.dato === plan.svar.malDato) || null : null;
  const slutt = prog[prog.length - 1];
  return { lav, sondag, mal, slutt, start: prog[0] };
}
