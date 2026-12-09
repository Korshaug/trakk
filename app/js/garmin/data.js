// Samler data fra Tråkk og intervals.icu og regner ut alt sidene trenger. Mellomlagres til neste synk.
import { app } from '../app.js';
import { rides } from '../store.js';
import { icu } from './icu.js';
import { slaSammen, formKurve, ukevolum, fordeling, trend, dagsform, eftpForslag, helseSignaler } from './analyse.js';
import { isoDate, addDays } from '../util.js';
import { mmp, ftpFunn } from '../kraft.js';

/** Økter med effektkurve. Eldre økter uten lagret kurve regnes ut fra målepunktene. */
export function kraftOkter(trakk) {
  return trakk.filter((r) => !r.simulert && r.startedAt && (r.stats?.mmp || r.samples?.length))
    .map((r) => ({ id: r.id, t: r.startedAt, dato: isoDate(new Date(r.startedAt)), navn: r.workout?.name || 'Økt', ramp: r.workout?.meta?.family === 'ramptest', mmp: r.stats?.mmp || mmp(r.samples) }));
}

let cache = null;
let cacheKey = '';

/** Alt for Form-siden, I dag og stagnasjonshjelperen. null hvis det ikke finnes noen data. */
export async function hentAnalyse(idag = isoDate()) {
  const key = `${idag}|${icu.cfg.sistSynk || ''}|${app.rides.length}|${app.rides[0]?.id || ''}|${app.profile.ftp}`;
  if (cache && key === cacheKey) return cache;
  const [icuAkt, helse, trakk] = await Promise.all([icu.alleAktiviteter(), icu.alleHelsedager(), rides.all()]);
  const akts = slaSammen(trakk, icuAkt);
  const kurve = formKurve(akts, { fra: addDays(idag, -365), til: idag, helse });
  const hrv = trend(helse, 'hrv', { idag });
  const hvilepuls = trend(helse, 'restingHR', { idag });
  const sovn = trend(helse, 'sleepSecs', { idag });
  const na = kurve[kurve.length - 1] || null;
  const kraft = kraftOkter(trakk);
  cache = {
    idag, akts, helse, kurve,
    uker: ukevolum(akts, { uker: 16, idag }),
    fordeling: {
      alle: fordeling(akts, { fra: addDays(idag, -27), til: idag }),
      sykkel: fordeling(akts, { fra: addDays(idag, -27), til: idag, kat: 'sykkel' }),
    },
    helsemaal: {
      hrv, restingHR: hvilepuls, sleepSecs: sovn,
      weight: trend(helse, 'weight', { idag }),
      vo2max: trend(helse, 'vo2max', { idag }),
      steps: trend(helse, 'steps', { idag }),
    },
    dagsform: dagsform({ hrv, hvilepuls, sovn, form: icu.tilkoblet && akts.length ? na : null, idag }),
    eftp: eftpForslag(akts, app.profile.ftp, idag),
    kraft,
    ftpFunn: ftpFunn(kraft, app.profile.ftp, idag),
    signaler: icu.tilkoblet ? helseSignaler({ akts, kurve, hrv, hvilepuls, sovn, idag }) : [],
    harGarmin: icuAkt.length > 0 || helse.length > 0,
  };
  cacheKey = key;
  return cache;
}

export function glemAnalyse() { cache = null; cacheKey = ''; }

/** Synk i bakgrunnen hvis det er over en time siden sist. Sender «icu-synk» når nye data er på plass. */
export async function autoSynk({ maksAlderMin = 60 } = {}) {
  if (!icu.tilkoblet) return;
  const alder = icu.cfg.sistSynk ? (Date.now() - Date.parse(icu.cfg.sistSynk)) / 60000 : Infinity;
  if (alder < maksAlderMin) return;
  try {
    await icu.synk();
    glemAnalyse();
    window.dispatchEvent(new CustomEvent('icu-synk'));
  } catch (err) {
    icu.sisteFeil = err.message;
  }
}
