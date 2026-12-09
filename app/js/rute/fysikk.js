// Fart fra effekt og stigning: tyngdekraft, rullemotstand og luftmotstand.
// Standardverdier for en landeveissykkel i nedre bøyle (CdA 0,32 m², Crr 0,004), som i speedFromPower.
const G = 9.81;
export const STANDARD = { cda: 0.32, crr: 0.004, rho: 1.2, eta: 0.976 };

/** Motstandskraft (N) ved fart v (m/s) og stigning (%). */
export function motstand(v, grade, { m, cda = STANDARD.cda, crr = STANDARD.crr, rho = STANDARD.rho }) {
  const th = Math.atan(grade / 100);
  return m * G * (Math.sin(th) + crr * Math.cos(th)) + 0.5 * rho * cda * v * v;
}

/**
 * Ett tidssteg med bevegelsesenergi: effekten fra pedalene minus arbeidet mot motstanden.
 * Gir naturlig akselerasjon, fart som dør ut i motbakke og trilling i nedoverbakke.
 */
export function steg(v, watt, grade, dt, opt) {
  const eta = opt.eta ?? STANDARD.eta;
  const mEff = opt.m + 1.2; // hjulenes treghet
  let ke = 0.5 * mEff * v * v;
  ke += (watt * eta - motstand(v, grade, opt) * v) * dt;
  if (ke <= 0) {
    // Stillestående i nedoverbakke: tyngdekraften setter deg i gang.
    const f = motstand(0, grade, opt);
    return f < 0 ? Math.min(1, (-f / mEff) * dt) : 0;
  }
  return Math.sqrt((2 * ke) / mEff);
}

/** Jevn fart (m/s) for en gitt effekt og stigning. */
export function jevnFart(watt, grade, opt) {
  const eta = opt.eta ?? STANDARD.eta;
  let lo = 0, hi = 40;
  for (let i = 0; i < 60; i++) {
    const v = (lo + hi) / 2;
    if (motstand(v, grade, opt) * v < watt * eta) lo = v; else hi = v;
  }
  return (lo + hi) / 2;
}
