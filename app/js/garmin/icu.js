// intervals.icu: henter Garmin-data (aktiviteter og helse) og sender Tråkk-økter dit.
// Garmin Connect deler ikke data direkte med nettsider, men intervals.icu henter alt fra Garmin
// og har et åpent API. Nøkkelen lagres bare i Chrome på denne Macen og sendes bare til intervals.icu.
import { kv, akt, helse } from '../store.js';
import { isoDate, addDays } from '../util.js';

const BASE = 'https://intervals.icu/api/v1';
const FORSTE_GANG_DAGER = 400; // nok til et helt år med grunnlinjer og fitness-kurve
const OVERLAPP_DAGER = 14;     // hent de siste dagene på nytt: aktiviteter og søvn kan bli endret i etterkant

const AKT_FELT = [
  'id', 'start_date_local', 'type', 'name', 'moving_time', 'elapsed_time', 'distance', 'trainer', 'source', 'external_id',
  'icu_training_load', 'hr_load', 'power_load', 'average_heartrate', 'max_heartrate', 'icu_average_watts', 'icu_weighted_avg_watts',
  'icu_ftp', 'icu_rolling_ftp', 'icu_zone_times', 'icu_hr_zone_times', 'icu_rpe', 'feel', 'calories', 'total_elevation_gain', 'device_name',
].join(',');

const HELSE_FELT = [
  'id', 'ctl', 'atl', 'restingHR', 'hrv', 'hrvSDNN', 'sleepSecs', 'sleepScore', 'sleepQuality', 'avgSleepingHR',
  'weight', 'bodyFat', 'vo2max', 'steps', 'readiness', 'spO2', 'respiration', 'soreness', 'fatigue', 'stress', 'mood', 'motivation',
].join(',');

export const ICU_STD = { athleteId: '0', apiKey: '', navn: null, sistSynk: null, sendOkter: true, strava: 0 };

export const icu = {
  cfg: { ...ICU_STD },

  async load() {
    this.cfg = { ...ICU_STD, ...((await kv.get('icu')) || {}) };
    return this.cfg;
  },
  save() { return kv.set('icu', this.cfg); },
  get tilkoblet() { return !!this.cfg.apiKey && !!this.cfg.navn; },

  /** Sjekker nøkkelen og henter utøveren. Lagrer bare hvis det virker. */
  async kobleTil(athleteId, apiKey) {
    const id = (athleteId || '').trim() || '0';
    const key = (apiKey || '').trim();
    if (!key) throw new Error('Lim inn API-nøkkelen fra intervals.icu.');
    const a = await call({ athleteId: id, apiKey: key }, '/athlete/{id}');
    this.cfg = { ...this.cfg, athleteId: a.id || id, apiKey: key, navn: a.name || a.firstname || 'Utøver', ftpIcu: rideSetting(a)?.ftp || null };
    await this.save();
    return a;
  },

  async kobleFra() {
    this.cfg = { ...ICU_STD };
    await kv.del('icu');
    await akt.clear();
    await helse.clear();
  },

  /**
   * Henter nye og endrede aktiviteter og helsedata. Første gang hentes over et år bakover.
   * Returnerer { aktiviteter, helsedager, strava }.
   */
  async synk({ helt = false, idag = isoDate() } = {}) {
    if (!this.tilkoblet) throw new Error('intervals.icu er ikke koblet til.');
    const fra = helt || !this.cfg.sistSynk ? addDays(idag, -FORSTE_GANG_DAGER) : addDays(this.cfg.sistSynk.slice(0, 10), -OVERLAPP_DAGER);
    const [acts, well, ath] = await Promise.all([
      call(this.cfg, '/athlete/{id}/activities', { query: { oldest: fra, newest: idag + 'T23:59:59', fields: AKT_FELT } }),
      call(this.cfg, '/athlete/{id}/wellness', { query: { oldest: fra, newest: idag, fields: HELSE_FELT } }),
      call(this.cfg, '/athlete/{id}'),
    ]);
    const list = Array.isArray(acts) ? acts : [];
    // Strava gir bare tomme stubber via API-et. De telles, men lagres ikke.
    const strava = list.filter((a) => a.source === 'STRAVA' && !a.type).length;
    const ekte = list.filter((a) => a.type && a.start_date_local);
    await akt.putMany(ekte);
    await helse.putMany((Array.isArray(well) ? well : []).filter((w) => w.id));
    this.cfg.sistSynk = new Date().toISOString();
    this.cfg.navn = ath?.name || this.cfg.navn;
    this.cfg.ftpIcu = rideSetting(ath)?.ftp || this.cfg.ftpIcu || null;
    this.cfg.strava = strava;
    await this.save();
    return { aktiviteter: ekte.length, helsedager: (well || []).length, strava };
  },

  /** Laster opp en Tråkk-økt som .fit. Returnerer aktivitets-id-en i intervals.icu. */
  async lastOpp(ride) {
    if (!this.tilkoblet || !ride?.fit) return null;
    const fd = new FormData();
    fd.append('file', new Blob([ride.fit], { type: 'application/octet-stream' }), ride.fitName || `trakk-${ride.id}.fit`);
    const r = await call(this.cfg, '/athlete/{id}/activities', {
      method: 'POST', body: fd,
      query: { name: ride.workout?.name || 'Tråkk', external_id: `trakk-${ride.id}`, device_name: 'Tråkk' },
    });
    return r?.activities?.[0]?.id || r?.id || null;
  },

  async alleAktiviteter() { return akt.all(); },
  async alleHelsedager() { return helse.all(); },
};

function rideSetting(a) {
  return (a?.sportSettings || []).find((s) => (s.types || []).includes('Ride')) || null;
}

async function call(cfg, path, { method = 'GET', body, query } = {}) {
  const url = new URL(BASE + path.replace('{id}', encodeURIComponent(cfg.athleteId || '0')));
  for (const [k, v] of Object.entries(query || {})) if (v != null && v !== '') url.searchParams.set(k, v);
  let res;
  try {
    res = await fetch(url, {
      method, body,
      headers: { Authorization: 'Basic ' + btoa('API_KEY:' + cfg.apiKey), Accept: 'application/json' },
    });
  } catch {
    throw new Error('Får ikke kontakt med intervals.icu. Sjekk nettet og prøv igjen.');
  }
  if (res.status === 401) throw new Error('intervals.icu godtok ikke API-nøkkelen. Kopier den på nytt fra intervals.icu → Settings → Developer Settings.');
  if (res.status === 403) throw new Error('Nøkkelen har ikke tilgang til denne utøveren. Sjekk utøver-ID-en, eller la feltet stå tomt.');
  if (res.status === 404) throw new Error('Fant ikke utøveren. Skriv inn utøver-ID-en din fra intervals.icu (den begynner med «i»).');
  if (res.status === 429) throw new Error('intervals.icu ber oss vente litt. Prøv igjen om et minutt.');
  if (!res.ok) throw new Error(`intervals.icu svarte med feil ${res.status}. Prøv igjen senere.`);
  if (res.status === 204) return null;
  const txt = await res.text();
  return txt ? JSON.parse(txt) : null;
}
