// Progresjonsnivåer per energisystem og justering etter tilbakemelding.
import { FAMILIES } from './library.js';

export const SYSTEMS = ['utholdenhet', 'tempo', 'sweetspot', 'terskel', 'vo2', 'anaerob', 'sprint'];

export function initialLevels(erfaring = 'noe') {
  const base = erfaring === 'ny' ? 1.5 : erfaring === 'erfaren' ? 4.5 : 3;
  const lv = {};
  for (const s of SYSTEMS) lv[s] = base;
  lv.utholdenhet = Math.min(10, base + 1);
  return lv;
}

export const OPPLEVELSE = [
  { id: 'lett', navn: 'Lett', tekst: 'Kunne gjort mer', delta: 1.0 },
  { id: 'passe', navn: 'Passe', tekst: 'Krevende, men kontrollert', delta: 0.6 },
  { id: 'hard', navn: 'Hard', tekst: 'Måtte presse meg', delta: 0.3 },
  { id: 'svaert_hard', navn: 'Svært hard', tekst: 'Akkurat klarte det', delta: 0 },
  { id: 'klarte_ikke', navn: 'Klarte ikke', tekst: 'Måtte senke eller stoppe', delta: -0.6 },
];

/**
 * Juster nivået for økta sitt energisystem.
 * ride: { workout.meta.family/level/system, completion, intensity, compliance }
 * fb:   { opplevelse, rpe (0–10), goy (1–5) }
 * Returnerer { system, before, after, delta, note }
 */
export function applyFeedback(levels, ride, fb) {
  const meta = ride.workout?.meta || {};
  const system = meta.system || FAMILIES[meta.family]?.system;
  if (!system || !SYSTEMS.includes(system)) return null;
  const before = levels[system] ?? 3;
  const opp = OPPLEVELSE.find((o) => o.id === fb.opplevelse) || OPPLEVELSE[1];
  let delta = opp.delta;
  const notes = [];

  // Fullførte du ikke økta, eller senket du intensiteten, teller det som tyngre.
  if ((ride.completion ?? 1) < 0.85 && delta > 0.3) { delta = 0.3; notes.push('Økta ble ikke fullført, så nivået øker lite.'); }
  if ((ride.intensity ?? 1) < 0.97 && delta > 0) { delta = Math.min(delta, 0.2); notes.push('Du senket intensiteten underveis.'); }
  if ((ride.intensity ?? 1) > 1.02 && opp.id !== 'klarte_ikke') { delta += 0.3; notes.push('Du økte intensiteten underveis.'); }

  // En økt godt under nivået ditt gir mindre framgang.
  const wl = meta.level ?? before;
  if (wl < before - 1 && delta > 0) delta *= 0.4;
  // En økt over nivået som gikk bra, gir et ekstra hopp.
  if (wl > before + 0.5 && delta > 0) delta += 0.2;

  const after = Math.round(Math.min(10, Math.max(1, before + delta)) * 10) / 10;
  levels[system] = after;
  return { system, before, after, delta: after - before, note: notes.join(' ') };
}

/** Hold rede på hvor gøy hver økttype er (glidende snitt 1–5). */
export function applyFun(funScores, family, goy) {
  if (!family || !goy) return;
  const prev = funScores[family];
  funScores[family] = prev == null ? goy : Math.round((prev * 0.6 + goy * 0.4) * 100) / 100;
}

/** Vektfaktor fra gøy-historikk: 5 → 1,4, 3 → 1,0, 1 → 0,6. */
export function funWeight(funScores, family) {
  const f = funScores?.[family];
  return f == null ? 1 : 0.6 + (f - 1) * 0.2;
}
