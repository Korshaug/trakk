// Effektkurve (beste snitteffekt per varighet), rekorder og FTP-funn fra øktene i Tråkk.
import { bestPower } from './fit/fit.js';
import { addDays } from './util.js';

export const VARIGHETER = [5, 10, 30, 60, 120, 180, 300, 480, 600, 1200, 1800, 3600];
export const VARIGHET_NAVN = { 5: '5 s', 10: '10 s', 30: '30 s', 60: '1 min', 120: '2 min', 180: '3 min', 300: '5 min', 480: '8 min', 600: '10 min', 1200: '20 min', 1800: '30 min', 3600: '60 min' };

/** Beste snitteffekt for hver varighet i én økt. */
export function mmp(samples = []) {
  const p = samples.map((s) => s.power || 0);
  const out = {};
  for (const d of VARIGHETER) {
    const b = bestPower(p, d);
    if (b) out[d] = b;
  }
  return out;
}

/** Beste effekt per varighet i perioden. rides: [{ id, dato, t, mmp }]. */
export function effektkurve(rides, { fra = '0000-00-00', til = '9999-99-99', unnta = null } = {}) {
  const best = {};
  for (const r of rides) {
    if (!r.mmp || r.dato < fra || r.dato > til || r.id === unnta) continue;
    for (const [d, w] of Object.entries(r.mmp)) if (w > 0 && (!best[d] || w > best[d].w)) best[d] = { w, id: r.id, dato: r.dato };
  }
  return best;
}

/**
 * Kritisk effekt (CP) og W′ fra de beste 3–20 minuttene: arbeid = CP · tid + W′ (Monod og Scherrer 1965).
 * null hvis det er for få punkter eller W′ havner utenfor det som er fysiologisk rimelig.
 */
export function kritiskEffekt(best) {
  const pts = [180, 300, 480, 600, 1200].filter((d) => best[d]).map((d) => ({ t: d, j: best[d].w * d }));
  if (pts.length < 3) return null;
  const n = pts.length;
  const mt = pts.reduce((a, p) => a + p.t, 0) / n;
  const mj = pts.reduce((a, p) => a + p.j, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const p of pts) { sxy += (p.t - mt) * (p.j - mj); sxx += (p.t - mt) ** 2; syy += (p.j - mj) ** 2; }
  const cp = sxy / sxx;
  const wp = mj - cp * mt;
  const r2 = (sxy * sxy) / (sxx * syy);
  if (!(cp > 50) || wp < 4000 || wp > 40000 || r2 < 0.98) return null;
  return { cp: Math.round(cp), wPrime: Math.round(wp), r2 };
}

/** FTP-anslag fra de beste innsatsene: 95 % av beste 20 min eller 90 % av beste 8 min (Allen og Coggan). */
export function ftpAnslag(best) {
  const k = [];
  if (best[1200]) k.push({ ftp: Math.round(best[1200].w * 0.95), metode: '95 % av beste 20 minutter', grunnlag: best[1200], varighet: 1200 });
  if (best[480]) k.push({ ftp: Math.round(best[480].w * 0.9), metode: '90 % av beste 8 minutter', grunnlag: best[480], varighet: 480 });
  if (!k.length) return null;
  return k.sort((a, b) => b.ftp - a.ftp)[0];
}

/**
 * Ny FTP når en innsats de siste 42 dagene peker minst 3 % over dagens FTP.
 * Bare oppover: en økt i ERG følger målet, så den kan ikke vise at FTP-en er for høy.
 */
export function ftpFunn(rides, ftp, idag) {
  // Ramptesten har sin egen FTP-regel (75 % av beste minutt), så den teller ikke her.
  const a = ftpAnslag(effektkurve(rides.filter((r) => !r.ramp), { fra: addDays(idag, -42), til: idag }));
  if (!a || !ftp || a.ftp < ftp * 1.03) return null;
  return { ...a, diff: (a.ftp - ftp) / ftp };
}

/** Varigheter der økta slo alle tidligere økter. Den første økta gir ingen rekorder. */
export function rekorder(ride, rides) {
  const tidligere = rides.filter((r) => r.t < ride.t && r.id !== ride.id);
  if (!tidligere.length || !ride.mmp) return [];
  const best = effektkurve(tidligere);
  return VARIGHETER.filter((d) => ride.mmp[d] && best[d] && ride.mmp[d] > best[d].w)
    .map((d) => ({ d, w: ride.mmp[d], for: best[d].w }));
}
