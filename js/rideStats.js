// Nøkkeltall for en gjennomført økt.
import { summarize, normalizedPower, bestPower } from './fit/fit.js';
import { treSonerFraWatt } from './garmin/analyse.js';
import { mmp } from './kraft.js';
import { TREFF_INNSVING } from './workout/model.js';

export function rideStats(ride) {
  const s = ride.samples || [];
  const base = summarize(s, { start: ride.startedAt, end: ride.endedAt });
  const powers = s.map((x) => x.power || 0);
  const np = Math.round(normalizedPower(powers));
  const ftp = ride.ftp || 200;
  const IF = np / ftp;
  const secs = s.length;
  const tss = (secs * np * IF) / (ftp * 3600) * 100;
  const best = {};
  for (const w of [5, 60, 300, 1200]) best[w] = bestPower(powers, w);
  return {
    ...base,
    np,
    if: Math.round(IF * 100) / 100,
    tss: Math.round(tss * 10) / 10,
    kj: Math.round(base.work / 1000),
    durationS: secs,
    best,
    soner3: treSonerFraWatt(s, ftp),
    mmp: mmp(s),
  };
}

/** Runder med snitt og mål, til tabellen etter økta. */
export function lapRows(ride) {
  const rows = [];
  for (const l of ride.laps || []) {
    const ss = ride.samples.filter((x) => x.t >= l.start && x.t < l.end);
    if (ss.length < 3) continue;
    const step = ride.workout.steps[l.step] || {};
    const tg = ss.filter((x) => x.target != null);
    const avgT = tg.length ? tg.reduce((a, x) => a + x.target, 0) / tg.length : null;
    const avgP = ss.reduce((a, x) => a + x.power, 0) / ss.length;
    // Treffet regnes uten de første sekundene, mens ERG-treneren svinger seg inn (som på TV-en).
    const inn = Math.min(TREFF_INNSVING, Math.floor(tg.length * 0.2));
    const tgT = tg.slice(inn);
    // Treffet fra økta selv (samme tall som på TV-en), ellers regnet fra målepunktene.
    const lagret = !l.etter && step.role === 'work' ? ride.treff?.[l.step] : null;
    const treff = lagret != null ? lagret : tgT.length >= 3 ? tgT.reduce((a, x) => a + x.power, 0) / tgT.reduce((a, x) => a + x.target, 0) : avgT ? avgP / avgT : null;
    const hrs = ss.filter((x) => x.hr > 0);
    rows.push({
      label: l.etter ? 'Etter økta' : step.label || (step.type === 'free' ? 'Fri tråkking' : 'Intervall'),
      role: l.etter ? 'etter' : step.role,
      dur: ss.length,
      target: avgT != null ? Math.round(avgT) : null,
      avg: Math.round(avgP),
      pct: treff != null ? Math.round(treff * 100) : null,
      hr: hrs.length ? Math.round(hrs.reduce((a, x) => a + x.hr, 0) / hrs.length) : null,
      maxHr: hrs.length ? Math.max(...hrs.map((x) => x.hr)) : null,
      cad: Math.round(ss.reduce((a, x) => a + x.cad, 0) / ss.length),
      frac: avgT != null ? avgT / ride.ftp : null,
    });
  }
  return rows;
}
