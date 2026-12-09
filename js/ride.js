// Livsløpet til en økt: klargjøring, kjøring, lagring (.fit) og oppfølging.
import { app, toast, navigate } from './app.js';
import { devices } from './devices.js';
import { Player } from './workout/player.js';
import { buildRampTest, rampChecker } from './workout/ramp.js';
import { encodeActivity } from './fit/fit.js';
import { rideStats } from './rideStats.js';
import { rides, kv } from './store.js';
import { icu } from './garmin/icu.js';
import { oppdaterPlan } from './plan/dynamisk.js';
import { folderPermission, writeFile, folderSupported, pickFolder } from './files/folder.js';
import { mountRide, toggleFullscreen } from './ui/views/ride.js';
import { audio, unlockAudio, setSound } from './ui/audio.js';
import { icon, esc } from './ui/dom.js';
import { profileSvg } from './ui/chart.js';
import { workoutLoad, totalDuration } from './workout/model.js';
import { fmtDuration, fmtNum, slug, fmtClock, fmtDate, isoDate } from './util.js';
import { rute as finnRute, anslattTid } from './rute/ruter.js';
import { hentRekorder, lagreRekorder } from './rute/okt.js';
import { hoydeSvg, km } from './ui/ruteSvg.js';

let current = null;
export const isRiding = () => !!current;

function fitName(ride) {
  const d = new Date(ride.startedAt);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}_${slug(ride.workout.name)}.fit`;
}

/** Dialog før start: utstyr, mappe og FTP. */
export async function prepareRide(workout, opts = {}) {
  if (current) { toast('En økt kjører allerede.', 'warn'); return; }
  const dlg = document.getElementById('dlg');
  const isRamp = workout.meta?.family === 'ramptest';
  const load = workoutLoad(workout, app.profile.ftp);
  const ruteDef = opts.rute ? finnRute(opts.rute.id) : null;
  const rek = ruteDef ? (await hentRekorder())[ruteDef.id] || null : null;
  let vansk = app.settings.stigningsfolelse ?? 0.5;
  const masse = (app.profile.vekt || 75) + 8;
  const ruteHode = () => {
    const anslag = anslattTid(ruteDef, app.profile.ftp * 0.75, masse);
    return `<h2 class="h-sec">${esc(ruteDef.navn)}</h2>
        ${hoydeSvg(ruteDef, { width: 600, height: 80, cls: 'hoyde prep-h' }).svg}
        <p class="small muted">${km(ruteDef.lengde)} km · ${ruteDef.hm} høydemeter · rundt ${fmtClock(anslag)} på 75 % av FTP</p>
        <div class="field"><span class="label-text">Stigning på treneren</span>
          <div class="choices" role="radiogroup" aria-label="Stigning på treneren">${[0.25, 0.5, 0.75, 1].map((v) => `<label class="choice"><input type="radio" name="vanskelighet" value="${v}" ${v === vansk ? 'checked' : ''}><span>${v * 100} %</span></label>`).join('')}</div>
          <span class="small muted">Hvor mye av bakken du kjenner i pedalene. 50 % er vanlig på en smarttrener; farten regnes alltid med full stigning.</span></div>
        <p class="small">${rek?.beste ? `Rekorden din er <b class="num">${fmtClock(rek.beste.tid)}</b> (${esc(fmtDate(isoDate(new Date(rek.beste.dato)), true))}). Spøkelset sykler den turen ved siden av deg.` : 'Første tur på ruta: tida di blir rekorden og spøkelset neste gang.'}</p>`;
  };
  const render = () => {
    const t = devices.trainerStatus;
    const hr = devices.heartRate();
    const folderOk = app.folderPerm === 'granted';
    dlg.innerHTML = `
    <form method="dialog" class="prep">
      <div class="dlg-body">
        ${ruteDef ? ruteHode() : `<h2 class="h-sec">${esc(workout.name)}</h2>
        ${profileSvg(workout, { ftp: app.profile.ftp, width: 600, height: 70 })}
        <p class="small muted">${fmtDuration(totalDuration(workout))}${isRamp ? '' : ` · TSS ${load.tss} · FTP ${app.profile.ftp} W`}</p>`}
        <div>
          <div class="dev-row">
            ${icon('bluetooth-connected')}<div><div class="nm">Trener</div><div class="st ${t === 'tilkoblet' ? 'ok' : 'warn'}">${t === 'tilkoblet' ? esc(devices.trainerName) + ' er tilkoblet' : (ruteDef ? 'Ikke tilkoblet. Uten trener kjenner du ikke bakkene.' : 'Ikke tilkoblet. Uten trener får du ikke ERG.')}</div></div>
            ${t === 'tilkoblet' ? '' : `<button type="button" class="btn sm" data-p="trainer">Koble til</button>`}
          </div>
          <div class="dev-row">
            ${icon('heartbeat')}<div><div class="nm">Puls</div><div class="st ${hr.hr ? 'ok' : ''}">${hr.hr ? `${hr.hr} slag/min ${hr.source === 'belte' ? 'fra pulsbeltet' : 'via treneren'}` : 'Ingen puls ennå. Pulsen kommer ofte via treneren etter noen sekunder.'}</div></div>
            ${devices.strap ? '' : `<button type="button" class="btn sm quiet" data-p="strap">Koble pulsbelte</button>`}
          </div>
          <div class="dev-row">
            ${icon('folder-simple')}<div><div class="nm">Lagring</div><div class="st ${folderOk ? 'ok' : 'warn'}">${folderOk ? `.fit lagres i «${esc(app.folder.name)}»` : app.folder ? `Trykk Start for å gi tilgang til «${esc(app.folder.name)}»` : 'Ingen mappe valgt. Økta lagres i appen, og du kan laste ned .fit etterpå.'}</div></div>
            ${app.folder || !folderSupported() ? '' : `<button type="button" class="btn sm quiet" data-p="folder">Velg mappe</button>`}
          </div>
        </div>
        ${isRamp ? `<p class="small prose">${esc(workout.description)}</p>` : ''}
      </div>
      <div class="dlg-foot">
        <button class="btn quiet sm" value="avbryt">Avbryt</button>
        <button class="btn primary" value="start" autofocus>${icon('play', { bold: true })}Start økta</button>
      </div>
    </form>`;
  };
  render();
  const onStatus = () => { if (dlg.open) render(); };
  devices.addEventListener('status', onStatus);
  const hrTimer = setInterval(onStatus, 2000);
  dlg.onchange = (e) => { if (e.target.name === 'vanskelighet') vansk = +e.target.value; };
  dlg.onclick = async (e) => {
    const b = e.target.closest('[data-p]');
    if (!b) return;
    e.preventDefault();
    try {
      if (b.dataset.p === 'trainer') await devices.connectTrainer();
      if (b.dataset.p === 'strap') await devices.connectStrap();
      if (b.dataset.p === 'folder') { app.folder = await pickFolder(); app.folderPerm = await folderPermission(app.folder); }
    } catch { /* meldingen vises i statuslinja */ }
    render();
  };
  dlg.showModal();
  const answer = await new Promise((res) => dlg.addEventListener('close', () => res(dlg.returnValue), { once: true }));
  devices.removeEventListener('status', onStatus);
  clearInterval(hrTimer);
  dlg.onclick = null;
  dlg.onchange = null;
  if (answer !== 'start') return;
  if (ruteDef) {
    app.settings.stigningsfolelse = vansk;
    app.saveSettings();
    opts = { ...opts, rute: { def: ruteDef, masse, vekt: app.profile.vekt || null, vanskelighet: vansk, spokelse: rek?.beste?.serie || null, rekorder: rek } };
  }

  // Brukerklikket gir lov til lyd, mappe og fullskjerm.
  unlockAudio();
  setSound(app.settings.lyd);
  if (app.folder && app.folderPerm !== 'granted') app.folderPerm = await folderPermission(app.folder, true);
  if (devices.trainerStatus !== 'tilkoblet' && app.settings.simulator) await devices.useSimulator({ ftp: app.profile.ftp, timeScale: app.timeScale });
  startRide(workout, opts);
}

export function startRide(workout, opts = {}) {
  const isRamp = workout.meta?.family === 'ramptest';
  const player = new Player({
    workout,
    ftp: app.profile.ftp,
    devices,
    audio,
    settings: { autoPause: app.settings.autoPause },
    timeScale: app.timeScale,
    ramp: isRamp ? rampChecker() : null,
    rute: opts.rute?.def ? opts.rute : null,
  });
  const root = document.getElementById('ride');
  document.body.classList.add('riding');
  const unmount = mountRide(root, player);
  opts = { ...opts, simulert: devices.isSim };
  current = { player, opts, unmount };
  player.addEventListener('checkpoint', () => { kv.set('aktiv-okt', { ...player.snapshot(false), planSession: opts.planSession || null }).catch(() => {}); });
  player.addEventListener('finished', (e) => finishRide(e.detail.ride, { ...opts, early: e.detail.early, reason: e.detail.reason }));
  player.start();
  if (opts.fullscreen) toggleFullscreen();
  return player;
}

/** Lagre økta: IndexedDB, .fit i mappa, planstatus. Går til oppsummeringen. */
export async function finishRide(ride, opts = {}) {
  const c = current;
  current = null;
  c?.unmount?.();
  document.body.classList.remove('riding');
  await saveRide(ride, opts);
}

export async function saveRide(ride, opts = {}) {
  if (!ride.samples.length) {
    await kv.del('aktiv-okt');
    toast('Økta var for kort til å lagres.', 'warn');
    navigate('#/hjem');
    return null;
  }
  const stats = rideStats(ride);
  const fit = encodeActivity(ride, stats);
  const rec = {
    ...ride,
    planSession: opts.planSession || ride.planSession || null,
    stats,
    fitName: fitName(ride),
    fit,
    fileSaved: false,
    simulert: !!(opts.simulert ?? ride.simulert),
    feedback: null,
    early: !!opts.early,
  };
  // Ruter: rekorder for hele ruta og stigningene (lagres på økta som rute.pr).
  if (rec.rute) await lagreRekorder(rec).catch(() => {});
  // Til mappa
  if (app.folder) {
    try {
      const perm = await folderPermission(app.folder, false);
      app.folderPerm = perm;
      if (perm === 'granted') {
        await writeFile(app.folder, rec.fitName, fit);
        rec.fileSaved = true;
      }
    } catch (err) {
      toast('Kunne ikke skrive .fit-fila til mappa: ' + err.message, 'bad', 9000);
    }
  }
  await rides.put(rec);
  await kv.del('aktiv-okt');

  // Planen: marker økta som gjort.
  const sid = rec.planSession;
  if (sid && app.plan) {
    for (const w of app.plan.uker) for (const s of w.okter) if (s.id === sid) { s.status = 'gjort'; s.rideId = rec.id; }
    await app.savePlan();
  }
  await app.refreshRides();
  await oppdaterPlan().catch(() => {});
  if (app.folder && rec.fileSaved) backupToFolder().catch(() => {});
  sendTilIcu(rec);
  toast(rec.fileSaved ? `Lagret ${rec.fitName}` : 'Økta er lagret i appen. Last ned .fit fra oppsummeringen.', rec.fileSaved ? 'ok' : 'warn', 7000);
  navigate(`#/okt/${rec.id}`);
  return rec;
}

/** Sender økta til intervals.icu i bakgrunnen hvis det er slått på. Feil stopper ikke lagringen. */
function sendTilIcu(rec) {
  if (rec.simulert || !icu.tilkoblet || !icu.cfg.sendOkter) return;
  icu.lastOpp(rec)
    .then(async (id) => { if (id) { rec.icuId = id; await rides.put(rec); } })
    .catch((err) => toast('Økta er lagret, men ble ikke sendt til intervals.icu: ' + err.message, 'warn', 9000));
}

/** Sikkerhetskopi av plan, profil og historikk (uten måledata) i samme mappe. */
export async function backupToFolder() {
  if (!app.folder || app.folderPerm !== 'granted') return;
  const all = await rides.list();
  const data = {
    app: 'Tråkk', versjon: 1, laget: new Date().toISOString(),
    profil: app.profile, innstillinger: app.settings, nivaa: app.levels, goy: app.funScores,
    nivaahistorikk: app.levelHistory, ftphistorikk: app.ftpHistory, plan: app.plan,
    okter: all.map(({ fit, ...r }) => r),
  };
  await writeFile(app.folder, 'trakk-sikkerhetskopi.json', new Blob([JSON.stringify(data)], { type: 'application/json' }));
}

/** En økt som ble avbrutt (fane lukket, krasj): tilby å lagre den. */
export async function interruptedRide() {
  const snap = await kv.get('aktiv-okt');
  if (!snap || !snap.samples?.length) return null;
  return snap;
}

export async function saveInterrupted(snap) {
  const last = snap.samples[snap.samples.length - 1];
  snap.endedAt = last.t + 1000;
  if (snap.laps?.length === 0 || (snap.laps && snap.laps[snap.laps.length - 1].end < last.t)) {
    const start = snap.laps?.length ? snap.laps[snap.laps.length - 1].end : snap.startedAt;
    snap.laps = [...(snap.laps || []), { start, end: last.t + 1000, step: snap.workout.steps.length - 1 }];
  }
  return saveRide(snap, { planSession: snap.planSession, early: true });
}

export function rampWorkout() { return buildRampTest(app.profile.ftp || 200); }
export { fmtNum };
