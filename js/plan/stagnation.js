// Stagnasjonshjelper: finner tegn i historikken og stiller spørsmål for å finne årsaken.
// Med Garmin-data via intervals.icu kommer flere tegn fra garmin/analyse.js (helseSignaler).
import { isoDate, addDays } from '../util.js';

/** Signaler fra lokal historikk. rides: nyeste sist. */
export function detectSignals({ rides = [], ftpHistory = [], levelHistory = [], plan = null, today = isoDate() }) {
  const sig = [];
  // 1. Ramptester uten framgang.
  const tests = ftpHistory.filter((x) => x.kilde === 'rampetest');
  if (tests.length >= 2) {
    const [a, b] = tests.slice(-2);
    if (b.ftp <= a.ftp * 1.01) sig.push({ id: 'ftp_flat', tekst: `De to siste ramptestene ga ${a.ftp} W og ${b.ftp} W, altså ingen tydelig framgang.`, vekt: 3 });
  }
  // 2. Tunge tilbakemeldinger.
  const recent = rides.filter((r) => r.feedback).slice(-6);
  const heavy = recent.filter((r) => ['svaert_hard', 'klarte_ikke'].includes(r.feedback.opplevelse)).length;
  if (recent.length >= 4 && heavy >= 2) sig.push({ id: 'tungt', tekst: `${heavy} av de siste ${recent.length} øktene kjentes svært harde eller ble ikke fullført.`, vekt: 3 });
  // 3. Lav gøy-score.
  const fun = recent.filter((r) => r.feedback.goy).map((r) => r.feedback.goy);
  if (fun.length >= 4 && fun.reduce((x, y) => x + y, 0) / fun.length <= 2.4) sig.push({ id: 'kjedelig', tekst: 'Øktene har fått lav gøy-score den siste tiden.', vekt: 2 });
  // 4. Gjennomføring.
  if (plan) {
    const from = addDays(today, -21);
    let planned = 0, done = 0;
    for (const w of plan.uker) for (const s of w.okter) {
      if (s.type === 'mal' || s.dato < from || s.dato >= today) continue;
      planned++; if (s.status === 'gjort') done++;
    }
    if (planned >= 5 && done / planned < 0.7) sig.push({ id: 'gjennomforing', tekst: `Du har gjennomført ${done} av ${planned} planlagte økter de siste tre ukene.`, vekt: 2 });
  }
  // 5. Nivåene står stille.
  if (levelHistory.length >= 2) {
    const cutoff = Date.now() - 21 * 86400000;
    const old = [...levelHistory].reverse().find((x) => x.t <= cutoff);
    const now = levelHistory[levelHistory.length - 1];
    if (old && now) {
      const gain = Object.keys(now.levels).reduce((a, k) => a + Math.max(0, (now.levels[k] || 0) - (old.levels[k] || 0)), 0);
      if (gain < 0.5) sig.push({ id: 'niva_flat', tekst: 'Progresjonsnivåene har nesten ikke økt på tre uker.', vekt: 2 });
    }
  }
  return sig;
}

export const QUESTIONS = [
  { id: 'sovn', sporsmal: 'Hvor mye sover du en vanlig natt den siste tiden?', valg: [['god', 'Over 7,5 timer'], ['middels', '6,5–7,5 timer'], ['lite', 'Under 6,5 timer']] },
  { id: 'stress', sporsmal: 'Hvordan er stresset utenom trening (jobb, skole, familie)?', valg: [['lavt', 'Lavt'], ['middels', 'Som vanlig'], ['hoyt', 'Høyere enn vanlig']] },
  { id: 'mat', sporsmal: 'Spiser du nok til treningen?', valg: [['ja', 'Ja, jeg er sjelden sulten etter økter'], ['usikker', 'Usikker'], ['nei', 'Nei, eller jeg prøver å gå ned i vekt']] },
  { id: 'syk', sporsmal: 'Har du vært syk eller skadet de siste fire ukene?', valg: [['nei', 'Nei'], ['litt', 'Litt forkjølet'], ['ja', 'Ja, borte fra trening flere dager']] },
  { id: 'bein', sporsmal: 'Hvordan kjennes beina når du starter en økt?', valg: [['friske', 'Friske'], ['tunge', 'Tunge av og til'], ['alltid', 'Tunge nesten hver gang']] },
  { id: 'hvilepuls', sporsmal: 'Er hvilepulsen (fra klokka) høyere enn vanlig?', valg: [['nei', 'Nei'], ['vetikke', 'Vet ikke'], ['ja', 'Ja, flere slag høyere']] },
  { id: 'lyst', sporsmal: 'Hvor mye lyst har du til å trene?', valg: [['mye', 'Mye'], ['middels', 'Som vanlig'], ['lite', 'Lite']] },
  { id: 'samme', sporsmal: 'Hvor lenge har treningen vært omtrent den samme?', valg: [['kort', 'Under seks uker'], ['middels', 'Seks til tolv uker'], ['lenge', 'Over tolv uker']] },
  { id: 'gjennomfort', sporsmal: 'Hvor mange av de planlagte øktene får du gjennomført?', valg: [['alle', 'Nesten alle'], ['fleste', 'De fleste'], ['halve', 'Halvparten eller færre']] },
  { id: 'annen', sporsmal: 'Har du økt mengden annen trening (løping, styrke, ballspill)?', valg: [['nei', 'Nei'], ['litt', 'Litt'], ['mye', 'Ja, mye']] },
];

const CAUSES = [
  {
    id: 'restitusjon', tittel: 'For lite restitusjon',
    forklaring: 'Belastningen er større enn det kroppen rekker å hente seg inn fra. Søvn, stress og sykdom teller med i regnestykket, ikke bare treningen.',
    tiltak: ['Ta en lett uke nå: kortere økter og bare én hard økt.', 'Prioriter søvn: 7,5–9 timer.', 'Kjenner du deg ikke bedre etter en lett uke, ta to.'],
    handling: 'restitusjonsuke',
    kilder: ['meeusen2013', 'fullagar2015', 'plews2013', 'buchheit2014'],
    score: (a, s) => (a.sovn === 'lite' ? 2 : a.sovn === 'middels' ? 0.5 : 0) + (a.stress === 'hoyt' ? 1.5 : 0) + (a.bein === 'alltid' ? 2 : a.bein === 'tunge' ? 0.7 : 0)
      + (a.hvilepuls === 'ja' ? 1.5 : 0) + (a.lyst === 'lite' ? 1 : 0) + (a.annen === 'mye' ? 1 : 0) + (has(s, 'tungt') ? 2 : 0)
      + (has(s, 'hrv_lav') ? 2 : 0) + (has(s, 'hvilepuls_hoy') ? 1.5 : 0) + (has(s, 'sovn_lite') ? 1.5 : 0) + (has(s, 'form_lav') ? 1.5 : 0) + (has(s, 'annen_okt') ? 1 : 0),
  },
  {
    id: 'energi', tittel: 'For lite energi',
    forklaring: 'Spiser du for lite i forhold til treningen, får kroppen ikke bygget seg opp. Det svekker både form og helse, og varer det lenge, bør du snakke med lege.',
    tiltak: ['Spis karbohydrat før og under harde økter, og et måltid innen en time etter.', 'Vent med vektnedgang til etter perioder med mye trening.', 'Merker du svimmelhet, hyppig sykdom eller uregelmessig menstruasjon: kontakt lege.'],
    handling: null,
    kilder: ['mountjoy2023'],
    score: (a) => (a.mat === 'nei' ? 3 : a.mat === 'usikker' ? 1 : 0) + (a.bein === 'alltid' ? 0.5 : 0) + (a.syk === 'ja' ? 0.5 : 0),
  },
  {
    id: 'sykdom', tittel: 'Sykdom eller avbrudd',
    forklaring: 'Etter sykdom eller flere dager borte er det normalt at formen ligger litt bak. Planen trenger da en ny start, ikke mer press.',
    tiltak: ['Ta en ny ramptest når du har trent normalt i en uke.', 'Start neste blokk på et litt lavere nivå.'],
    handling: 'ny_test',
    kilder: ['meeusen2013'],
    score: (a) => (a.syk === 'ja' ? 3 : a.syk === 'litt' ? 1 : 0),
  },
  {
    id: 'samme_stimulus', tittel: 'Samme stimulus for lenge',
    forklaring: 'Kroppen tilpasser seg det den gjør ofte. Etter mange uker med de samme øktene flater framgangen ut, og ensformig trening henger også sammen med dårligere restitusjon.',
    tiltak: ['Bytt hovedtype harde økter: fra lange drag til korte 30/15-intervaller, eller motsatt.', 'Prøv en kort blokk med mange harde intervalløkter tett, fulgt av en lett uke.'],
    handling: 'bytt_stimulus',
    kilder: ['ronnestad2020', 'ronnestad2014', 'molmen2019', 'foster1998'],
    score: (a, s) => (a.samme === 'lenge' ? 2.5 : a.samme === 'middels' ? 1 : 0) + (has(s, 'ftp_flat') ? 1 : 0) + (has(s, 'niva_flat') ? 1 : 0) + (a.lyst === 'lite' ? 0.5 : 0) + (has(s, 'ctl_flat') ? 1 : 0),
  },
  {
    id: 'gjennomforing', tittel: 'Planen passer ikke hverdagen',
    forklaring: 'Øktene som ikke blir gjennomført, gir ingen effekt. En plan du klarer å følge, slår en bedre plan du ikke klarer å følge.',
    tiltak: ['Lag planen på nytt med færre dager eller færre timer.', 'Velg kortere økter med mer innhold.'],
    handling: 'ny_plan',
    kilder: ['rhodes2015'],
    score: (a, s) => (a.gjennomfort === 'halve' ? 3 : a.gjennomfort === 'fleste' ? 0.8 : 0) + (has(s, 'gjennomforing') ? 2 : 0),
  },
  {
    id: 'motivasjon', tittel: 'Øktene er ikke gøye nok',
    forklaring: 'Hvordan øktene føles underveis, henger sammen med om du fortsetter å trene. Lav lyst er også et tidlig tegn på for lite restitusjon.',
    tiltak: ['Oppdater hva du liker og ikke liker i assistenten, så velger planen andre økter.', 'Gi gøy-score etter hver økt; planen bruker den.'],
    handling: 'ny_plan',
    kilder: ['rhodes2015', 'thum2017'],
    score: (a, s) => (a.lyst === 'lite' ? 1.5 : 0) + (has(s, 'kjedelig') ? 2.5 : 0),
  },
  {
    id: 'malefeil', tittel: 'FTP-målingen kan villede',
    forklaring: 'Ramptesten belønner kort, hard kapasitet. Har du blitt bedre på lange drag, men ikke på korte, kan testen vise stillstand selv om formen har økt. FTP-tester er stabile, men ikke det samme som en laboratorieterskel.',
    tiltak: ['Se om terskeløktene føles lettere enn før ved samme watt. Da har formen økt.', 'Ta neste test uthvilt, til samme tid på dagen og etter samme oppvarming.'],
    handling: null,
    kilder: ['mackey2021'],
    score: (a, s) => (has(s, 'ftp_flat') ? 1.5 : 0) + (a.bein === 'friske' ? 0.5 : 0),
  },
];

function has(signals, id) { return signals.some((x) => x.id === id); }

/** Rangér sannsynlige årsaker. */
export function diagnose(answers, signals = []) {
  return CAUSES.map((c) => ({ ...c, poeng: c.score(answers, signals) }))
    .filter((c) => c.poeng >= 1)
    .sort((x, y) => y.poeng - x.poeng)
    .slice(0, 3);
}
