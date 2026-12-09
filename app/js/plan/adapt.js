// Dynamisk plan: justerer de kommende øktene etter dagsform, hvordan øktene kjentes, annen trening,
// dager du er borte og hva du synes er gøy.
//
// tilpassPlan() er en ren funksjon. Den nullstiller først alle automatiske endringer på økter som ikke
// er kjørt, og regner dem så ut på nytt fra planen og dataene. Resultatet avhenger bare av inndataene,
// så det kan kjøres hver gang noe endrer seg uten at justeringene hoper seg opp. En økt som er kjørt,
// beholder endringen den ble kjørt med. En økt du har angret en endring på, er låst og røres ikke.
import { FAMILIES, SYSTEM_NAVN } from './library.js';
import { SLOT_FAMILIES } from './engine.js';
import { addDays, mondayOf, weekday, DAGER } from '../util.js';

const BASE = ['familie', 'slot', 'type', 'minutter', 'nivaaOffset', 'tittel', 'hvorfor', 'kilder', 'valgt'];
const HARD = new Set(['S2', 'S3', 'test']);
const kopi = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const til15 = (m) => Math.round(m / 15) * 15;

export const erHard = (s) => s.type === 'test' || HARD.has(s.slot);
const erRolig = (s) => s.type === 'okt' && (s.slot === 'S1' || s.slot === 'R');
/** Økter som ikke skal kjøres der de står (borte eller flyttet bort). */
export const erBorte = (s) => s.tilpasset?.kind === 'borte' || s.tilpasset?.kind === 'flyttet_bort';

export const FRAVAER = [
  { id: 'syk', navn: 'Syk' },
  { id: 'reise', navn: 'Reise' },
  { id: 'skade', navn: 'Skade' },
  { id: 'annet', navn: 'Annet' },
];

/** Fjern automatiske endringer fra ei økt (brukes før manuelle endringer og ved angre). */
export function tilbakestill(s) {
  if (s.base) {
    for (const k of BASE) { if (s.base[k] === undefined || s.base[k] === null) delete s[k]; else s[k] = s.base[k]; }
    delete s.base;
  }
  delete s.tilpasset;
}

function navnPa(s) {
  if (s.type === 'test') return 'Ramptest';
  return FAMILIES[s.familie]?.navn || s.tittel || 'Økt';
}

function sikreBase(s) {
  if (!s.base) s.base = Object.fromEntries(BASE.map((k) => [k, kopi(s[k] ?? null)]));
}

function merk(s, kind, tekst, kilder = [], ekstra = {}) {
  const fra = s.tilpasset?.fra || { navn: navnPa(s.base || s), minutter: (s.base || s).minutter };
  s.tilpasset = {
    ...s.tilpasset, ...ekstra,
    kind: s.tilpasset?.kind && kind === 'lettere' ? s.tilpasset.kind : kind,
    fra,
    grunner: [...(s.tilpasset?.grunner || []), { tekst, kilder }],
  };
}

function endre(s, felt, kind, tekst, kilder = [], ekstra = {}) {
  sikreBase(s);
  merk(s, kind, tekst, kilder, ekstra);
  Object.assign(s, felt);
}

function settFamilie(s, fam) {
  const f = FAMILIES[fam];
  return { familie: fam, tittel: f.navn, hvorfor: f.hvorfor, kilder: f.kilder, valgt: [] };
}

function innhold(s) {
  const b = s.base || s;
  return Object.fromEntries(BASE.map((k) => [k, kopi(b[k] ?? null)]));
}

function dagNavn(dato, idag) {
  if (dato === idag) return 'i dag';
  if (dato === addDays(idag, 1)) return 'i morgen';
  if (dato === addDays(idag, -1)) return 'i går';
  return DAGER[weekday(dato)].toLowerCase();
}

/**
 * plan: planen (endres på stedet).
 * ctx: { idag, rides, akts (aktiviteter fra Garmin/intervals.icu, ikke Tråkk), folelse {icuId: {rpe}},
 *        dagsform {niva, tittel, grunner, kilder} | null, tsb (form i dag) | null, funScores }
 * Returnerer { endringer: [{ id, dato, kind, tittel, fra, til, tekst, kilder, partner }] }
 */
export function tilpassPlan(plan, ctx) {
  const { idag, rides = [], akts = [], folelse = {}, dagsform = null, tsb = null, funScores = {} } = ctx;
  const uker = plan.uker || [];
  const alle = [];
  for (const w of uker) for (const s of w.okter) alle.push({ w, s });
  const ukeAv = new Map(alle.map(({ w, s }) => [s.id, w]));

  // 1. Nullstill automatiske endringer på økter som ikke er kjørt. En flytting ligger fast når dagen den ble
  //    flyttet fra er passert, eller når den ene av de to øktene er kjørt.
  const perId = new Map(alle.map(({ s }) => [s.id, s]));
  const behold = (s) => {
    const t = s.tilpasset;
    const p = t?.partner ? perId.get(t.partner) : null;
    if (!p) return false;
    if (p.status === 'gjort') return true;
    return (t.kind === 'flyttet' ? t.fraDato : s.dato) < idag;
  };
  for (const { s } of alle) if (s.status !== 'gjort' && !s.laast && !behold(s)) tilbakestill(s);

  const fri = (s) => s.status === 'planlagt' && !s.laast && s.type !== 'mal' && !erBorte(s);
  const kommende = (s) => s.dato >= idag && fri(s);

  // Datoer med hard belastning: harde planøkter, harde Tråkk-økter og hard annen trening.
  const hardeDatoer = new Map();
  const leggTil = (d, n = 1) => hardeDatoer.set(d, (hardeDatoer.get(d) || 0) + n);
  for (const { s } of alle) if (erHard(s) && s.status !== 'hoppet') leggTil(s.dato);
  for (const r of rides) {
    if (r.simulert) continue;
    const d = isoLokal(r.startedAt);
    if ((r.stats?.if ?? 0) >= 0.85 && !alle.some(({ s }) => s.rideId === r.id && erHard(s))) leggTil(d);
  }
  const hardAnnen = akts.filter((a) => annenHard(a, folelse));
  for (const a of hardAnnen) leggTil(a.dato);
  const hardNaer = (dato, unntak) => [-1, 1].some((k) => {
    const d = addDays(dato, k);
    return (hardeDatoer.get(d) || 0) - (unntak === d ? 1 : 0) > 0;
  });

  // Finn en rolig økt senere samme uke som en hard økt kan flyttes til.
  const finnMal = (fra) => {
    const w = ukeAv.get(fra.id);
    if (!w || w.type === 'konkurranse') return null;
    return w.okter.find((t) => t !== fra && t.dato > fra.dato && t.dato >= idag && kommende(t) && erRolig(t) && !t.base && !hardNaer(t.dato, fra.dato)) || null;
  };

  // Flytt det harde innholdet fra «fra» til «mal». «fra» blir rolig (i dag) eller står som flyttet (tidligere / borte).
  const flytt = (fra, mal, tekstMal, kilderMal, fraFelt, kindFra, tekstFra, kilderFra) => {
    const c = innhold(fra);
    endre(mal, c, 'flyttet', tekstMal, kilderMal, { partner: fra.id, fraDato: fra.dato });
    if (fraFelt) endre(fra, fraFelt, kindFra, tekstFra, kilderFra, { partner: mal.id, til: mal.dato });
    else merk(fra, kindFra, tekstFra, kilderFra, { partner: mal.id, til: mal.dato });
    leggTil(mal.dato);
    leggTil(fra.dato, -1);
  };

  const rolig = (s, min) => {
    const m = Math.max(30, Math.min(60, til15(min)));
    return { ...settFamilie(s, m <= 40 ? 'restitusjon' : 'utholdenhet'), slot: m <= 40 ? 'R' : 'S1', type: 'okt', minutter: m, nivaaOffset: -1 };
  };

  // ---------- R0: dager du er borte ----------
  const borte = (plan.borte || []).filter((b) => b.til >= addDays(idag, -14));
  const borteDag = (d) => borte.find((b) => d >= b.fra && d <= b.til);
  for (const { s } of alle) {
    if (s.status !== 'planlagt' || s.laast || s.type === 'mal' || s.dato < addDays(idag, -6)) continue;
    const b = borteDag(s.dato);
    if (!b) continue;
    const grunn = FRAVAER.find((f) => f.id === b.grunn)?.navn.toLowerCase() || 'borte';
    merk(s, 'borte', `Du har meldt at du er borte (${grunn}).`, []);
    leggTil(s.dato, erHard(s) ? -1 : 0);
  }
  for (const { s } of alle) {
    if (s.tilpasset?.kind !== 'borte' || !erHard(s) || s.dato < addDays(idag, -3)) continue;
    const b = borteDag(s.dato);
    const w = ukeAv.get(s.id);
    const mal = w?.okter.find((t) => t.dato > b.til && t.dato >= idag && kommende(t) && erRolig(t) && !t.base && !hardNaer(t.dato) && !etterSykdom(t.dato));
    if (mal) {
      endre(mal, innhold(s), 'flyttet', `Flyttet fra ${dagNavn(s.dato, idag)}, da du var borte.`, [], { partner: s.id, fraDato: s.dato });
      s.tilpasset.til = mal.dato;
      s.tilpasset.partner = mal.id;
      leggTil(mal.dato);
    }
  }
  function etterSykdom(d) {
    return borte.some((b) => (b.grunn === 'syk' || b.grunn === 'skade') && d > b.til && d <= addDays(b.til, 2));
  }
  for (const { s } of alle) {
    if (!kommende(s) || !erHard(s) || !etterSykdom(s.dato)) continue;
    const b = borte.find((x) => s.dato > x.til && s.dato <= addDays(x.til, 2));
    endre(s, rolig(s, s.minutter * 0.75), 'roligere', `Første dagene etter at du var ${b.grunn === 'syk' ? 'syk' : 'skadet'}: rolig, så kroppen kommer i gang igjen.`, ['praksis']);
    leggTil(s.dato, -1);
  }

  // ---------- R1: hard økt som ikke ble kjørt de siste dagene ----------
  for (const { s } of alle) {
    if (s.status !== 'planlagt' || s.laast || erBorte(s) || !erHard(s)) continue;
    if (s.dato >= idag || s.dato < addDays(idag, -3) || mondayOf(s.dato) !== mondayOf(idag)) continue;
    // Syklet du likevel den dagen (fri økt i Tråkk eller sykkeltur ute), regnes den ikke som tapt.
    const syklet = rides.some((r) => !r.simulert && isoLokal(r.startedAt) === s.dato && (r.stats?.durationS || 0) >= 1800)
      || akts.some((a) => a.dato === s.dato && a.kat === 'sykkel' && a.sek >= 1800);
    if (syklet) continue;
    const mal = finnMal(s);
    if (!mal) continue;
    flytt(s, mal, `Flyttet fra ${dagNavn(s.dato, idag)}: den ble ikke kjørt, og den harde økta er den viktigste i uka.`, [], null,
      'flyttet_bort', `Ikke kjørt. Flyttet til ${dagNavn(mal.dato, idag)}.`, []);
  }

  const iDag = alle.map((x) => x.s).find((s) => s.dato === idag && kommende(s));

  // ---------- R2: dagsform fra HRV, hvilepuls og søvn ----------
  if (dagsform && iDag) {
    const minus = dagsform.grunner.filter((g) => g.minus).map((g) => g.tekst);
    const hvorfor = minus.length ? minus.join(' ') : dagsform.tittel;
    if (dagsform.niva === 'rolig' && erHard(iDag)) {
      const mal = finnMal(iDag);
      if (mal) {
        flytt(iDag, mal, `Flyttet fra i dag fordi dagsformen var lav.`, dagsform.kilder,
          rolig(iDag, iDag.minutter * 0.75), 'roligere', `Rolig i dag, den harde økta er flyttet til ${dagNavn(mal.dato, idag)}. ${hvorfor}`, dagsform.kilder);
      } else {
        endre(iDag, rolig(iDag, iDag.minutter * 0.75), 'roligere', `Rolig i dag. ${hvorfor} Det er ingen rolig dag senere i uka å flytte den harde økta til, så den utgår.`, dagsform.kilder);
        leggTil(idag, -1);
      }
    } else if (dagsform.niva === 'rolig' && iDag.type === 'okt') {
      const m = Math.max(30, til15(iDag.minutter * 0.75));
      if (m < iDag.minutter) endre(iDag, { minutter: m }, 'kortere', `Kortere i dag. ${hvorfor}`, dagsform.kilder);
    } else if (dagsform.niva === 'forsiktig' && erHard(iDag) && iDag.type === 'okt') {
      endre(iDag, { nivaaOffset: (iDag.nivaaOffset || 0) - 0.5 }, 'lettere', `Litt lettere drag i dag. ${hvorfor}`, dagsform.kilder);
    }
  }

  // ---------- R3: hard annen trening dagen før ----------
  for (const s of alle.map((x) => x.s).filter((x) => (x.dato === idag || x.dato === addDays(idag, 1)) && kommende(x) && erHard(x))) {
    const a = hardAnnen.filter((x) => x.dato === addDays(s.dato, -1)).sort((x, y) => y.last - x.last)[0];
    if (!a) continue;
    const rpe = folelse[a.icuId]?.rpe ?? a.rpe;
    const om = `Du hadde ${a.navn.toLowerCase()} ${dagNavn(a.dato, idag)}${rpe ? ` (anstrengelse ${rpe}/10)` : ''}. Harde intervaller dagen etter annen hard trening gir dårligere kvalitet.`;
    const mal = finnMal(s);
    if (mal) {
      flytt(s, mal, `Flyttet fra ${dagNavn(s.dato, idag)}. ${om}`, ['praksis'],
        rolig(s, s.minutter * 0.75), 'roligere', `Rolig ${dagNavn(s.dato, idag)}, den harde økta er flyttet til ${dagNavn(mal.dato, idag)}. ${om}`, ['praksis']);
    } else if (s.type === 'okt') {
      endre(s, { nivaaOffset: (s.nivaaOffset || 0) - 0.7, minutter: Math.max(FAMILIES[s.familie]?.minMin || 45, til15(s.minutter * 0.85)) }, 'lettere', `Lettere og litt kortere. ${om}`, ['praksis']);
    }
  }

  // ---------- R4: hvordan de siste øktene kjentes ----------
  const fb = rides.filter((r) => r.feedback && !r.simulert && r.startedAt >= Date.parse(addDays(idag, -7)))
    .sort((x, y) => y.startedAt - x.startedAt);
  const tung = (f) => f.opplevelse === 'klarte_ikke' || f.opplevelse === 'svaert_hard' || (f.rpe ?? 0) >= 9;
  const nesteHarde = alle.map((x) => x.s).filter((s) => kommende(s) && erHard(s) && s.type === 'okt').sort((x, y) => (x.dato < y.dato ? -1 : 1));
  const f0 = fb[0]?.feedback;
  const nylig = fb[0] && fb[0].startedAt >= Date.parse(addDays(idag, -3));
  if (nylig && tung(f0) && (f0.opplevelse === 'klarte_ikke' || (fb[1] && tung(fb[1].feedback)))) {
    const s = nesteHarde.find((x) => !x.base);
    if (s) {
      const hva = f0.opplevelse === 'klarte_ikke' ? `Du klarte ikke hele «${fb[0].workout.name}»` : 'De to siste øktene kjentes svært harde';
      endre(s, { nivaaOffset: (s.nivaaOffset || 0) - 0.5 }, 'lettere', `${hva}, så neste harde økt er litt lettere. Nivået for økttypen er også justert ned.`, ['foster2001']);
    }
  } else if (nylig && f0.opplevelse === 'lett' && (fb[1]?.feedback?.opplevelse === 'lett' || (f0.rpe ?? 10) <= 4)
    && (!dagsform || dagsform.niva === 'klar') && (tsb == null || tsb > -10)) {
    const sys = fb[0].workout?.meta?.system || FAMILIES[fb[0].workout?.meta?.family]?.system;
    const s = nesteHarde.find((x) => !x.base && FAMILIES[x.familie]?.system !== sys);
    if (s) endre(s, { nivaaOffset: (s.nivaaOffset || 0) + 0.3 }, 'hardere', 'De siste øktene kjentes lette, så neste harde økt er litt tøffere.', ['praksis']);
  }

  // ---------- R5: mye tretthet samlet (form under −30) ----------
  if (tsb != null && tsb < -30) {
    for (const s of nesteHarde.filter((x) => x.dato <= addDays(idag, 3) && !x.base)) {
      endre(s, { nivaaOffset: (s.nivaaOffset || 0) - 0.5 }, 'lettere', `Formtallet ditt er ${Math.round(tsb)}: mye tretthet har samlet seg, så de nærmeste harde øktene er litt lettere.`, ['clarke2013', 'coggan']);
    }
  }

  // ---------- R6: mer annen trening enn planen regnet med denne uka ----------
  const mandag = mondayOf(idag);
  const ventet = (plan.svar?.annen?.timer || 0) * 60;
  const annenUke = akts.filter((a) => a.dato >= mandag && a.dato <= idag);
  const annenMin = annenUke.reduce((x, a) => x + a.sek / 60, 0);
  const ekstra = annenMin - ventet;
  if (ekstra >= 60) {
    const roligeIgjen = alle.map((x) => x.s).filter((s) => s.dato >= idag && s.dato < addDays(mandag, 7) && kommende(s) && (erRolig(s) || s.slot === 'lang'));
    let kutt = ekstra * 0.5;
    const hvilke = [...new Set(annenUke.map((a) => a.navn.toLowerCase()))].slice(0, 3).join(', ');
    for (const s of roligeIgjen.sort((x, y) => y.minutter - x.minutter)) {
      if (kutt < 15) break;
      const gulv = s.slot === 'lang' ? 60 : 30;
      const ny = Math.max(gulv, til15(s.minutter - Math.min(kutt, s.minutter * 0.4)));
      if (ny >= s.minutter) continue;
      kutt -= s.minutter - ny;
      endre(s, { minutter: ny }, 'kortere', `Du har trent ${Math.round(ekstra / 60 * 10) / 10} timer mer enn planen regnet med denne uka (${hvilke}), så de rolige turene er kortere.`, ['praksis']);
    }
  }

  // ---------- R7: bytt økttyper du har gitt lav gøy-score ----------
  const misliker = plan.svar?.misliker || [];
  for (const { s } of alle) {
    if (!(s.dato > idag) || !fri(s) || s.type !== 'okt' || !SLOT_FAMILIES[s.slot]) continue;
    const g = funScores[s.familie];
    if (g == null || g > 2) continue;
    const sys = FAMILIES[s.familie]?.system;
    const alt = SLOT_FAMILIES[s.slot]
      .filter((id) => id !== s.familie && FAMILIES[id].system === sys && (funScores[id] ?? 3) >= 3)
      .filter((id) => !FAMILIES[id].misliker.some((t) => misliker.includes(t)) && (FAMILIES[id].minMin || 0) <= s.minutter)
      .sort((x, y) => (funScores[y] ?? 3) - (funScores[x] ?? 3))[0];
    if (!alt) continue;
    const gammel = FAMILIES[s.familie].navn;
    endre(s, settFamilie(s, alt), 'ny_type', `Gøy-scoren din for ${gammel.toLowerCase()} er ${String(Math.round(g * 10) / 10).replace('.', ',')} av 5, så du får ${FAMILIES[alt].navn.toLowerCase()} i stedet. Den trener det samme (${(SYSTEM_NAVN[sys] || sys).toLowerCase()}).`, []);
  }

  // ---------- liste over endringene ----------
  const endringer = [];
  for (const { s } of alle) {
    if (!s.tilpasset || s.status === 'gjort' || s.laast) continue;
    const t = s.tilpasset;
    endringer.push({
      id: s.id, dato: s.dato, kind: t.kind, partner: t.partner || null,
      fra: t.fra, til: { navn: navnPa(s), minutter: s.minutter }, tilDato: t.til || null,
      tekst: t.grunner.map((g) => g.tekst).join(' '),
      kilder: [...new Set(t.grunner.flatMap((g) => g.kilder || []))],
    });
  }
  endringer.sort((x, y) => (x.dato < y.dato ? -1 : x.dato > y.dato ? 1 : 0));
  return { endringer };
}

/** Er en aktivitet fra Garmin hard? Bruker din egen vurdering eller klokkas RPE først, ellers belastning og tid i høy sone. */
export function annenHard(a, folelse = {}) {
  const rpe = folelse[a.icuId]?.rpe ?? a.rpe;
  if (rpe != null) return rpe >= 7;
  const sum = a.soner ? a.soner[0] + a.soner[1] + a.soner[2] : 0;
  const hoy = sum ? a.soner[2] / sum : 0;
  return (a.last || 0) >= 90 || (hoy >= 0.1 && a.sek >= 2700);
}

function isoLokal(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Låse ei økt (og partneren) etter «angre», så planen ikke endrer den automatisk igjen. */
export function angre(plan, id) {
  const finn = (x) => { for (const w of plan.uker) for (const s of w.okter) if (s.id === x) return s; return null; };
  const s = finn(id);
  if (!s) return;
  const p = s.tilpasset?.partner ? finn(s.tilpasset.partner) : null;
  for (const x of [s, p]) if (x) { tilbakestill(x); x.laast = true; }
}

export function laasOpp(plan, id) {
  for (const w of plan.uker) for (const s of w.okter) if (s.id === id) delete s.laast;
}
