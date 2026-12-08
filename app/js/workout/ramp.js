// Innebygd ramptest: effekten øker hvert minutt til du ikke klarer mer.
// Ny FTP foreslås som 75 % av beste minutt (samme regel som Zwift og TrainerRoad bruker).
import { makeWorkout } from './model.js';
import { bestPower } from '../fit/fit.js';

export const RAMP_FACTOR = 0.75;

export function rampStepWatts(ftpGuess) {
  const raw = (ftpGuess || 200) * 0.06;
  return Math.max(10, Math.min(25, Math.round(raw / 5) * 5));
}

/** Lag ramptest-økta i watt. */
export function buildRampTest(ftpGuess = 200) {
  const step = rampStepWatts(ftpGuess);
  const startW = Math.max(80, Math.round((ftpGuess * 0.45) / 10) * 10);
  const steps = [
    { type: 'ramp', dur: 240, p0: Math.round(startW * 0.8), p1: startW, unit: 'w', role: 'warmup', label: 'Oppvarming' },
    { type: 'steady', dur: 60, p0: startW, unit: 'w', role: 'warmup', label: 'Klar' },
  ];
  // Nok trinn til at ingen når toppen: opp til ~2,2 × FTP-gjetning.
  const maxW = Math.max(ftpGuess * 2.2, startW + step * 30);
  let w = startW + step;
  let i = 1;
  while (w <= maxW) {
    steps.push({ type: 'steady', dur: 60, p0: w, unit: 'w', role: 'test', label: `Trinn ${i}` });
    w += step; i++;
  }
  steps.push({ type: 'steady', dur: 300, p0: Math.round(startW * 0.8), unit: 'w', role: 'cooldown', label: 'Nedtrapping' });
  return makeWorkout({
    id: 'ramptest',
    name: 'Ramptest',
    description: `Effekten øker med ${step} W hvert minutt. Tråkk til du ikke klarer å holde målet lenger. Testen avsluttes automatisk når kadensen faller under 50 eller effekten faller tydelig under målet.`,
    source: 'innebygd',
    steps,
    meta: { family: 'ramptest', ramp: { step, startW } },
  });
}

/** Sjekker under økta om testen er over. Returnerer true når den skal avsluttes. */
export function rampChecker() {
  let lowCad = 0;
  let lowPow = 0;
  return {
    check(player, dt) {
      const s = player.step;
      if (s.role !== 'test') { lowCad = 0; lowPow = 0; return false; }
      const p = player.dev.power(3);
      const cad = player.dev.cadenceNow();
      const tgt = player.targetWatts();
      lowCad = cad != null && cad < 50 ? lowCad + dt : 0;
      lowPow = p != null && tgt && p < tgt * 0.7 ? lowPow + dt : 0;
      return lowCad >= 8 || lowPow >= 10;
    },
  };
}

/** Analyse etter testen. */
export function analyzeRamp(ride) {
  const testSamples = [];
  const steps = ride.workout.steps;
  // Finn målepunktene der målet tilhørte et testtrinn.
  const testTargets = new Set(steps.filter((s) => s.role === 'test').map((s) => s.p0));
  for (const s of ride.samples) if (s.target != null && testTargets.has(s.target)) testSamples.push(s.power);
  const all = ride.samples.map((s) => s.power);
  const best60 = bestPower(testSamples.length >= 60 ? testSamples : all, 60);
  if (!best60) return { ok: false, reason: 'Testen var for kort til å gi et resultat. Du må gjennom minst ett helt testminutt.' };
  const ftp = Math.round((best60 * RAMP_FACTOR) / 1) ;
  const maxTarget = Math.max(0, ...ride.samples.filter((s) => s.target != null).map((s) => s.target));
  return { ok: true, best60, ftp, maxTarget, rounded: Math.round(ftp) };
}
