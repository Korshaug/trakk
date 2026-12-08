// Syntetiske data i intervals.icu-format (aktiviteter og wellness), brukt av enhetstestene og som
// falsk intervals.icu i e2e. Deterministisk. Dette er IKKE ekte data: en fotballspiller som også sykler.

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); const x = new Date(y, m - 1, d); x.setDate(x.getDate() + n); return iso(x); };
const wd = (s) => { const [y, m, d] = s.split('-').map(Number); return (new Date(y, m - 1, d).getDay() + 6) % 7; };

/**
 * @param {string} idag  ÅÅÅÅ-MM-DD
 * @param {'rolig'|'forsiktig'|'klar'} scenario  hvordan siste uke ser ut
 */
export function lagIcuData(idag, { dager = 400, scenario = 'forsiktig', seed = 7 } = {}) {
  const r = rng(seed);
  const gauss = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const acts = [];
  const well = [];
  let id = 1000;
  let ctl = 38, atl = 40;
  for (let i = dager - 1; i >= 0; i--) {
    const dato = addDays(idag, -i);
    const w = wd(dato);
    const mnd = +dato.slice(5, 7);
    const sesong = mnd >= 3 && mnd <= 10;
    const dagens = [];
    const add = (o) => dagens.push({ id: 'i' + id++, icu_athlete_id: 'i0', ...o });
    // fotball: trening tirsdag og torsdag, kamp lørdag i sesong
    if ((w === 1 || w === 3) && r() < 0.92) {
      const min = 85 + Math.round(r() * 15);
      add({ type: 'Soccer', name: 'Fotballtrening', start_date_local: `${dato}T18:00:00`, moving_time: min * 60, elapsed_time: min * 60 + 300, distance: 6500 + r() * 2000, source: 'GARMIN_CONNECT',
        icu_training_load: Math.round(min * 0.9 + gauss() * 6), average_heartrate: 142 + gauss() * 5, max_heartrate: 186, icu_hr_zone_times: [min * 60 * 0.35, min * 60 * 0.25, min * 60 * 0.18, min * 60 * 0.12, min * 60 * 0.07, min * 60 * 0.02, min * 60 * 0.01].map(Math.round), device_name: 'Garmin Forerunner 265' });
    }
    if (w === 5 && sesong && r() < 0.85) {
      add({ type: 'Soccer', name: 'Kamp', start_date_local: `${dato}T14:00:00`, moving_time: 95 * 60, elapsed_time: 110 * 60, distance: 9800 + r() * 1500, source: 'GARMIN_CONNECT',
        icu_training_load: Math.round(120 + gauss() * 10), average_heartrate: 158 + gauss() * 4, max_heartrate: 192, icu_hr_zone_times: [800, 1100, 1100, 1300, 900, 400, 100], device_name: 'Garmin Forerunner 265' });
    }
    // sykkel ute søndag i sommerhalvåret
    if (w === 6 && mnd >= 4 && mnd <= 9 && r() < 0.7) {
      const min = 90 + Math.round(r() * 60);
      add({ type: 'Ride', name: 'Søndagstur', start_date_local: `${dato}T10:00:00`, moving_time: min * 60, elapsed_time: min * 60 + 600, distance: min * 480, source: 'GARMIN_CONNECT', trainer: false,
        icu_training_load: Math.round(min * 0.75), average_heartrate: 132, icu_weighted_avg_watts: 205, icu_rolling_ftp: 262,
        icu_zone_times: [{ id: 'Z1', secs: min * 15 }, { id: 'Z2', secs: min * 30 }, { id: 'Z3', secs: min * 10 }, { id: 'Z4', secs: min * 4 }, { id: 'Z5', secs: min * 1 }, { id: 'Z6', secs: 0 }, { id: 'Z7', secs: 0 }, { id: 'SS', secs: min * 6 }], device_name: 'Garmin Edge 540' });
    }
    // løping og styrke
    if (w === 0 && r() < 0.5) add({ type: 'WeightTraining', name: 'Styrke', start_date_local: `${dato}T16:00:00`, moving_time: 2700, elapsed_time: 3000, source: 'GARMIN_CONNECT', icu_training_load: 25, average_heartrate: 108 });
    if (w === 4 && !sesong && r() < 0.6) add({ type: 'Run', name: 'Rolig løpetur', start_date_local: `${dato}T17:00:00`, moving_time: 2400, elapsed_time: 2500, distance: 7000, source: 'GARMIN_CONNECT', icu_training_load: 38, average_heartrate: 139, icu_hr_zone_times: [600, 1500, 250, 50, 0, 0, 0] });
    acts.push(...dagens);
    const load = dagens.reduce((s, a) => s + (a.icu_training_load || 0), 0);
    ctl += (load - ctl) / 42; atl += (load - atl) / 7;

    // helse
    const sisteUke = i < 7;
    let hrv = Math.exp(Math.log(78) + gauss() * 0.11);
    let rhr = Math.round(47 + gauss() * 1.3);
    let sovn = Math.round((7.6 + gauss() * 0.55) * 3600);
    if (sisteUke && scenario !== 'klar') hrv *= 0.78;
    if (sisteUke && scenario === 'rolig') { rhr += 5; sovn -= 4200; }
    well.push({
      id: dato, ctl: Math.round(ctl * 10) / 10, atl: Math.round(atl * 10) / 10, restingHR: rhr, hrv: Math.round(hrv), hrvSDNN: null,
      sleepSecs: sovn, sleepScore: Math.round(78 + gauss() * 6), avgSleepingHR: rhr + 3, weight: Math.round((74.2 + gauss() * 0.3 - i * 0.002) * 10) / 10,
      vo2max: Math.round(53 + (dager - i) / dager * 2), steps: Math.round(9500 + gauss() * 2500),
    });
  }
  // En Strava-stubb (API-et gir ikke innhold for disse)
  acts.push({ id: 'i9999', start_date_local: `${addDays(idag, -3)}T07:00:00`, source: 'STRAVA', _note: 'STRAVA activities are not available via the API' });
  return { acts: acts.sort((a, b) => (a.start_date_local < b.start_date_local ? 1 : -1)), well, athlete: { id: 'i123456', name: 'Testutøver', sportSettings: [{ types: ['Ride', 'VirtualRide'], ftp: 255, lthr: 172, max_hr: 196 }] } };
}
