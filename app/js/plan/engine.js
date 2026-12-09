// Regelmotoren: lager periodeplan, ukeplaner og økter fra svarene i assistenten.
import { FAMILIES, buildWorkout } from './library.js';
import { funWeight } from './progress.js';
import { workoutLoad, seilerDistribution } from '../workout/model.js';
import { addDays, mondayOf, weekday, daysBetween, isoDate, rng, hashString, uid, clamp } from '../util.js';

export const MAL = [
  { id: 'ftp', navn: 'Høyere FTP', tekst: 'Bli sterkere på terskel og holde mer watt over tid.' },
  { id: 'langtur', navn: 'Lange turer og ritt', tekst: 'Gran fondo, Styrkeprøven, lange fjellturer.' },
  { id: 'klatring', navn: 'Bakker og klatring', tekst: 'Lange stigninger i jevnt høyt tempo.' },
  { id: 'ritt', navn: 'Landeveisritt', tekst: 'Rykk, spurter og høy fart i feltet.' },
  { id: 'terreng', navn: 'Terrengsykling', tekst: 'Korte, harde rykk og gjentatte bakker.' },
  { id: 'helse', navn: 'Form og helse', tekst: 'Bedre form og overskudd, og trening som er gøy.' },
];

export const LIKER = [
  { id: 'kort', navn: 'Korte, intense intervaller' },
  { id: 'jevn', navn: 'Lange, jevne drag' },
  { id: 'variasjon', navn: 'Variasjon underveis' },
  { id: 'bakke', navn: 'Bakker og klatring' },
  { id: 'spurt', navn: 'Spurter' },
  { id: 'kadens', navn: 'Kadensøvelser' },
  { id: 'tid', navn: 'Korte økter med mye innhold' },
  { id: 'utfordring', navn: 'Å bli presset til grensen' },
];

export const MISLIKER = [
  { id: 'lang_rolig', navn: 'Lange, rolige økter' },
  { id: 'lange_drag', navn: 'Lange terskeldrag' },
  { id: 'vo2_lange', navn: 'Lange VO2maks-drag' },
  { id: 'ramp', navn: 'Ramptester' },
  { id: 'monotont', navn: 'Ensformige økter' },
  { id: 'kadensovelser', navn: 'Kadensøvelser' },
];

export const FASE_NAVN = {
  grunn: 'Grunnlag',
  oppbygging: 'Oppbygging',
  spesifikk: 'Spesifikk',
  nedtrapping: 'Formtopp',
  videre: 'Videre utvikling',
};

export const MODELL = {
  polarisert: {
    navn: 'Polarisert',
    andeler: [0.8, 0.05, 0.15],
    hvorfor: (a) => `Med ${a.timer} timer i uka er det rom for mye rolig trening. Da gir to til tre harde intervalløkter og resten rolig god effekt på VO2maks, og de rolige øktene tåler du å gjøre mange av.`,
    kilder: ['seiler2010', 'stoggl2014', 'neal2013', 'rosenblat2019', 'oliveira2024'],
  },
  pyramide: {
    navn: 'Pyramide',
    andeler: [0.75, 0.17, 0.08],
    hvorfor: (a) => `Med ${a.timer} timer i uka passer en pyramide: mest rolig, en god del tempo og sweetspot, og litt over terskel. Det er den vanligste fordelingen store deler av året, og et godt grunnlag før de siste ukene blir mer polariserte.`,
    kilder: ['stoggl2015', 'filipas2022'],
  },
  terskel: {
    navn: 'Terskel og sweetspot',
    andeler: [0.5, 0.4, 0.1],
    hvorfor: (a) => `Med ${a.timer} timer i uka gir rolig trening alene for lite stimulus. Mer tid nær terskel (sweetspot og terskel) gir mest igjen per time, og hos mosjonister har slik trening gitt like stor framgang som polarisert trening på mindre tid.`,
    kilder: ['festa2020', 'gibala2012', 'seiler2010'],
  },
};

const FASE_INFO = {
  grunn: { hvorfor: 'Bygger utholdenhet og tåleevne med mye rolig trening og tempo, før de hardeste intervallene kommer.', kilder: ['stoggl2015', 'filipas2022'] },
  oppbygging: { hvorfor: 'Flere og hardere intervaller. Nivåene øker litt fra uke til uke, og hver fjerde uke er lettere.', kilder: ['seiler2013', 'ronnestad2015', 'praksis'] },
  spesifikk: { hvorfor: 'Øktene ligner mest mulig på målet ditt, og fordelingen blir mer polarisert de siste ukene.', kilder: ['filipas2022', 'maunder2021'] },
  nedtrapping: { hvorfor: 'Mindre volum, men samme intensitet og like mange økter. Du blir uthvilt uten å miste formen.', kilder: ['bosquet2007'] },
  videre: { hvorfor: 'Uten måldato går planen i blokker på fire uker: tre uker med økende belastning og én lettere uke med test.', kilder: ['praksis', 'stoggl2015'] },
};

export const SLOT_FAMILIES = {
  S2: ['tempo', 'sweetspot', 'sweetspot_klatring', 'terskel', 'over_under'],
  S3: ['vo2_lange', 'vo2_8min', 'korte_30_15', 'korte_40_20', 'pyramide', 'anaerob', 'mikrostot', 'sprint'],
  S1: ['utholdenhet', 'utholdenhet_bolger', 'utholdenhet_kadens', 'utholdenhet_spurter'],
  lang: ['utholdenhet', 'utholdenhet_bolger', 'utholdenhet_kadens', 'lang_med_tempo'],
};

const PHASE_W = {
  grunn: { tempo: 1.2, sweetspot: 1.2, sweetspot_klatring: 0.9, terskel: 0.45, over_under: 0.35, vo2_8min: 1.0, korte_30_15: 0.75, pyramide: 0.6, vo2_lange: 0.5, korte_40_20: 0.5, anaerob: 0.15, mikrostot: 0.15, sprint: 0.3, lang_med_tempo: 0.6 },
  oppbygging: { tempo: 0.45, sweetspot: 1.0, sweetspot_klatring: 0.9, terskel: 1.2, over_under: 1.0, vo2_lange: 1.0, vo2_8min: 1.0, korte_30_15: 1.1, korte_40_20: 0.9, pyramide: 0.8, anaerob: 0.35, mikrostot: 0.35, sprint: 0.25, lang_med_tempo: 0.9 },
  spesifikk: { tempo: 0.5, sweetspot: 0.9, sweetspot_klatring: 0.9, terskel: 1.1, over_under: 1.0, vo2_lange: 1.0, vo2_8min: 0.9, korte_30_15: 1.1, korte_40_20: 0.9, pyramide: 0.8, anaerob: 0.6, mikrostot: 0.6, sprint: 0.45, lang_med_tempo: 1.0 },
  nedtrapping: { tempo: 0.3, sweetspot: 0.8, sweetspot_klatring: 0.6, terskel: 1.0, over_under: 0.6, vo2_lange: 0.9, vo2_8min: 0.6, korte_30_15: 1.1, korte_40_20: 0.8, pyramide: 0.8, anaerob: 0.3, mikrostot: 0.4, sprint: 0.3, lang_med_tempo: 0.3 },
};
PHASE_W.videre = PHASE_W.oppbygging;

const GOAL_W = {
  ftp: { terskel: 1.4, over_under: 1.2, sweetspot: 1.15, vo2_lange: 1.2, korte_30_15: 1.2, vo2_8min: 1.1, anaerob: 0.5, mikrostot: 0.5, sprint: 0.4 },
  langtur: { tempo: 1.3, sweetspot: 1.3, sweetspot_klatring: 1.1, terskel: 0.9, vo2_8min: 1.2, korte_30_15: 0.9, anaerob: 0.3, mikrostot: 0.3, sprint: 0.3, lang_med_tempo: 1.7 },
  klatring: { sweetspot_klatring: 1.6, terskel: 1.3, sweetspot: 1.1, vo2_lange: 1.2, vo2_8min: 1.2, sprint: 0.3, mikrostot: 0.5, anaerob: 0.6 },
  ritt: { over_under: 1.3, korte_30_15: 1.2, anaerob: 1.3, mikrostot: 1.3, sprint: 1.0, vo2_lange: 1.0, tempo: 0.6 },
  terreng: { mikrostot: 1.5, korte_30_15: 1.3, anaerob: 1.2, over_under: 1.2, sweetspot_klatring: 1.1, sprint: 0.8, tempo: 0.5 },
  helse: { sweetspot: 1.1, sweetspot_klatring: 1.2, pyramide: 1.3, korte_30_15: 1.1, korte_40_20: 1.1, utholdenhet_bolger: 1.3, anaerob: 0.5, mikrostot: 0.6, sprint: 0.6 },
};

const LIKER_NAVN = Object.fromEntries(LIKER.map((x) => [x.id, x.navn.toLowerCase()]));
const MISLIKER_NAVN = Object.fromEntries(MISLIKER.map((x) => [x.id, x.navn.toLowerCase()]));
const MAL_NAVN = Object.fromEntries(MAL.map((x) => [x.id, x.navn]));

// ---------- faser ----------

export function choosePhases(weeks, hasDate) {
  if (!hasDate) return [{ type: 'videre', uker: weeks }];
  if (weeks <= 2) return [{ type: 'nedtrapping', uker: weeks }];
  const taper = weeks >= 8 ? 2 : 1;
  const rest = weeks - taper;
  if (rest <= 4) return [{ type: 'spesifikk', uker: rest }, { type: 'nedtrapping', uker: taper }];
  let spes = clamp(Math.round(rest * 0.25), 2, 6);
  let bygg = clamp(Math.round(rest * 0.35), 3, 12);
  let grunn = rest - spes - bygg;
  if (grunn < 3) { bygg += grunn; grunn = 0; }
  const out = [];
  if (grunn) out.push({ type: 'grunn', uker: grunn });
  out.push({ type: 'oppbygging', uker: bygg }, { type: 'spesifikk', uker: spes }, { type: 'nedtrapping', uker: taper });
  return out;
}

export function chooseModel(a, phase) {
  const h = a.timer;
  if (h <= 5) return 'terskel';
  if (phase === 'grunn') return 'pyramide';
  if (h >= 9 && a.erfaring !== 'ny') return 'polarisert';
  if (h >= 8 && a.erfaring === 'erfaren' && phase === 'spesifikk') return 'polarisert';
  return 'pyramide';
}

/** Antall økter per sone for en uke. */
function weekSlots(a, model, phase, weekType, nDays) {
  const otherHard = a.annen && a.annen.hardhet === 'hard' && (a.annen.timer || 0) >= 2;
  let S2 = 0, S3 = 0;
  if (model === 'terskel') {
    if (nDays <= 2) { S2 = 1; }
    else if (phase === 'grunn') { S2 = 2; }
    else { S2 = nDays >= 4 ? 2 : 1; S3 = 1; }
  } else if (model === 'pyramide') {
    if (phase === 'grunn') { S2 = nDays >= 4 ? 2 : 1; S3 = nDays >= 5 ? 1 : 0; }
    else { S2 = 1; S3 = 1; }
  } else {
    S3 = nDays >= 6 && a.erfaring === 'erfaren' && phase === 'spesifikk' ? 3 : 2;
  }
  let hardMax = a.erfaring === 'ny' || a.mal === 'helse' ? 2 : 3;
  if (otherHard) hardMax -= 1;
  hardMax = Math.min(hardMax, Math.max(1, nDays - 1));
  while (S2 + S3 > hardMax) { if (S2 > S3 || (S2 > 0 && model === 'polarisert')) S2--; else S3--; }
  if (S2 + S3 === 0) S2 = 1;

  if (weekType === 'restitusjon' || weekType === 'test') {
    // Lett uke: én kort hard økt (eller test).
    return { S2: model === 'polarisert' ? 0 : 1, S3: model === 'polarisert' ? 1 : 0 };
  }
  if (weekType === 'nedtrapping') return { S2: S2 > 0 ? 1 : 0, S3: 1 };
  if (weekType === 'konkurranse') return { S2: 0, S3: 1 };
  return { S2, S3 };
}

// ---------- plassering ----------

function combos(arr, k) {
  const out = [];
  const rec = (start, cur) => {
    if (cur.length === k) { out.push(cur.slice()); return; }
    for (let i = start; i < arr.length; i++) { cur.push(arr[i]); rec(i + 1, cur); cur.pop(); }
  };
  rec(0, []);
  return out;
}

function placeHard(days, k, longDay, otherHardDays) {
  const cand = days.filter((d) => d !== longDay);
  if (k <= 0) return [];
  if (cand.length <= k) return cand.slice(0, k);
  let best = null, bestScore = -Infinity;
  const adj = (x, y) => Math.abs(x - y) === 1 || Math.abs(x - y) === 6;
  for (const c of combos(cand, k)) {
    let s = 0;
    for (let i = 0; i < c.length; i++) {
      for (let j = i + 1; j < c.length; j++) if (adj(c[i], c[j])) s -= 10;
      if (longDay != null && adj(c[i], longDay)) s -= 3;
      if (otherHardDays.includes((c[i] + 6) % 7)) s -= 6;
      if (otherHardDays.includes(c[i])) s -= 8;
    }
    const sorted = [...c].sort((x, y) => x - y);
    let minGap = 7;
    for (let i = 1; i < sorted.length; i++) minGap = Math.min(minGap, sorted[i] - sorted[i - 1]);
    s += minGap;
    if (s > bestScore) { bestScore = s; best = c; }
  }
  return best;
}

// ---------- valg av økt ----------

function chooseFamily(slot, ctx) {
  const { a, phase, history, seed, funScores, thisWeek = [], easyWeek = false } = ctx;
  const fams = SLOT_FAMILIES[slot].filter((id) => !(easyWeek && (id === 'utholdenhet_spurter' || id === 'lang_med_tempo')));
  const goal = GOAL_W[a.mal] || {};
  const goalPow = phase === 'spesifikk' ? 2 : phase === 'grunn' ? 0.5 : 1;
  const dislikeMonotone = a.misliker.includes('monotont');
  const r = rng(seed);
  const scored = fams.map((id) => {
    const fam = FAMILIES[id];
    const base = (PHASE_W[phase]?.[id] ?? 1) * Math.pow(goal[id] ?? 1, goalPow);
    let w = base;
    const reasons = [];
    const liked = fam.tags.filter((t) => a.liker.includes(t));
    if (liked.length) { w *= 1 + 0.6 * liked.length; reasons.push(`Du liker ${liked.map((t) => LIKER_NAVN[t]).join(' og ')}.`); }
    const disliked = fam.misliker.filter((t) => a.misliker.includes(t));
    if (disliked.length) w *= 0.3;
    if (dislikeMonotone && fam.tags.includes('variasjon')) w *= 1.4;
    w *= funWeight(funScores, id);
    const lastWeek = history[history.length - 1] || [];
    const twoAgo = history[history.length - 2] || [];
    if (thisWeek.includes(id)) w *= 0.3;
    if (lastWeek.includes(id)) w *= dislikeMonotone ? 0.35 : 0.55;
    else if (twoAgo.includes(id)) w *= dislikeMonotone ? 0.6 : 0.8;
    return { id, base, w: w * (0.88 + 0.24 * r()), reasons, disliked };
  });
  scored.sort((x, y) => y.w - x.w);
  const pick = scored[0];
  const byBase = [...scored].sort((x, y) => y.base - x.base)[0];
  const valgt = [...pick.reasons];
  if (byBase.id !== pick.id && byBase.disliked.length) {
    valgt.push(`Du liker ikke ${byBase.disliked.map((t) => MISLIKER_NAVN[t]).join(' og ')}, så du får ${FAMILIES[pick.id].navn.toLowerCase()} i stedet for ${FAMILIES[byBase.id].navn.toLowerCase()}.`);
  }
  if ((goal[pick.id] ?? 1) > 1.05) valgt.push(`Passer målet ditt: ${MAL_NAVN[a.mal].toLowerCase()}.`);
  const fs = funScores?.[pick.id];
  if (fs != null && fs >= 4) valgt.push('Du har gitt denne økttypen høy gøy-score.');
  return { id: pick.id, valgt };
}

// ---------- hovedfunksjonen ----------

/**
 * a = svarene fra assistenten (se wizard.js)
 * ctx = { levels, funScores, ftp, today }
 */
export function generatePlan(a, ctx = {}) {
  const today = ctx.today || isoDate();
  const startMonday = a.start === 'neste' ? addDays(mondayOf(today), 7) : mondayOf(today);
  const firstDay = a.start === 'neste' ? startMonday : today;
  const hasDate = !!a.malDato && daysBetween(today, a.malDato) >= 7;
  const weeks = hasDate ? Math.max(1, Math.floor(daysBetween(startMonday, a.malDato) / 7) + 1) : 12;
  const phasesRaw = choosePhases(Math.min(weeks, 52), hasDate);

  const days = [...new Set(a.dager)].sort((x, y) => x - y);
  const maxSessions = Math.max(1, Math.floor((a.timer * 60) / 45));
  const useDays = days.length > maxSessions ? pickSpread(days, maxSessions, a.langDag) : days;
  const longDay = useDays.length >= 3 ? (useDays.includes(a.langDag) ? a.langDag : useDays.includes(5) ? 5 : useDays.includes(6) ? 6 : useDays[useDays.length - 1]) : null;
  const otherHardDays = a.annen?.hardhet === 'hard' ? a.annen.dager || [] : [];

  const phases = [];
  let w0 = 0;
  for (const p of phasesRaw) {
    phases.push({
      type: p.type, navn: FASE_NAVN[p.type], startUke: w0 + 1, uker: p.uker,
      modell: p.type === 'nedtrapping' ? null : chooseModel(a, p.type),
      hvorfor: FASE_INFO[p.type].hvorfor, kilder: FASE_INFO[p.type].kilder,
    });
    w0 += p.uker;
  }

  const seedBase = hashString(JSON.stringify([a.mal, a.timer, a.dager, a.liker, a.misliker, a.erfaring]));
  const history = [];
  const out = [];
  let blockWeek = 0;
  const testEvery = a.misliker.includes('ramp') ? 8 : 4;
  let weeksSinceTest = a.ftpKjent ? 0 : 99;
  let weekNo = 0;

  for (const ph of phases) {
    for (let i = 0; i < ph.uker; i++) {
      weekNo++;
      const monday = addDays(startMonday, (weekNo - 1) * 7);
      const isLastWeek = hasDate && weekNo === weeks;
      let type = 'belastning';
      let factor;
      if (ph.type === 'nedtrapping') {
        type = isLastWeek ? 'konkurranse' : 'nedtrapping';
        factor = isLastWeek ? 0.5 : 0.7;
      } else {
        blockWeek++;
        if (blockWeek % 4 === 0) { type = 'restitusjon'; factor = 0.6; }
        else factor = [0.85, 0.93, 1.0][(blockWeek - 1) % 4];
      }
      weeksSinceTest++;
      const wantTest = ph.type !== 'nedtrapping' && ((weekNo === 1 && !a.ftpKjent) || (type === 'restitusjon' && weeksSinceTest >= testEvery));
      if (wantTest) { if (type === 'belastning') factor = Math.min(factor, 0.9); weeksSinceTest = 0; }

      const model = ph.modell || 'pyramide';
      const slots = weekSlots(a, model, ph.type === 'nedtrapping' ? 'spesifikk' : ph.type, type, useDays.length);
      const minutes = Math.round(a.timer * 60 * factor);
      const offset = type === 'restitusjon' ? -1 : type === 'nedtrapping' || type === 'konkurranse' ? 0 : [0, 0.3, 0.6][(blockWeek - 1) % 4] ?? 0;
      const challenge = a.liker.includes('utfordring') ? 0.4 : 0;

      // Dager denne uka (dropp dager som allerede er passert og dager etter målet).
      const eventDay = isLastWeek ? weekday(a.malDato) : null;
      let wkDays = useDays.filter((d) => addDays(monday, d) >= firstDay);
      if (eventDay != null) wkDays = wkDays.filter((d) => d < eventDay);

      const sessions = [];
      const hardCount = Math.min(slots.S2 + slots.S3, Math.max(0, wkDays.length - (longDay != null && wkDays.includes(longDay) ? 1 : 0)));
      const ld = type === 'konkurranse' ? null : wkDays.includes(longDay) ? longDay : null;
      let hardDays = placeHard(wkDays, hardCount, ld, otherHardDays).sort((x, y) => x - y);
      // Åpnere dagen før målet.
      let openerDay = null;
      if (type === 'konkurranse' && eventDay != null) {
        const cands = wkDays.filter((d) => d >= eventDay - 2).sort((x, y) => y - x);
        openerDay = cands[0] ?? null;
        hardDays = hardDays.filter((d) => d !== openerDay && (openerDay == null || d < openerDay - 1));
      }

      const weekFams = [];
      let hardIdx = 0;
      let testPlaced = false;
      const slotList = [...Array(slots.S3).fill('S3'), ...Array(slots.S2).fill('S2')];
      for (const d of wkDays) {
        const dato = addDays(monday, d);
        let slot;
        if (d === openerDay) slot = 'apnere';
        else if (hardDays.includes(d)) slot = slotList[hardIdx++] || 'S2';
        else if (d === ld) slot = 'lang';
        else slot = type === 'konkurranse' || otherHardDays.includes((d + 6) % 7) ? 'R' : 'S1';

        // Testen erstatter den første harde økta i testuka.
        if (wantTest && !testPlaced && (slot === 'S3' || slot === 'S2' || (slot === 'S1' && hardDays.length === 0))) {
          sessions.push({
            id: uid('s-'), dato, dag: d, slot: 'test', type: 'test', familie: 'ramptest', minutter: 30,
            tittel: 'Ramptest',
            hvorfor: weekNo === 1 && !a.ftpKjent ? 'Du oppga at du ikke kjenner FTP-en din sikkert. Testen setter riktig watt for alle øktene i planen.' : 'Ny FTP etter en treningsblokk, så wattene i neste blokk passer formen din.',
            valgt: a.misliker.includes('ramp') ? ['Du liker ikke ramptester, så testen kommer bare hver åttende uke.'] : [],
            kilder: ['mackey2021'], status: 'planlagt',
          });
          testPlaced = true;
          continue;
        }

        let fam;
        let valgt = [];
        if (slot === 'apnere') fam = 'apnere';
        else if (slot === 'R') fam = 'restitusjon';
        else {
          const c = chooseFamily(slot, { a, phase: ph.type, history, seed: seedBase + weekNo * 31 + d * 7, funScores: ctx.funScores, thisWeek: weekFams, easyWeek: type !== 'belastning' });
          fam = c.id; valgt = c.valgt;
        }
        weekFams.push(fam);
        sessions.push({ id: uid('s-'), dato, dag: d, slot, type: 'okt', familie: fam, minutter: 0, nivaaOffset: slot === 'S2' || slot === 'S3' ? offset + challenge : 0, valgt, kilder: FAMILIES[fam].kilder, status: 'planlagt' });
      }
      history.push(weekFams);

      // Minutter: harde økter først, så langtur, så resten.
      const okter = sessions.filter((s) => s.type === 'okt');
      const hardMin = a.timer <= 5 ? 60 : a.timer < 9 ? 75 : 90;
      let used = sessions.filter((s) => s.type === 'test').reduce((x, s) => x + s.minutter, 0);
      for (const s of okter) {
        if (s.slot === 'S3') s.minutter = Math.min(a.maksOkt, a.timer >= 8 ? 75 : 60);
        else if (s.slot === 'S2') s.minutter = Math.min(a.maksOkt, s.familie === 'sweetspot' || s.familie === 'tempo' || s.familie === 'sweetspot_klatring' ? hardMin : Math.min(hardMin, 75));
        else if (s.slot === 'apnere') s.minutter = 45;
        if (type === 'restitusjon' || type === 'nedtrapping' || type === 'konkurranse') {
          if (s.slot === 'S2' || s.slot === 'S3') s.minutter = Math.max(FAMILIES[s.familie].minMin || 45, Math.round((s.minutter * 0.8) / 15) * 15);
        }
        used += s.minutter;
      }
      const restSessions = okter.filter((s) => s.slot === 'lang' || s.slot === 'S1' || s.slot === 'R');
      let left = Math.max(0, minutes - used);
      const longS = restSessions.find((s) => s.slot === 'lang');
      if (longS) {
        // Langturen får størst andel: 60 % med to rolige økter, 43 % med tre.
        const share = restSessions.length > 1 ? 1.5 / (restSessions.length + 0.5) : 1;
        longS.minutter = clamp(Math.round((left * share) / 15) * 15, FAMILIES[longS.familie].minMin || 75, a.maksOkt);
        if (longS.familie === 'lang_med_tempo' && longS.minutter < 75) longS.familie = 'utholdenhet';
        left -= longS.minutter;
      }
      const others = restSessions.filter((s) => s !== longS);
      for (const s of others) {
        const each = others.length ? left / others.length : 0;
        const lo = s.slot === 'R' ? 30 : 45;
        const cap = Math.min(a.maksOkt, s.slot === 'R' ? 60 : longS ? Math.max(lo, longS.minutter - 15) : a.maksOkt);
        s.minutter = clamp(Math.round(each / 15) * 15, lo, cap);
      }
      // For lite tid igjen: dropp rolige økter (minst én hard økt blir igjen).
      let total = sessions.reduce((x, s) => x + s.minutter, 0);
      while (total > minutes * 1.12 && others.length) {
        const drop = others.pop();
        sessions.splice(sessions.indexOf(drop), 1);
        total = sessions.reduce((x, s) => x + s.minutter, 0);
      }

      for (const s of sessions) {
        if (s.type === 'okt') {
          const fam = FAMILIES[s.familie];
          s.tittel = fam.navn;
          s.hvorfor = fam.hvorfor;
        }
      }

      if (eventDay != null) {
        sessions.push({
          id: uid('s-'), dato: a.malDato, dag: eventDay, slot: 'mal', type: 'mal', familie: null, minutter: 0,
          tittel: a.malNavn || 'Målet ditt', hvorfor: 'Dagen planen har bygget opp mot. Lykke til!', kilder: [], valgt: [], status: 'planlagt',
        });
      }
      sessions.sort((x, y) => x.dag - y.dag);

      out.push({
        nr: weekNo, start: monday, fase: ph.type, modell: model, type, faktor: factor,
        planlagtMin: sessions.reduce((x, s) => x + s.minutter, 0),
        okter: sessions,
        hvorfor: weekText(type, factor, wantTest),
        kilder: type === 'restitusjon' ? ['praksis', 'meeusen2013'] : type === 'nedtrapping' || type === 'konkurranse' ? ['bosquet2007'] : ['praksis'],
      });
    }
  }

  const mainModel = phases.find((p) => p.type === 'oppbygging' || p.type === 'videre' || p.type === 'spesifikk')?.modell || phases[0].modell || 'pyramide';
  return {
    id: uid('plan-'),
    laget: Date.now(),
    svar: a,
    start: startMonday,
    uker: out,
    faser: phases,
    fordeling: { modell: mainModel, ...MODELL[mainModel], hvorfor: MODELL[mainModel].hvorfor(a) },
    malDato: hasDate ? a.malDato : null,
    notater: planNotes(a, useDays, days),
  };
}

function weekText(type, factor, test) {
  const pct = Math.round(factor * 100);
  if (type === 'restitusjon') return `Lettere uke (${pct} % av timene) etter tre belastningsuker, så kroppen får tatt opp treningen.${test ? ' Uka avsluttes med en ramptest.' : ''}`;
  if (type === 'nedtrapping') return `Første uke av nedtrappingen: ${pct} % av timene, men intensiteten holdes.`;
  if (type === 'konkurranse') return `Målet er denne uka. ${pct} % av timene, korte harde innslag og åpnere før dagen.`;
  return `Belastningsuke med ${pct} % av timene du har satt av.${test ? ' Uka starter med en ramptest.' : ''}`;
}

function planNotes(a, used, all) {
  const n = [];
  if (used.length < all.length) n.push(`Med ${a.timer} timer i uka blir øktene for korte på ${all.length} dager. Planen bruker ${used.length} av dagene.`);
  if (a.annen?.timer > 0) n.push(`Annen trening (${a.annen.type || 'annet'}, ${a.annen.timer} t/uke) er tatt med: ${a.annen.hardhet === 'hard' ? 'du får én hard sykkeløkt mindre, og harde økter legges ikke rett etter den andre treningen' : 'den regnes som lett og påvirker ikke de harde øktene'}.`);
  if (a.misliker.includes('lang_rolig')) n.push('Du liker ikke lange rolige økter. De rolige øktene er derfor variert med bølger, kadensoppgaver eller spurter.');
  return n;
}

function pickSpread(days, k, prefer) {
  if (k >= days.length) return days;
  const keep = new Set();
  if (prefer != null && days.includes(prefer)) keep.add(prefer);
  const sorted = [...days];
  while (keep.size < k) {
    let best = null, bestGap = -1;
    for (const d of sorted) {
      if (keep.has(d)) continue;
      const gap = keep.size ? Math.min(...[...keep].map((x) => Math.min(Math.abs(x - d), 7 - Math.abs(x - d)))) : 7;
      if (gap > bestGap) { bestGap = gap; best = d; }
    }
    keep.add(best);
  }
  return [...keep].sort((x, y) => x - y);
}

// ---------- fra planlagt økt til kjørbar økt ----------

export function sessionWorkout(session, levels) {
  if (session.type !== 'okt') return null;
  const fam = FAMILIES[session.familie];
  const lvl = clamp((levels?.[fam.system] ?? 3) + (session.nivaaOffset || 0), 1, 10);
  return buildWorkout(session.familie, lvl, session.minutter, { planSession: session.id, valgt: session.valgt });
}

/** TSS og sonefordeling for ei uke (beregnet fra dagens nivåer). */
export function weekStats(week, levels, ftp = 250) {
  let tss = 0;
  const zones = [0, 0, 0];
  let secs = 0;
  for (const s of week.okter) {
    if (s.type === 'test') { tss += 30; continue; }
    const w = sessionWorkout(s, levels);
    if (!w) continue;
    const l = workoutLoad(w, ftp);
    tss += l.tss;
    const d = seilerDistribution(w, ftp);
    for (let i = 0; i < 3; i++) zones[i] += d[i] * l.dur;
    secs += l.dur;
  }
  return { tss: Math.round(tss), fordeling: secs ? zones.map((z) => z / secs) : [0, 0, 0] };
}

/** Økta skal ikke kjøres der den står: du er borte, eller den dynamiske planen har flyttet den. */
const ikkeHer = (s) => s.tilpasset?.kind === 'borte' || s.tilpasset?.kind === 'flyttet_bort';

/** Finn dagens økt (eller neste planlagte). */
export function todaysSession(plan, today = isoDate()) {
  if (!plan) return null;
  for (const w of plan.uker) for (const s of w.okter) if (s.dato === today && s.status === 'planlagt' && s.type !== 'mal' && !ikkeHer(s)) return { week: w, session: s };
  return null;
}

export function nextSession(plan, today = isoDate()) {
  if (!plan) return null;
  for (const w of plan.uker) for (const s of w.okter) if (s.dato >= today && s.status === 'planlagt' && !ikkeHer(s)) return { week: w, session: s };
  return null;
}

export function currentWeek(plan, today = isoDate()) {
  if (!plan) return null;
  const mon = mondayOf(today);
  return plan.uker.find((w) => w.start === mon) || null;
}
