// Øktbiblioteket: øktfamilier som bygges ut fra nivå (1–10) og ønsket lengde.
import { makeWorkout } from '../workout/model.js';
import { fmtNum } from '../util.js';

const lerp = (a, b, L) => a + (b - a) * ((Math.min(10, Math.max(1, L)) - 1) / 9);
const r2 = (v) => Math.round(v * 100) / 100;
const M = 60;

// ---------- byggeklosser ----------

function warmup(hard) {
  if (!hard) return [{ type: 'ramp', dur: 8 * M, p0: 0.45, p1: 0.68, role: 'warmup', label: 'Oppvarming' }];
  const s = [{ type: 'ramp', dur: 7 * M, p0: 0.45, p1: 0.72, role: 'warmup', label: 'Oppvarming' }];
  for (let i = 1; i <= 3; i++) {
    s.push({ type: 'steady', dur: 30, p0: 1.0, role: 'warmup', label: `Åpner ${i} av 3` });
    s.push({ type: 'steady', dur: 60, p0: 0.55, role: 'warmup', label: 'Rolig' });
  }
  s.push({ type: 'steady', dur: 90, p0: 0.62, role: 'warmup', label: 'Klar' });
  return s;
}
const cooldown = (min = 6) => [{ type: 'ramp', dur: min * M, p0: 0.62, p1: 0.42, role: 'cooldown', label: 'Nedtrapping' }];
const easy = (sec, label = 'Rolig tråkk', p = 0.6) => ({ type: 'steady', dur: Math.round(sec), p0: p, role: 'rest', label });
const durOf = (steps) => steps.reduce((a, s) => a + s.dur, 0);

/** Sett sammen oppvarming + hoveddel + nedtrapping og fyll opp til ønsket lengde med rolig tråkk. */
function assemble(main, minutes, { hard = true, cd = 6 } = {}) {
  const wu = warmup(hard);
  const c = cooldown(cd);
  const target = minutes * M;
  const rest = target - durOf(wu) - durOf(main) - durOf(c);
  const steps = [...wu];
  if (rest >= 20 * M) {
    steps.push(easy(Math.round(rest / 2 / 30) * 30, 'Rolig tråkk', 0.62));
    steps.push(...main);
    steps.push(easy(rest - Math.round(rest / 2 / 30) * 30, 'Rolig tråkk', 0.62));
  } else {
    steps.push(...main);
    if (rest >= 60) steps.push(easy(rest, 'Rolig tråkk', 0.6));
  }
  steps.push(...c);
  return steps;
}

/** Repeter drag/pause-par. Siste pause sløyfes. */
function reps(n, on, onP, off, offP, { label = 'Drag', cadence } = {}) {
  const s = [];
  for (let i = 1; i <= n; i++) {
    s.push({ type: 'steady', dur: on, p0: r2(onP), role: 'work', label: `${label} ${i} av ${n}`, cadence });
    if (i < n && off > 0) s.push({ type: 'steady', dur: off, p0: r2(offP), role: 'rest', label: 'Pause' });
  }
  return s;
}

/** Krymp antall repetisjoner til hoveddelen passer i tiden. */
function fitReps(n, minN, makeMain, minutes, hard = true) {
  let k = n;
  while (k > minN) {
    const total = durOf(warmup(hard)) + durOf(makeMain(k)) + durOf(cooldown());
    if (total <= minutes * M) break;
    k--;
  }
  return k;
}

/** Kort ned draglengden når økta er for kort til minst minN drag. */
function capLen(len, minN, rest, minutes, hard = true, floor = 6 * M) {
  const avail = minutes * M - durOf(warmup(hard)) - durOf(cooldown());
  const maxLen = Math.floor((avail - rest * (minN - 1)) / minN / M) * M;
  return Math.max(floor, Math.min(len, maxLen));
}

const pct = (f) => `${Math.round(f * 100)} %`;
const minTxt = (sec) => (sec % 60 === 0 ? `${sec / 60} min` : `${fmtNum(sec / 60, 1)} min`);

// ---------- familiene ----------

export const FAMILIES = {
  restitusjon: {
    minMin: 30, navn: 'Restitusjon', system: 'restitusjon', seiler: 1, tags: ['tid'], misliker: [],
    hvorfor: 'Svært rolig tråkk gir blodgjennomstrømning og bevegelse uten å legge til belastning. Hviledagene er der framgangen skjer.',
    kilder: ['seiler2010', 'meeusen2013'],
    build(L, min) {
      const steps = [
        { type: 'ramp', dur: 5 * M, p0: 0.4, p1: 0.52, role: 'warmup', label: 'Oppvarming' },
        { type: 'steady', dur: (min - 8) * M, p0: 0.52, role: 'work', label: 'Rolig' },
        { type: 'ramp', dur: 3 * M, p0: 0.52, p1: 0.4, role: 'cooldown', label: 'Nedtrapping' },
      ];
      return { name: `Restitusjon ${min} min`, steps, description: 'Lett tråkk på omtrent 50 % av FTP. Skal kjennes nesten for lett.' };
    },
  },

  utholdenhet: {
    minMin: 45, navn: 'Rolig utholdenhet', system: 'utholdenhet', seiler: 1, tags: ['jevn'], misliker: ['lang_rolig'],
    hvorfor: 'Grunnmuren i all utholdenhetstrening. Mye tid i rolig sone bygger aerob kapasitet og tåler mengde uten å slite deg ut, slik de beste utøverne trener mesteparten av tiden.',
    kilder: ['seiler2010', 'stoggl2015'],
    build(L, min) {
      const p = r2(lerp(0.62, 0.71, L));
      const steps = [
        { type: 'ramp', dur: 6 * M, p0: 0.45, p1: p, role: 'warmup', label: 'Oppvarming' },
        { type: 'steady', dur: (min - 10) * M, p0: p, role: 'work', label: 'Sone 2' },
        { type: 'ramp', dur: 4 * M, p0: p, p1: 0.45, role: 'cooldown', label: 'Nedtrapping' },
      ];
      return { name: `Rolig utholdenhet ${min} min`, steps, description: `Jevn tråkking på ${pct(p)} av FTP. Du skal kunne snakke i hele setninger.` };
    },
  },

  utholdenhet_bolger: {
    minMin: 45, navn: 'Bølger', system: 'utholdenhet', seiler: 1, tags: ['variasjon'], misliker: [],
    hvorfor: 'Samme rolige grunntrening, men med korte løft hvert femte minutt. Det bryter opp tiden og gjør lange økter mindre ensformige, uten å gjøre dem harde.',
    kilder: ['seiler2010', 'rhodes2015'],
    build(L, min) {
      const p = r2(lerp(0.6, 0.68, L));
      const up = r2(p + lerp(0.1, 0.14, L));
      const main = [];
      const n = Math.max(2, Math.floor((min - 12) / 5));
      for (let i = 1; i <= n; i++) {
        main.push({ type: 'steady', dur: 4 * M, p0: p, role: 'work', label: `Bølge ${i} av ${n}` });
        main.push({ type: 'steady', dur: 1 * M, p0: up, role: 'work', label: 'Løft' });
      }
      const steps = [
        { type: 'ramp', dur: 6 * M, p0: 0.45, p1: p, role: 'warmup', label: 'Oppvarming' },
        ...main,
        ...cooldown(min * M - 6 * M - n * 5 * M >= 4 * M ? Math.round((min * M - 6 * M - n * 5 * M) / M) : 4),
      ];
      return { name: `Bølger ${min} min`, steps, description: `Fire minutter på ${pct(p)} og ett minutt på ${pct(up)}, om og om igjen. Som en kupert vei.` };
    },
  },

  utholdenhet_kadens: {
    minMin: 45, navn: 'Kadensleik', system: 'utholdenhet', seiler: 1, tags: ['kadens', 'variasjon'], misliker: ['kadensovelser'],
    hvorfor: 'Rolig grunntrening med korte kadensoppgaver. Watten er den samme, men oppgavene gir noe å fokusere på og trener tråkkteknikk.',
    kilder: ['seiler2010', 'rhodes2015'],
    build(L, min) {
      const p = r2(lerp(0.62, 0.7, L));
      const steps = [
        { type: 'ramp', dur: 6 * M, p0: 0.45, p1: p, role: 'warmup', label: 'Oppvarming' },
        { type: 'steady', dur: (min - 10) * M, p0: p, role: 'work', label: 'Sone 2' },
        { type: 'ramp', dur: 4 * M, p0: p, p1: 0.45, role: 'cooldown', label: 'Nedtrapping' },
      ];
      const texts = [];
      const tasks = [
        'Kadensleik: 1 minutt med 100–110 rpm. Samme watt, raskere bein.',
        'Styrketråkk: 2 minutter på 60–65 rpm. Rolig overkropp, press gjennom hele tråkket.',
        'Spinn opp: øk kadensen jevnt i 30 sekunder til du begynner å hoppe i setet, og hold det i 10 sekunder.',
        'Glatt tråkk: 1 minutt der du tenker på å trekke foten bakover nederst i tråkket.',
      ];
      let k = 0;
      for (let t = 12 * M; t < (min - 8) * M; t += 10 * M) texts.push({ t, msg: tasks[k++ % tasks.length], dur: 20 });
      return { name: `Kadensleik ${min} min`, steps, texts, description: `Sone 2 på ${pct(p)} med en kadensoppgave hvert tiende minutt.` };
    },
  },

  utholdenhet_spurter: {
    minMin: 45, navn: 'Utholdenhet med spurter', system: 'utholdenhet', seiler: 1, tags: ['spurt', 'variasjon'], misliker: [],
    hvorfor: 'Rolig grunntrening med noen få korte spurter. Spurtene er så korte at økta fortsatt er rolig, men de holder det eksplosive ved like og gir små mål underveis.',
    kilder: ['seiler2010', 'coggan'],
    build(L, min) {
      const p = r2(lerp(0.62, 0.7, L));
      const n = Math.round(lerp(3, 8, L));
      const gap = Math.max(5 * M, Math.floor(((min - 16) * M) / (n + 1)));
      const main = [];
      for (let i = 1; i <= n; i++) {
        main.push({ type: 'steady', dur: gap - 60, p0: p, role: 'work', label: 'Sone 2' });
        main.push({ type: 'max', dur: 12, role: 'work', label: `Spurt ${i} av ${n}` });
        main.push({ type: 'steady', dur: 48, p0: 0.5, role: 'rest', label: 'Rull ut' });
      }
      const steps = assemble(main, min, { hard: false });
      return { name: `Utholdenhet med ${n} spurter`, steps, description: `Sone 2 på ${pct(p)} med ${n} spurter på 12 sekunder. Under spurtene slipper treneren ERG, så du styrer selv.` };
    },
  },

  lang_med_tempo: {
    minMin: 75, navn: 'Langtur med tempo', system: 'tempo', seiler: 2, tags: ['jevn'], misliker: [],
    hvorfor: 'Tempo sent i en lang økt trener evnen til å holde farten når du allerede er sliten. Den evnen avgjør lange ritt og turer, men vises ikke i tester på uthvilte bein.',
    kilder: ['maunder2021', 'stoggl2015'],
    build(L, min) {
      const p = r2(lerp(0.63, 0.7, L));
      const tp = r2(lerp(0.8, 0.88, L));
      let blocks = L < 4 ? 2 : 3;
      let blMin = Math.round(lerp(8, 20, L));
      // Hold minst 20 min rolig før tempoet; krymp blokkene til økta passer.
      while (blocks * blMin + (blocks - 1) * 5 > min - 37 && (blocks > 1 || blMin > 6)) {
        if (blMin > 10) blMin -= 2; else if (blocks > 1) blocks--; else blMin--;
      }
      const bl = blMin * M;
      const tempoTotal = blocks * bl + (blocks - 1) * 5 * M;
      const pre = Math.max(20 * M, min * M - 6 * M - tempoTotal - 5 * M - 6 * M);
      const main = [{ type: 'steady', dur: pre, p0: p, role: 'work', label: 'Sone 2' }];
      for (let i = 1; i <= blocks; i++) {
        main.push({ type: 'steady', dur: bl, p0: tp, role: 'work', label: `Tempo ${i} av ${blocks}` });
        if (i < blocks) main.push({ type: 'steady', dur: 5 * M, p0: p, role: 'rest', label: 'Sone 2' });
      }
      main.push({ type: 'steady', dur: 5 * M, p0: p, role: 'rest', label: 'Sone 2' });
      const steps = [{ type: 'ramp', dur: 6 * M, p0: 0.45, p1: p, role: 'warmup', label: 'Oppvarming' }, ...main, ...cooldown(6)];
      return { name: `Langtur med ${blocks} × ${bl / M} min tempo`, steps, description: `Rolig først, så ${blocks} drag på ${pct(tp)} i siste del av økta, når beina er slitne.` };
    },
  },

  tempo: {
    minMin: 50, navn: 'Tempo', system: 'tempo', seiler: 2, tags: ['jevn'], misliker: ['lange_drag'],
    hvorfor: 'Lange drag i tempo bygger utholdenhet ved høyere fart enn rolig trening, og er lett å komme seg etter. Passer i grunnperioden.',
    kilder: ['stoggl2015', 'coggan'],
    build(L, min) {
      const p = r2(lerp(0.8, 0.87, L));
      const len = capLen(Math.round(lerp(12, 30, L)) * M, 2, 5 * M, min, false);
      let n = Math.max(2, Math.round((lerp(30, 75, L) * M) / len));
      n = fitReps(n, 1, (k) => reps(k, len, p, 5 * M, 0.55), min, false);
      const main = reps(n, len, p, 5 * M, 0.55, { label: 'Tempo' });
      return { name: `Tempo ${n} × ${len / M} min`, steps: assemble(main, min, { hard: false }), description: `${n} drag på ${len / M} min på ${pct(p)} av FTP med 5 min rolig mellom.` };
    },
  },

  sweetspot: {
    minMin: 45, navn: 'Sweetspot', system: 'sweetspot', seiler: 2, tags: ['jevn', 'tid'], misliker: ['lange_drag'],
    hvorfor: 'Like under terskel gir mye treningseffekt per time, og du kommer deg raskt etter. Hos mosjonister har terskelnær trening gitt like stor framgang som polarisert trening på mindre tid.',
    kilder: ['festa2020', 'coggan'],
    build(L, min) {
      const p = r2(lerp(0.88, 0.93, L));
      const len = capLen(Math.round(lerp(8, 30, L)) * M, 2, 5 * M, min);
      const rest = Math.max(3, Math.round(len / M / 4)) * M;
      let n = Math.max(2, Math.round((lerp(24, 90, L) * M) / len));
      n = fitReps(n, 1, (k) => reps(k, len, p, rest, 0.55), min);
      const main = reps(n, len, p, rest, 0.55);
      return { name: `Sweetspot ${n} × ${len / M} min`, steps: assemble(main, min), description: `${n} drag på ${len / M} min på ${pct(p)} av FTP, ${rest / M} min rolig mellom.` };
    },
  },

  sweetspot_klatring: {
    minMin: 50, navn: 'Bakkeklatring', system: 'sweetspot', seiler: 2, tags: ['bakke', 'variasjon'], misliker: [],
    hvorfor: 'Sweetspot-trening formet som bakker: effekten skifter som når stigningen endrer seg, med brattere partier underveis. Samme effekt som jevne drag, men mer variert.',
    kilder: ['festa2020', 'coggan'],
    build(L, min) {
      const climbLen = capLen(Math.round(lerp(8, 24, L) / 2) * 2 * M, 2, 4 * M, min);
      const pattern = [0.86, 0.9, 0.97, 0.88, 0.93, 1.0].map((x) => r2(x + lerp(0, 0.02, L)));
      const make = (k) => {
        const s = [];
        for (let c = 1; c <= k; c++) {
          let t = 0;
          let j = 0;
          while (t < climbLen) {
            const seg = Math.min(2 * M, climbLen - t);
            const pj = pattern[j % pattern.length];
            s.push({ type: 'steady', dur: seg, p0: pj, role: 'work', label: pj >= 0.97 ? `Bakke ${c} av ${k}: bratt parti` : `Bakke ${c} av ${k}` });
            t += seg; j++;
          }
          if (c < k) s.push({ type: 'steady', dur: 4 * M, p0: 0.55, role: 'rest', label: 'Nedover' });
        }
        return s;
      };
      let n = Math.max(2, Math.round((lerp(24, 80, L) * M) / climbLen));
      n = fitReps(n, 1, make, min);
      const main = make(n);
      return { name: `Bakkeklatring ${n} × ${climbLen / M} min`, steps: assemble(main, min), description: `${n} «bakker» på ${climbLen / M} min der effekten veksler mellom ${pct(pattern[0])} og ${pct(pattern[5])} av FTP.` };
    },
  },

  terskel: {
    minMin: 50, navn: 'Terskel', system: 'terskel', seiler: 2, tags: ['jevn'], misliker: ['lange_drag'],
    hvorfor: 'Drag på terskel øker effekten du kan holde i rundt en time. Med få timer i uka gir slike økter mye igjen per time.',
    kilder: ['festa2020', 'coggan'],
    build(L, min) {
      const p = r2(lerp(0.95, 1.0, L));
      const len = capLen(Math.round(lerp(8, 25, L)) * M, 2, 7 * M, min);
      const rest = Math.min(8, Math.max(3, Math.round(len / M / 2))) * M;
      let n = Math.max(2, Math.round((lerp(24, 60, L) * M) / len));
      n = fitReps(n, 2, (k) => reps(k, len, p, rest, 0.55), min);
      const main = reps(n, len, p, rest, 0.55);
      return { name: `Terskel ${n} × ${len / M} min`, steps: assemble(main, min), description: `${n} drag på ${len / M} min på ${pct(p)} av FTP med ${rest / M} min pause.` };
    },
  },

  over_under: {
    minMin: 50, navn: 'Over-under', system: 'terskel', seiler: 2, tags: ['variasjon'], misliker: [],
    hvorfor: 'Du veksler like under og like over terskel. Det trener kroppen i å tåle og rydde opp melkesyre mens du fortsatt jobber, og tiden går fortere enn i jevne drag.',
    kilder: ['coggan', 'praksis'],
    build(L, min) {
      const u = r2(lerp(0.92, 0.96, L));
      const o = r2(lerp(1.04, 1.1, L));
      const per = Math.round(lerp(3, 5, L));
      const make = (k) => {
        const s = [];
        for (let b = 1; b <= k; b++) {
          for (let i = 1; i <= per; i++) {
            s.push({ type: 'steady', dur: 2 * M, p0: u, role: 'work', label: `Blokk ${b} av ${k}: under` });
            s.push({ type: 'steady', dur: 1 * M, p0: o, role: 'work', label: `Blokk ${b} av ${k}: over` });
          }
          if (b < k) s.push({ type: 'steady', dur: 5 * M, p0: 0.55, role: 'rest', label: 'Pause' });
        }
        return s;
      };
      let n = Math.round(lerp(2, 4, L));
      n = fitReps(n, 1, make, min);
      return { name: `Over-under ${n} × ${per * 3} min`, steps: assemble(make(n), min), description: `${n} blokker der du veksler 2 min på ${pct(u)} og 1 min på ${pct(o)} av FTP.` };
    },
  },

  vo2_lange: {
    minMin: 45, navn: 'VO2maks-drag', system: 'vo2', seiler: 3, tags: [], misliker: ['vo2_lange'],
    hvorfor: 'Drag på 3–5 minutter nær maks aerob effekt er en klassisk måte å øke VO2maks på, og et fast innslag i polarisert trening.',
    kilder: ['stoggl2014', 'seiler2013'],
    build(L, min) {
      const d = (L < 4 ? 3 : L < 7 ? 4 : 5) * M;
      const p = r2(lerp(1.08, 1.15, L) - (d / M - 3) * 0.02);
      let n = Math.round(lerp(4, 6, L));
      n = fitReps(n, 3, (k) => reps(k, d, p, d, 0.5), min);
      return { name: `VO2 ${n} × ${d / M} min`, steps: assemble(reps(n, d, p, d, 0.5), min), description: `${n} drag på ${d / M} min på ${pct(p)} av FTP med like lang rolig pause.` };
    },
  },

  vo2_8min: {
    minMin: 50, navn: '4 × 8 minutter', system: 'vo2', seiler: 3, tags: ['jevn'], misliker: ['vo2_lange'],
    hvorfor: 'I studien til Seiler og kolleger ga 4 × 8 minutter større framgang enn både kortere og lengre drag. Intensiteten er litt lavere enn i klassiske VO2-drag, så du klarer mer total tid hardt.',
    kilder: ['seiler2013'],
    build(L, min) {
      const p = r2(lerp(1.0, 1.06, L));
      let n = L < 4 ? 3 : 4;
      n = fitReps(n, 2, (k) => reps(k, 8 * M, p, 2 * M, 0.5), min);
      return { name: `${n} × 8 min`, steps: assemble(reps(n, 8 * M, p, 2 * M, 0.5), min), description: `${n} drag på 8 min på ${pct(p)} av FTP med 2 min pause. I studien styrte de etter innsats, her holder treneren watten.` };
    },
  },

  korte_30_15: {
    minMin: 45, navn: '30/15-intervaller', system: 'vo2', seiler: 3, tags: ['kort', 'variasjon'], misliker: [],
    hvorfor: 'Korte drag på 30 sekunder med 15 sekunder pause. Hos norske syklister ga dette større framgang enn 4 × 5 minutter ved samme opplevde innsats, og mange synes de korte dragene er lettere å komme gjennom.',
    kilder: ['ronnestad2015', 'ronnestad2020'],
    build(L, min) {
      const on = r2(lerp(1.18, 1.3, L));
      const reps30 = Math.round(lerp(9, 13, L));
      const make = (k) => {
        const s = [];
        for (let b = 1; b <= k; b++) {
          for (let i = 1; i <= reps30; i++) {
            s.push({ type: 'steady', dur: 30, p0: on, role: 'work', label: `Serie ${b} av ${k}: drag ${i} av ${reps30}` });
            if (i < reps30) s.push({ type: 'steady', dur: 15, p0: 0.5, role: 'rest', label: 'Hvil' });
          }
          if (b < k) s.push({ type: 'steady', dur: 3 * M, p0: 0.5, role: 'rest', label: 'Seriepause' });
        }
        return s;
      };
      let n = L < 4 ? 2 : 3;
      n = fitReps(n, 1, make, min);
      return { name: `30/15 · ${n} × ${reps30}`, steps: assemble(make(n), min), description: `${n} serier med ${reps30} × 30 s på ${pct(on)} av FTP og 15 s hvil. 3 min rolig mellom seriene.` };
    },
  },

  korte_40_20: {
    minMin: 45, navn: '40/20-intervaller', system: 'vo2', seiler: 3, tags: ['kort'], misliker: [],
    hvorfor: 'Korte drag med kort hvil holder deg lenge nær maks aerob effekt. En variant av de korte intervallene fra Rønnestad-studiene.',
    kilder: ['ronnestad2015', 'gibala2012'],
    build(L, min) {
      const on = r2(lerp(1.15, 1.25, L));
      const k40 = Math.round(lerp(8, 12, L));
      const make = (k) => {
        const s = [];
        for (let b = 1; b <= k; b++) {
          for (let i = 1; i <= k40; i++) {
            s.push({ type: 'steady', dur: 40, p0: on, role: 'work', label: `Serie ${b} av ${k}: drag ${i} av ${k40}` });
            if (i < k40) s.push({ type: 'steady', dur: 20, p0: 0.5, role: 'rest', label: 'Hvil' });
          }
          if (b < k) s.push({ type: 'steady', dur: 4 * M, p0: 0.5, role: 'rest', label: 'Seriepause' });
        }
        return s;
      };
      let n = L < 5 ? 2 : 3;
      n = fitReps(n, 1, make, min);
      return { name: `40/20 · ${n} × ${k40}`, steps: assemble(make(n), min), description: `${n} serier med ${k40} × 40 s på ${pct(on)} av FTP og 20 s hvil.` };
    },
  },

  pyramide: {
    minMin: 45, navn: 'Pyramide', system: 'vo2', seiler: 3, tags: ['variasjon', 'kort'], misliker: [],
    hvorfor: 'Dragene blir lengre og så kortere igjen. Du vet alltid hvor du er, og den andre halvdelen går nedover. Høy intensitet i en form som mange opplever som morsommere.',
    kilder: ['thum2017', 'stoggl2014'],
    build(L, min) {
      const p = r2(lerp(1.08, 1.15, L));
      const shapes = [[1, 2, 3, 4, 3, 2, 1, 2, 3, 2, 1], [1, 2, 3, 4, 3, 2, 1], [1, 2, 3, 2, 1], [1, 2, 1]];
      const fits = (sh) => (sh.reduce((a, b) => a + b, 0) * 2 - sh[sh.length - 1]) * M + durOf(warmup(true)) + durOf(cooldown()) <= min * M;
      const start = L >= 7 ? 0 : L >= 4 ? 1 : 2;
      const shape = shapes.slice(start).find(fits) || shapes[shapes.length - 1];
      const main = [];
      shape.forEach((m, i) => {
        main.push({ type: 'steady', dur: m * M, p0: p, role: 'work', label: `${m} min (${i + 1} av ${shape.length})` });
        if (i < shape.length - 1) main.push({ type: 'steady', dur: m * M, p0: 0.5, role: 'rest', label: 'Pause' });
      });
      return { name: `Pyramide ${shape.join('-')}`, steps: assemble(main, min), description: `Drag på ${shape.join('-')} min på ${pct(p)} av FTP med like lang pause.` };
    },
  },

  anaerob: {
    minMin: 45, navn: 'Anaerobe minutter', system: 'anaerob', seiler: 3, tags: ['kort'], misliker: [],
    hvorfor: 'Minuttsdrag godt over VO2maks trener evnen til å svare på rykk og korte bakker. Viktig for ritt og terreng, mindre for lange turer.',
    kilder: ['coggan', 'praksis'],
    build(L, min) {
      const p = r2(lerp(1.25, 1.45, L));
      let n = Math.round(lerp(5, 10, L));
      n = fitReps(n, 3, (k) => reps(k, M, p, 4 * M, 0.5), min);
      return { name: `Anaerob ${n} × 1 min`, steps: assemble(reps(n, M, p, 4 * M, 0.5), min), description: `${n} × 1 min på ${pct(p)} av FTP med 4 min rolig mellom.` };
    },
  },

  mikrostot: {
    minMin: 45, navn: 'Mikrostøt', system: 'anaerob', seiler: 3, tags: ['kort', 'variasjon'], misliker: [],
    hvorfor: '15 sekunder hardt og 15 sekunder lett, mange ganger. Ligner rykkene i et ritt eller på en teknisk terrengsløyfe.',
    kilder: ['coggan', 'praksis'],
    build(L, min) {
      const on = r2(lerp(1.4, 1.6, L));
      const make = (k) => {
        const s = [];
        for (let b = 1; b <= k; b++) {
          for (let i = 1; i <= 10; i++) {
            s.push({ type: 'steady', dur: 15, p0: on, role: 'work', label: `Blokk ${b} av ${k}: støt ${i} av 10` });
            if (i < 10) s.push({ type: 'steady', dur: 15, p0: 0.5, role: 'rest', label: 'Lett' });
          }
          if (b < k) s.push({ type: 'steady', dur: 5 * M, p0: 0.5, role: 'rest', label: 'Pause' });
        }
        return s;
      };
      let n = Math.round(lerp(2, 4, L));
      n = fitReps(n, 1, make, min);
      return { name: `Mikrostøt ${n} × 10 × 15/15`, steps: assemble(make(n), min), description: `${n} blokker med 10 × 15 s på ${pct(on)} av FTP og 15 s lett.` };
    },
  },

  sprint: {
    minMin: 45, navn: 'Sprinter', system: 'sprint', seiler: 3, tags: ['spurt'], misliker: [],
    hvorfor: 'Korte, maksimale spurter med lang pause trener toppfart og kraft. Treneren slipper ERG under spurten, så du bestemmer selv hvor hardt det er.',
    kilder: ['coggan', 'praksis'],
    build(L, min) {
      let n = Math.round(lerp(6, 10, L));
      const make = (k) => {
        const s = [];
        for (let i = 1; i <= k; i++) {
          s.push({ type: 'max', dur: 12, role: 'work', label: `Spurt ${i} av ${k}` });
          if (i < k) s.push({ type: 'steady', dur: 4 * M - 12, p0: 0.5, role: 'rest', label: 'Rull ut' });
        }
        return s;
      };
      n = fitReps(n, 3, make, min);
      return { name: `Sprinter ${n} × 12 s`, steps: assemble(make(n), min), description: `${n} spurter på 12 sekunder med full innsats og 4 min rolig mellom.` };
    },
  },

  apnere: {
    minMin: 40, navn: 'Åpnere', system: 'restitusjon', seiler: 1, tags: [], misliker: [],
    hvorfor: 'Kort økt dagen før eller to dager før målet. Litt intensitet holder kroppen skarp, mens det lave volumet sørger for at du er uthvilt.',
    kilder: ['bosquet2007'],
    build(L, min) {
      const main = [
        ...reps(3, M, 1.1, 2 * M, 0.55, { label: 'Åpner' }),
        { type: 'steady', dur: 2 * M, p0: 0.55, role: 'rest', label: 'Rolig' },
      ];
      for (let i = 1; i <= 3; i++) {
        main.push({ type: 'max', dur: 10, role: 'work', label: `Spurt ${i} av 3` });
        main.push({ type: 'steady', dur: 110, p0: 0.55, role: 'rest', label: 'Rull ut' });
      }
      return { name: `Åpnere ${min} min`, steps: assemble(main, min, { hard: false }), description: 'Rolig tråkk med tre korte drag og tre korte spurter.' };
    },
  },
};

/** Bygg en ferdig økt fra en familie. */
export function buildWorkout(familyId, level, minutes, extra = {}) {
  const fam = FAMILIES[familyId];
  if (!fam) throw new Error('Ukjent økttype: ' + familyId);
  const L = Math.round(Math.min(10, Math.max(1, level)) * 10) / 10;
  const out = fam.build(L, Math.max(fam.minMin || 30, Math.round(minutes)));
  return makeWorkout({
    id: `${familyId}-${String(L).replace('.', '_')}-${Math.round(minutes)}`,
    name: out.name,
    description: out.description,
    steps: out.steps,
    texts: out.texts || [],
    source: 'innebygd',
    meta: {
      family: familyId,
      level: L,
      system: fam.system,
      seiler: fam.seiler,
      hvorfor: fam.hvorfor,
      kilder: fam.kilder,
      tags: fam.tags,
      ...extra,
    },
  });
}

export const LIBRARY_ORDER = [
  'utholdenhet', 'utholdenhet_bolger', 'utholdenhet_kadens', 'utholdenhet_spurter', 'lang_med_tempo', 'restitusjon',
  'tempo', 'sweetspot', 'sweetspot_klatring', 'terskel', 'over_under',
  'vo2_8min', 'vo2_lange', 'korte_30_15', 'korte_40_20', 'pyramide',
  'anaerob', 'mikrostot', 'sprint', 'apnere',
];

export const SYSTEM_NAVN = {
  utholdenhet: 'Utholdenhet', tempo: 'Tempo', sweetspot: 'Sweetspot', terskel: 'Terskel',
  vo2: 'VO2maks', anaerob: 'Anaerob', sprint: 'Sprint', restitusjon: 'Restitusjon',
};
