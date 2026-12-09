// Historikk: tidligere økter, lagringsmappe og sikkerhetskopi.
import { icon, esc } from '../dom.js';
import { app, toast } from '../../app.js';
import { rides } from '../../store.js';
import { pickFolder, folderPermission, writeFile, listFitFiles, folderSupported } from '../../files/folder.js';
import { backupToFolder } from '../../ride.js';
import { OPPLEVELSE } from '../../plan/progress.js';
import { fmtDateTime, fmtDuration, fmtNum, fmtDate, isoDate, DAGER_KORT } from '../../util.js';
import { status as merkeStatus } from '../../merker.js';

export function renderHistory(root) {
  const draw = async () => {
    const list = app.rides;
    let files = null;
    if (app.folder && app.folderPerm === 'granted') { try { files = await listFitFiles(app.folder); } catch { files = null; } }
    const missing = list.filter((r) => !r.fileSaved).length;
    root.innerHTML = `
    <div class="plan-top" style="margin-bottom:var(--s5)">
      <div><h1 class="h-page">Historikk</h1><p class="lead" style="margin-top:var(--s2)">${list.length ? `${list.length} ${list.length === 1 ? 'økt' : 'økter'}, ${fmtDuration(list.reduce((a, r) => a + (r.stats?.durationS || 0), 0))} til sammen.` : 'Ingen økter ennå.'}</p></div>
    </div>
    <div class="grid-2">
      <section>
        ${list.length ? `<div class="list ride-list">
          <div class="row head" aria-hidden="true"><span class="label">Dato</span><span class="label">Økt</span><span class="label">Tid</span><span class="label">NP</span><span class="label">TSS</span><span class="label">Puls</span><span class="label">Kjentes</span></div>
          ${list.map((r, i) => `${mndHode(list, i)}<a class="row" href="#/okt/${r.id}" style="text-decoration:none">
            <span class="small" title="${esc(fmtDateTime(r.startedAt))}">${esc(kortDato(r.startedAt))}</span>
            <span><span class="nm">${esc(r.workout.name)}</span>${r.simulert ? ' <span class="tag">Simulert</span>' : ''}${r.fileSaved ? '' : `<br><span class="sub" style="color:var(--warn)">.fit ikke lagret i mappa</span>`}</span>
            <span class="num">${fmtDuration(r.stats?.durationS || 0)}</span>
            <span class="num">${r.stats?.np ?? '–'}</span>
            <span class="num">${r.stats ? fmtNum(r.stats.tss, 0) : '–'}</span>
            <span class="num">${r.stats?.avgHr || '–'}</span>
            <span class="small">${r.feedback ? esc(OPPLEVELSE.find((o) => o.id === r.feedback.opplevelse)?.navn || '') : `<span class="muted">Mangler</span>`}</span>
          </a>`).join('')}
        </div>` : `<div class="empty"><h3>Ingen økter ennå</h3><p class="prose">Når du har fullført en økt, lagres den her og som .fit-fil i mappa di. Fila kan lastes opp til intervals.icu, Strava eller Garmin Connect.</p><a class="btn primary" href="#/okter">Finn en økt</a></div>`}
      </section>
      <aside class="stack">
        ${merkePanel()}
        <section class="panel">
          <div class="panel-head"><h2 class="h-sec">Lagringsmappe</h2></div>
          ${!folderSupported() ? `<p class="prose">Denne nettleseren kan ikke skrive til mapper. Bruk Chrome på Macen. Du kan fortsatt laste ned hver .fit-fil.</p>` : app.folder ? `
            <p class="prose">${icon('folder-simple', { size: 18 }).replace('class="ico ', 'style="display:inline;vertical-align:-3px;margin-right:6px" class="ico ')}<b>${esc(app.folder.name)}</b></p>
            <p class="small ${app.folderPerm === 'granted' ? '' : 'muted'}" style="${app.folderPerm === 'granted' ? 'color:var(--ok)' : ''}">${app.folderPerm === 'granted' ? `Tilgang gitt${files ? ` · ${files.length} .fit-filer i mappa` : ''}` : 'Chrome trenger ny tillatelse. Trykk «Gi tilgang». Velg «Tillat ved hvert besøk» for å slippe dette.'}</p>
            <div class="btn-row" style="margin-top:var(--s3)">
              ${app.folderPerm !== 'granted' ? `<button class="btn sm" id="grant">Gi tilgang</button>` : ''}
              <button class="btn sm quiet" id="pick">Velg en annen mappe</button>
            </div>
            ${missing && app.folderPerm === 'granted' ? `<p class="small" style="margin-top:var(--s3)">${missing} ${missing === 1 ? 'økt mangler' : 'økter mangler'} .fit-fil i mappa. <button class="linkish" id="resave">Lagre dem nå</button></p>` : ''}
          ` : `<p class="prose">Velg en mappe én gang, for eksempel «Trening» i Dokumenter eller iCloud Drive. Etter hver økt lagres .fit-fila der automatisk, sammen med en sikkerhetskopi av planen og historikken.</p>
            <div class="btn-row" style="margin-top:var(--s3)"><button class="btn sm" id="pick">${icon('folder-open', { size: 16 })}Velg mappe</button></div>`}
        </section>
        <section class="panel">
          <div class="panel-head"><h2 class="h-sec">Sikkerhetskopi</h2></div>
          <p class="prose small">Planen, nivåene og historikken ligger i Chrome på denne Macen. Sikkerhetskopien er en .json-fil uten måledataene (de ligger i .fit-filene).</p>
          <div class="btn-row" style="margin-top:var(--s3)"><a class="btn sm quiet" href="#/innstillinger">Eksporter eller importer</a></div>
        </section>
      </aside>
    </div>`;
  };

  root.addEventListener('click', async (e) => {
    try {
      if (e.target.closest('#pick')) { app.folder = await pickFolder(); app.folderPerm = await folderPermission(app.folder); toast(`Økter lagres nå i «${app.folder.name}».`); await draw(); }
      if (e.target.closest('#grant')) { app.folderPerm = await folderPermission(app.folder, true); await draw(); }
      if (e.target.closest('#resave')) {
        let n = 0;
        for (const r of app.rides.filter((x) => !x.fileSaved)) {
          const full = await rides.get(r.id);
          await writeFile(app.folder, full.fitName, full.fit);
          full.fileSaved = true; await rides.put(full); n++;
        }
        await app.refreshRides();
        await backupToFolder();
        toast(`Lagret ${n} .fit-filer.`);
        await draw();
      }
    } catch (err) { if (err.name !== 'AbortError') toast(err.message, 'bad'); }
  });
  draw();
}

function merkePanel() {
  const st = merkeStatus({ rides: app.rides, ftpHistory: app.ftpHistory, plan: app.plan, eget: app.settings.ukemaal });
  const n = st.merker.filter((m) => m.oppnadd).length;
  const fmtV = (m) => `${fmtNum(m.verdi, m.enhet === 't' ? 1 : 0)}${m.enhet ? ' ' + m.enhet : ''} av ${fmtNum(m.mal)}${m.enhet ? ' ' + m.enhet : ''}`;
  return `<section class="panel" id="merker" aria-labelledby="merker-h">
    <div class="panel-head"><h2 class="h-sec" id="merker-h">Merker</h2><span class="small muted">${n} av ${st.merker.length} · trinn ${st.trinn.trinn} · ${fmtNum(st.xp)} XP</span></div>
    <ul class="merke-grid">${st.merker.map((m) => `<li class="merke${m.oppnadd ? ' tatt' : ''}">
      ${icon(m.ikon, { size: 20, bold: true })}
      <div><b>${esc(m.navn)}</b><span class="small muted">${esc(m.tekst)}</span>
      ${m.oppnadd ? `<span class="small">${m.oppnadd.rideId ? `<a href="#/okt/${m.oppnadd.rideId}">${esc(fmtDate(isoDate(new Date(m.oppnadd.t)), true))}</a>` : esc(fmtDate(isoDate(new Date(m.oppnadd.t)), true))}</span>`
        : `<span class="merke-bar" aria-hidden="true"><i style="width:${Math.round(m.andel * 100)}%"></i></span><span class="small muted num">${fmtV(m)}</span>`}</div>
    </li>`).join('')}</ul>
    <p class="small muted" style="margin-top:var(--s4)">XP: 10 per minutt, 50 for en planlagt økt og 100 per merke. Rekka teller uker på rad med ukemålet nådd. Simulerte økter teller ikke.</p>
  </section>`;
}

const MANED = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const mndNokkel = (ms) => { const d = new Date(ms); return d.getFullYear() * 12 + d.getMonth(); };

/** «man. 7. des. 18:00» */
function kortDato(ms) {
  const d = new Date(ms);
  return `${DAGER_KORT[(d.getDay() + 6) % 7].toLowerCase()}. ${fmtDate(isoDate(d))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Overskrift før første økt i hver måned, med antall, tid og TSS for måneden. */
function mndHode(list, i) {
  const k = mndNokkel(list[i].startedAt);
  if (i > 0 && mndNokkel(list[i - 1].startedAt) === k) return '';
  const mnd = list.filter((r) => mndNokkel(r.startedAt) === k);
  const d = new Date(list[i].startedAt);
  const tid = mnd.reduce((a, r) => a + (r.stats?.durationS || 0), 0);
  const tss = mnd.reduce((a, r) => a + (r.stats?.tss || 0), 0);
  return `<div class="row mnd"><h3 class="label">${MANED[d.getMonth()]} ${d.getFullYear()}</h3><span class="small muted">${mnd.length} ${mnd.length === 1 ? 'økt' : 'økter'} · ${fmtDuration(tid)} · TSS ${fmtNum(tss, 0)}</span></div>`;
}
