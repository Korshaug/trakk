// Merker, XP og ukemål. Alt regnes ut fra historikken, så ingenting kan komme ut av takt med øktene.
import { SYSTEMS } from './plan/progress.js';
import { FAMILIES } from './plan/library.js';
import { erBorte } from './plan/adapt.js';
import { mondayOf, addDays, isoDate } from './util.js';

const XP_PER_MIN = 10;
const XP_PLANOKT = 50;
const XP_MERKE = 100;
export const STANDARD_UKEMAAL = 180;

const lokalDato = (ms) => isoDate(new Date(ms));
const systemOf = (r) => r.workout?.meta?.system || FAMILIES[r.workout?.meta?.family]?.system || null;

/** Merkene i rekkefølgen de vises. verdi(c) leser tellerne etter hver økt; mal er grensen. */
export const MERKER = [
  { id: 'forste', navn: 'Første tråkk', ikon: 'bicycle', tekst: 'Fullfør den første økta.', mal: 1, verdi: (c) => c.antall },
  { id: 'okter10', navn: 'Ti økter', ikon: 'check-circle', tekst: 'Fullfør 10 økter.', mal: 10, verdi: (c) => c.antall },
  { id: 'okter50', navn: 'Femti økter', ikon: 'check-circle', tekst: 'Fullfør 50 økter.', mal: 50, verdi: (c) => c.antall },
  { id: 'timer10', navn: 'Ti timer', ikon: 'clock', tekst: 'Sykle 10 timer til sammen.', mal: 10, verdi: (c) => c.sek / 3600, enhet: 't' },
  { id: 'timer100', navn: 'Hundre timer', ikon: 'clock', tekst: 'Sykle 100 timer til sammen.', mal: 100, verdi: (c) => c.sek / 3600, enhet: 't' },
  { id: 'langtur', navn: 'Langtur', ikon: 'path', tekst: 'Sykle 3 timer i én økt.', mal: 180, verdi: (c) => c.lengste / 60, enhet: 'min' },
  { id: 'kraftverk', navn: 'Kraftverk', ikon: 'lightning', tekst: 'Tråkk 1 000 kJ i én økt.', mal: 1000, verdi: (c) => c.mestKj, enhet: 'kJ' },
  { id: 'testet', navn: 'Testet', ikon: 'gauge', tekst: 'Fullfør en ramptest.', mal: 1, verdi: (c) => c.ramptester },
  { id: 'spekter', navn: 'Hele spekteret', ikon: 'target', tekst: 'Kjør økter i alle sju energisystemene.', mal: 7, verdi: (c) => c.systemer.size },
  { id: 'aerlig', navn: 'Ærlige svar', ikon: 'smiley', tekst: 'Svar på hvordan 10 økter føltes.', mal: 10, verdi: (c) => c.svar },
  { id: 'rekord', navn: 'Rekord', ikon: 'trophy', tekst: 'Slå din egen beste effekt på en varighet.', mal: 1, verdi: (c) => c.rekorder },
  { id: 'uker4', navn: 'Fire uker', ikon: 'calendar-blank', tekst: 'Nå ukemålet fire uker på rad.', mal: 4, verdi: (c) => c.rekke },
  { id: 'uker12', navn: 'Tolv uker', ikon: 'calendar-blank', tekst: 'Nå ukemålet tolv uker på rad.', mal: 12, verdi: (c) => c.rekke },
  { id: 'klatrer', navn: 'Klatrer', ikon: 'mountains', tekst: 'Klatre 1 000 høydemeter på én tur.', mal: 1000, verdi: (c) => c.mestHm, enhet: 'm' },
  { id: 'titusen', navn: 'Ti tusen', ikon: 'mountains', tekst: 'Klatre 10 000 høydemeter til sammen.', mal: 10000, verdi: (c) => c.hm, enhet: 'm' },
  { id: 'sterkere', navn: 'Sterkere', ikon: 'trend-up', tekst: 'Få høyere FTP etter en test eller et FTP-funn.', mal: 1, verdi: (c) => c.ftpOpp },
  { id: 'plantro', navn: 'Plantro', ikon: 'flag-checkered', tekst: 'Gjør alle øktene i ei planuke.', mal: 1, verdi: (c) => c.fulleUker },
];

/** Ukemålet i minutter: planens økter den uka (uten dager du er borte), ellers ditt eget mål. */
export function ukemaal(plan, mandag, eget = STANDARD_UKEMAAL) {
  const w = plan?.uker?.find((u) => u.start === mandag);
  if (w) {
    const min = w.okter.filter((s) => s.type !== 'mal' && !erBorte(s)).reduce((a, s) => a + (s.minutter || 0), 0);
    if (min > 0) return { min, kilde: 'plan' };
  }
  return { min: eget || STANDARD_UKEMAAL, kilde: 'eget' };
}

/** Uker på rad med ukemålet nådd. Inneværende uke teller bare når målet allerede er nådd. */
export function rekkeFra(ukeMin, mandag, maal) {
  let n = 0;
  let m = mandag;
  if ((ukeMin.get(m) || 0) >= maal(m)) n++;
  m = addDays(m, -7);
  while ((ukeMin.get(m) || 0) >= maal(m) && (ukeMin.get(m) || 0) > 0) { n++; m = addDays(m, -7); }
  return n;
}

export function trinn(xp) {
  let n = 1;
  let gulv = 0;
  let behov = 1000;
  while (xp >= gulv + behov) { gulv += behov; n++; behov = 1000 + 250 * (n - 1); }
  return { trinn: n, inn: xp - gulv, behov, andel: (xp - gulv) / behov };
}

/**
 * Status for merker, XP, ukemål og rekke.
 * rides: app.rides (nyeste først er greit). ftpHistory: app.ftpHistory.
 */
export function status({ rides = [], ftpHistory = [], plan = null, eget = STANDARD_UKEMAAL, idag = isoDate() }) {
  const ekte = rides.filter((r) => !r.simulert && r.startedAt).sort((a, b) => a.startedAt - b.startedAt);
  const maalCache = new Map();
  const maal = (m) => { if (!maalCache.has(m)) maalCache.set(m, ukemaal(plan, m, eget).min); return maalCache.get(m); };
  const c = { antall: 0, sek: 0, lengste: 0, mestKj: 0, ramptester: 0, systemer: new Set(), svar: 0, rekorder: 0, rekke: 0, mestHm: 0, hm: 0, ftpOpp: 0, fulleUker: 0 };
  const ukeMin = new Map();
  const best = {};
  const oppnadd = {};
  let xp = 0;
  const sjekk = (t, rideId) => {
    for (const m of MERKER) if (!oppnadd[m.id] && m.verdi(c) >= m.mal) oppnadd[m.id] = { t, rideId };
  };
  for (const r of ekte) {
    const sek = r.stats?.durationS || 0;
    c.antall++;
    c.sek += sek;
    c.lengste = Math.max(c.lengste, sek);
    c.mestKj = Math.max(c.mestKj, r.stats?.kj || 0);
    if (r.workout?.meta?.family === 'ramptest') c.ramptester++;
    const sys = systemOf(r);
    if (sys && SYSTEMS.includes(sys)) c.systemer.add(sys);
    if (r.feedback) c.svar++;
    const hm = r.rute?.hm || 0;
    c.mestHm = Math.max(c.mestHm, hm);
    c.hm += hm;
    const mm = r.stats?.mmp;
    if (mm) {
      let ny = false;
      for (const [d, w] of Object.entries(mm)) { if (best[d] && w > best[d]) ny = true; if (!best[d] || w > best[d]) best[d] = w; }
      if (ny) c.rekorder++;
    }
    const m = mondayOf(lokalDato(r.startedAt));
    ukeMin.set(m, (ukeMin.get(m) || 0) + sek / 60);
    c.rekke = Math.max(c.rekke, rekkeFra(ukeMin, m, maal));
    xp += Math.round(sek / 60) * XP_PER_MIN + (r.planSession ? XP_PLANOKT : 0);
    sjekk(r.startedAt, r.id);
  }
  // FTP opp og fulle planuker hører ikke til én økt.
  for (let i = 1; i < ftpHistory.length; i++) {
    if (ftpHistory[i].ftp > ftpHistory[i - 1].ftp && ftpHistory[i].kilde !== 'manuell') { c.ftpOpp = 1; sjekk(ftpHistory[i].t, null); break; }
  }
  for (const w of plan?.uker || []) {
    const okter = w.okter.filter((s) => s.type !== 'mal' && !erBorte(s));
    if (okter.length && okter.every((s) => s.status === 'gjort')) {
      c.fulleUker++;
      sjekk(Date.parse(okter.map((s) => s.dato).sort().pop() + 'T20:00'), null);
      break;
    }
  }
  const merker = MERKER.map((m) => ({
    id: m.id, navn: m.navn, ikon: m.ikon, tekst: m.tekst, mal: m.mal, enhet: m.enhet || '',
    verdi: Math.min(m.mal, m.verdi(c)),
    andel: Math.min(1, m.verdi(c) / m.mal),
    oppnadd: oppnadd[m.id] || null,
  }));
  xp += merker.filter((m) => m.oppnadd).length * XP_MERKE;
  const denne = mondayOf(idag);
  const ukeMaal = ukemaal(plan, denne, eget);
  return {
    merker,
    xp,
    trinn: trinn(xp),
    uke: { mandag: denne, min: Math.round(ukeMin.get(denne) || 0), maal: ukeMaal.min, kilde: ukeMaal.kilde },
    rekke: rekkeFra(ukeMin, denne, maal),
    beste: c.rekke,
  };
}

/** Merker som ble tatt med akkurat denne økta. */
export function nyeMerker(st, rideId) {
  return st.merker.filter((m) => m.oppnadd?.rideId === rideId);
}
