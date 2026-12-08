// Analyse av all trening (Tråkk-økter + Garmin-aktiviteter via intervals.icu) og helsedata.
// Rene funksjoner uten DOM, så de kan testes i Node.
import { isoDate, addDays, mondayOf, daysBetween, mean } from '../util.js';

// ---------- idretter ----------

export const KATEGORIER = [
  { id: 'sykkel', navn: 'Sykkel' },
  { id: 'fotball', navn: 'Fotball' },
  { id: 'lop', navn: 'Løping' },
  { id: 'styrke', navn: 'Styrke' },
  { id: 'annet', navn: 'Annet' },
];

const TYPE_KAT = {
  Ride: 'sykkel', VirtualRide: 'sykkel', GravelRide: 'sykkel', MountainBikeRide: 'sykkel', EBikeRide: 'sykkel',
  EMountainBikeRide: 'sykkel', TrackRide: 'sykkel', Velomobile: 'sykkel', Handcycle: 'sykkel',
  Soccer: 'fotball',
  Run: 'lop', VirtualRun: 'lop', TrailRun: 'lop',
  WeightTraining: 'styrke', Crossfit: 'styrke', HighIntensityIntervalTraining: 'styrke', Workout: 'styrke',
};
export const kategori = (type) => TYPE_KAT[type] || 'annet';

const TYPE_NAVN = {
  Ride: 'Sykling', VirtualRide: 'Sykling inne', GravelRide: 'Grus', MountainBikeRide: 'Terrengsykling', EBikeRide: 'Elsykkel',
  TrackRide: 'Bane', Soccer: 'Fotball', Run: 'Løping', VirtualRun: 'Løping inne', TrailRun: 'Terrengløp', Walk: 'Gåtur',
  Hike: 'Fottur', Swim: 'Svømming', OpenWaterSwim: 'Svømming ute', NordicSki: 'Langrenn', BackcountrySki: 'Topptur',
  AlpineSki: 'Alpint', Snowboard: 'Snøbrett', IceSkate: 'Skøyter', WeightTraining: 'Styrke', Crossfit: 'Crossfit',
  HighIntensityIntervalTraining: 'HIIT', Workout: 'Trening', Yoga: 'Yoga', Pilates: 'Pilates', Rowing: 'Roing',
  VirtualRow: 'Roing inne', Elliptical: 'Ellipse', StairStepper: 'Trappemaskin', Tennis: 'Tennis', Padel: 'Padel',
  Badminton: 'Badminton', Squash: 'Squash', Golf: 'Golf', Other: 'Annet',
};
export const typeNavn = (t) => TYPE_NAVN[t] || String(t || 'Aktivitet').replace(/([a-z])([A-Z])/g, '$1 $2');

/** Lokal tid fra intervals.icu («2026-12-08T17:30:00», uten tidssone) som millisekunder. */
function lokalTid(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s || '');
  if (!m) return NaN;
  return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime();
}

// ---------- intensitet i tre soner (Seiler) ----------

/** Sekunder i [under LT1, mellom tersklene, over LT2] fra effektsoner (Coggan) eller pulssoner. */
export function treSoner(a) {
  const pz = Array.isArray(a.icu_zone_times) ? a.icu_zone_times.filter((z) => /^Z\d$/.test(z.id)) : [];
  if (pz.length && pz.some((z) => z.secs > 0)) {
    const out = [0, 0, 0];
    for (const z of pz) { const n = +z.id.slice(1); out[n <= 2 ? 0 : n <= 4 ? 1 : 2] += z.secs || 0; }
    return out;
  }
  const hz = Array.isArray(a.icu_hr_zone_times) ? a.icu_hr_zone_times : [];
  if (hz.length && hz.some((s) => s > 0)) {
    const out = [0, 0, 0];
    hz.forEach((s, i) => { out[i <= 1 ? 0 : i <= 3 ? 1 : 2] += s || 0; });
    return out;
  }
  return null;
}

/** Samme inndeling for en Tråkk-økt: watt som andel av FTP (Z1–2 < 75 %, Z3–4 < 105 %). */
export function treSonerFraWatt(samples = [], ftp = 200) {
  const out = [0, 0, 0];
  for (const x of samples) {
    if (!(x.power > 0)) continue;
    const f = x.power / ftp;
    out[f < 0.75 ? 0 : f < 1.05 ? 1 : 2]++;
  }
  return out;
}

// ---------- sammenslåing ----------

/**
 * Én liste med all trening. Samme økt telles én gang:
 * Tråkk-økter lastet opp til intervals.icu (external_id «trakk-…») og innendørsøkter
 * som klokka tok opp samtidig (start innen 20 minutter), hentes bare fra Tråkk.
 * Simulerte økter er prøveturer og telles ikke.
 */
export function slaSammen(trakk = [], icuAkt = []) {
  const ekte = trakk.filter((r) => !r.simulert && r.startedAt);
  const ids = new Set(ekte.map((r) => r.id));
  const out = ekte.map((r) => ({
    id: 't-' + r.id, kilde: 'Tråkk', rideId: r.id, start: r.startedAt, dato: isoDate(new Date(r.startedAt)),
    type: 'VirtualRide', kat: 'sykkel', inne: true, navn: r.workout?.name || 'Tråkk-økt',
    sek: r.stats?.durationS || 0, last: r.stats?.tss || 0, puls: r.stats?.avgHr || null, watt: r.stats?.np || null,
    soner: r.stats?.soner3 || (r.samples ? treSonerFraWatt(r.samples, r.ftp) : null), eftp: null, km: null,
  }));
  for (const a of icuAkt) {
    if (!a?.type || !a.start_date_local) continue;
    const ext = a.external_id || '';
    if (ext.startsWith('trakk-') && ids.has(ext.slice(6))) continue;
    const start = lokalTid(a.start_date_local);
    const kat = kategori(a.type);
    if (kat === 'sykkel' && ekte.some((r) => Math.abs(r.startedAt - start) < 20 * 60000)) continue;
    out.push({
      id: 'i-' + a.id, kilde: a.source === 'GARMIN_CONNECT' ? 'Garmin' : kildeNavn(a.source), icuId: a.id, start,
      dato: a.start_date_local.slice(0, 10), type: a.type, kat, inne: !!a.trainer || /^Virtual/.test(a.type),
      navn: a.name || typeNavn(a.type), sek: a.moving_time || a.elapsed_time || 0, last: a.icu_training_load || 0,
      puls: a.average_heartrate ? Math.round(a.average_heartrate) : null, watt: a.icu_weighted_avg_watts || null,
      soner: treSoner(a), eftp: a.icu_rolling_ftp || null, km: a.distance ? a.distance / 1000 : null, rpe: a.icu_rpe || null,
    });
  }
  return out.sort((x, y) => x.start - y.start);
}

const KILDER = { UPLOAD: 'Opplastet', MANUAL: 'Manuell', ZWIFT: 'Zwift', WAHOO: 'Wahoo', POLAR: 'Polar', SUUNTO: 'Suunto', COROS: 'Coros', OAUTH_CLIENT: 'App' };
const kildeNavn = (s) => KILDER[s] || (s ? s[0] + s.slice(1).toLowerCase() : 'intervals.icu');

// ---------- belastning og form (Banister / Coggan) ----------

/**
 * Fitness (CTL, 42 dager), tretthet (ATL, 7 dager) og form (TSB = CTL − ATL) per dag.
 * Startverdier hentes fra intervals.icu dagen før første aktivitet hvis de finnes.
 */
export function formKurve(akts, { fra, til = isoDate(), helse = [] } = {}) {
  const last = new Map();
  for (const a of akts) last.set(a.dato, (last.get(a.dato) || 0) + (a.last || 0));
  const forste = akts.length ? akts[0].dato : fra;
  const start = !fra || forste < fra ? forste : fra;
  if (!start) return [];
  const seed = helse.find((h) => h.id === addDays(start, -1));
  let ctl = seed?.ctl ?? 0;
  let atl = seed?.atl ?? 0;
  const out = [];
  for (let d = start; d <= til; d = addDays(d, 1)) {
    const l = last.get(d) || 0;
    ctl += (l - ctl) / 42;
    atl += (l - atl) / 7;
    if (!fra || d >= fra) out.push({ dato: d, last: l, ctl, atl, tsb: ctl - atl });
  }
  return out;
}

/** Timer og belastning per uke (mandag–søndag) og idrett, eldste uke først. */
export function ukevolum(akts, { uker = 16, idag = isoDate() } = {}) {
  const forste = addDays(mondayOf(idag), -7 * (uker - 1));
  const rows = [];
  for (let i = 0; i < uker; i++) {
    const uke = addDays(forste, 7 * i);
    rows.push({ uke, sek: Object.fromEntries(KATEGORIER.map((k) => [k.id, 0])), last: 0, okter: 0 });
  }
  for (const a of akts) {
    if (a.dato < forste || a.dato > idag) continue;
    const r = rows[Math.floor(daysBetween(forste, a.dato) / 7)];
    if (!r) continue;
    r.sek[a.kat] = (r.sek[a.kat] || 0) + a.sek;
    r.last += a.last || 0;
    r.okter++;
  }
  for (const r of rows) r.totalSek = Object.values(r.sek).reduce((x, y) => x + y, 0);
  return rows;
}

/** Fordeling av tid i tre intensitetssoner i en periode. */
export function fordeling(akts, { fra, til = isoDate(), kat = null } = {}) {
  const sek = [0, 0, 0];
  let n = 0;
  for (const a of akts) {
    if (a.dato < fra || a.dato > til || !a.soner || (kat && a.kat !== kat)) continue;
    a.soner.forEach((s, i) => { sek[i] += s; });
    n++;
  }
  const tot = sek[0] + sek[1] + sek[2];
  return { sek, n, andeler: tot ? sek.map((s) => s / tot) : null };
}

// ---------- helse: grunnlinje og normalområde ----------

export const HELSE = {
  hrv: { navn: 'HRV', enhet: 'ms', ln: true, retning: 'opp', des: 0 },
  restingHR: { navn: 'Hvilepuls', enhet: 'slag/min', retning: 'ned', gulv: 2, des: 0 },
  sleepSecs: { navn: 'Søvn', enhet: 't', retning: 'opp', des: 1, skala: 1 / 3600 },
  weight: { navn: 'Vekt', enhet: 'kg', des: 1 },
  vo2max: { navn: 'VO₂maks', enhet: 'ml/kg/min', retning: 'opp', des: 0 },
  steps: { navn: 'Skritt', enhet: 'per dag', retning: 'opp', des: 0 },
};

const sd = (xs) => { const m = mean(xs); return xs.length > 1 ? Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1)) : 0; };

/**
 * Trend for ett helsemål: siste verdi, 7-dagers snitt og normalområde fra de 60 dagene før.
 * Normalområdet er snitt ± en halv standardavvik (minste meningsfulle endring), for HRV regnet
 * på ln(rMSSD) slik Plews mfl. anbefaler. Status gis bare med nok data (3 av 7 og 14 av 60 dager).
 */
export function trend(rader, key, { idag = isoDate(), base = 60, kort = 7, visDager = 90 } = {}) {
  const def = HELSE[key] || {};
  const sk = def.skala || 1;
  const serie = rader
    .filter((r) => r.id && r.id <= idag && r[key] != null && r[key] > 0)
    .map((r) => ({ dato: r.id, v: r[key] * sk }))
    .sort((a, b) => (a.dato < b.dato ? -1 : 1));
  if (!serie.length) return null;
  const f = def.ln ? Math.log : (x) => x;
  const inv = def.ln ? Math.exp : (x) => x;
  const kortFra = addDays(idag, -(kort - 1));
  const baseFra = addDays(idag, -(base + kort - 1));
  const kortV = serie.filter((p) => p.dato >= kortFra).map((p) => f(p.v));
  const baseV = serie.filter((p) => p.dato >= baseFra && p.dato < kortFra).map((p) => f(p.v));
  const m = mean(baseV);
  const swc = Math.max(0.5 * sd(baseV), def.ln ? 0 : (def.gulv || 0));
  let status = null;
  const m7 = kortV.length ? mean(kortV) : null;
  if (kortV.length >= 3 && baseV.length >= 14) status = m7 < m - swc ? 'lav' : m7 > m + swc ? 'hoy' : 'normal';
  const visFra = addDays(idag, -(visDager - 1));
  const vis = serie.filter((p) => p.dato >= visFra).map((p) => {
    const vind = serie.filter((q) => q.dato <= p.dato && q.dato >= addDays(p.dato, -(kort - 1))).map((q) => f(q.v));
    return { ...p, snitt7: inv(mean(vind)) };
  });
  return {
    key, ...def,
    siste: serie[serie.length - 1],
    snitt7: m7 != null ? inv(m7) : null,
    normal: baseV.length >= 14 ? { lav: inv(m - swc), hoy: inv(m + swc), snitt: inv(m), n: baseV.length } : null,
    status,
    serie: vis,
  };
}

// ---------- dagsform ----------

const r0 = (v) => Math.round(v);
const t1 = (v) => (Math.round(v * 10) / 10).toString().replace('.', ',');

/**
 * Samlet råd for i dag fra HRV, hvilepuls, søvn og form. Rådet er veiledende:
 * HRV-styrt trening (rolig når HRV er lav) har gitt like god eller bedre framgang enn fast plan.
 */
export function dagsform({ hrv, hvilepuls, sovn, form, idag = isoDate() } = {}) {
  const g = [];
  if (hrv?.status === 'lav') g.push({ id: 'hrv', minus: true, tekst: `HRV-snittet de siste 7 dagene er ${r0(hrv.snitt7)} ms, under normalområdet ditt på ${r0(hrv.normal.lav)}–${r0(hrv.normal.hoy)} ms.`, kilder: ['plews2013', 'kiviniemi2007'] });
  else if (hrv?.status) g.push({ id: 'hrv', minus: false, tekst: `HRV-snittet de siste 7 dagene er ${r0(hrv.snitt7)} ms, ${hrv.status === 'hoy' ? 'over' : 'innenfor'} normalområdet ditt (${r0(hrv.normal.lav)}–${r0(hrv.normal.hoy)} ms).`, kilder: ['plews2013'] });
  if (hvilepuls?.status === 'hoy') g.push({ id: 'hvilepuls', minus: true, tekst: `Hvilepulsen de siste 7 dagene er ${r0(hvilepuls.snitt7)}, over normalområdet ditt på ${r0(hvilepuls.normal.lav)}–${r0(hvilepuls.normal.hoy)}.`, kilder: ['buchheit2014'] });
  else if (hvilepuls?.status) g.push({ id: 'hvilepuls', minus: false, tekst: `Hvilepulsen de siste 7 dagene er ${r0(hvilepuls.snitt7)}, ${hvilepuls.status === 'lav' ? 'under' : 'innenfor'} normalområdet ditt.`, kilder: ['buchheit2014'] });
  if (sovn?.siste) {
    const inatt = sovn.siste.dato >= addDays(idag, -1) ? sovn.siste.v : null;
    if (inatt != null && inatt < 6) g.push({ id: 'sovn', minus: true, tekst: `Du sov ${t1(inatt)} timer i natt.`, kilder: ['fullagar2015'] });
    else if (sovn.snitt7 != null && sovn.snitt7 < 7) g.push({ id: 'sovn', minus: true, tekst: `Du har sovet ${t1(sovn.snitt7)} timer i snitt de siste 7 nettene. Anbefalt er minst 7.`, kilder: ['watson2015', 'fullagar2015'] });
    else if (sovn.snitt7 != null) g.push({ id: 'sovn', minus: false, tekst: `Du har sovet ${t1(sovn.snitt7)} timer i snitt de siste 7 nettene.`, kilder: ['watson2015'] });
  }
  if (form) {
    if (form.tsb < -30) g.push({ id: 'form', minus: true, tekst: `Formtallet er ${r0(form.tsb)}: du har trent mye mer de siste dagene enn du er vant til.`, kilder: ['clarke2013'] });
    else if (form.tsb > 15) g.push({ id: 'form', minus: false, tekst: `Formtallet er +${r0(form.tsb)}: du er uthvilt.`, kilder: ['clarke2013'] });
  }
  if (!g.length) return null;
  const minus = g.filter((x) => x.minus);
  const begge = minus.some((x) => x.id === 'hrv') && minus.some((x) => x.id === 'hvilepuls');
  const niva = minus.length >= 2 || begge ? 'rolig' : minus.length === 1 ? 'forsiktig' : 'klar';
  const TEKST = {
    klar: { tittel: 'Klar for planen', raad: 'Ingen tegn til at kroppen trenger ekstra hvile.' },
    forsiktig: { tittel: 'Kjør planen, men lytt til kroppen', raad: 'Ett tegn på at du ikke er helt restituert. Kjennes oppvarmingen tung, bytt til en rolig tur.' },
    rolig: { tittel: 'Ta det rolig i dag', raad: 'Flere tegn på at kroppen ikke er restituert. En rolig tur eller hvile gir mer i dag enn en hard økt.' },
  };
  return { niva, ...TEKST[niva], grunner: g, kilder: [...new Set(g.flatMap((x) => x.kilder))] };
}

// ---------- FTP fra intervals.icu ----------

/** eFTP fra den nyeste sykkeløkta med effekt de siste 14 dagene, hvis den avviker minst 3 % fra FTP-en i Tråkk. */
export function eftpForslag(akts, ftp, idag = isoDate()) {
  const nyeste = akts.filter((a) => a.eftp && a.kat === 'sykkel' && daysBetween(a.dato, idag) <= 14).pop();
  if (!nyeste || !ftp) return null;
  const diff = (nyeste.eftp - ftp) / ftp;
  if (Math.abs(diff) < 0.03) return null;
  return { eftp: Math.round(nyeste.eftp), dato: nyeste.dato, diff };
}

// ---------- signaler til stagnasjonshjelperen ----------

/** Tegn i Garmin-dataene som peker mot en årsak. Samme form som detectSignals(). */
export function helseSignaler({ akts = [], kurve = [], hrv, hvilepuls, sovn, idag = isoDate() } = {}) {
  const sig = [];
  if (hrv?.status === 'lav') sig.push({ id: 'hrv_lav', tekst: 'HRV har ligget under normalområdet ditt den siste uka (fra Garmin).', vekt: 3 });
  if (hvilepuls?.status === 'hoy') sig.push({ id: 'hvilepuls_hoy', tekst: 'Hvilepulsen har ligget over normalområdet ditt den siste uka (fra Garmin).', vekt: 3 });
  if (sovn?.snitt7 != null && sovn.snitt7 < 7) sig.push({ id: 'sovn_lite', tekst: `Du har sovet ${t1(sovn.snitt7)} timer i snitt den siste uka (fra Garmin).`, vekt: 2 });
  const siste14 = kurve.filter((p) => p.dato > addDays(idag, -14));
  if (siste14.length >= 10 && mean(siste14.map((p) => p.tsb)) < -25) sig.push({ id: 'form_lav', tekst: 'Formtallet har ligget under −25 i to uker: mye belastning uten lettere dager.', vekt: 2 });
  const na = kurve.find((p) => p.dato === idag);
  const for42 = kurve.find((p) => p.dato === addDays(idag, -42));
  if (na && for42 && for42.ctl > 10 && na.ctl <= for42.ctl * 1.03) sig.push({ id: 'ctl_flat', tekst: `Fitness (CTL) har stått stille på seks uker: ${r0(for42.ctl)} da, ${r0(na.ctl)} nå.`, vekt: 2 });
  const annen = (fra, til) => akts.filter((a) => a.kat !== 'sykkel' && a.dato > fra && a.dato <= til).reduce((s, a) => s + a.sek, 0) / 3600;
  const naa = annen(addDays(idag, -28), idag);
  const foer = annen(addDays(idag, -56), addDays(idag, -28));
  if (naa >= 8 && naa > foer * 1.3) sig.push({ id: 'annen_okt', tekst: `Du har trent ${t1(naa)} timer annen trening de siste fire ukene, mot ${t1(foer)} timer fireukersperioden før.`, vekt: 2 });
  return sig;
}
