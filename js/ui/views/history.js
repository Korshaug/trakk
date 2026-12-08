// Historikk: tidligere økter, lagringsmappe og sikkerhetskopi.
import { icon, esc } from '../dom.js';
import { app, toast } from '../../app.js';
import { rides } from '../../store.js';
import { pickFolder, folderPermission, writeFile, listFitFiles, folderSupported } from '../../files/folder.js';
import { backupToFolder } from '../../ride.js';
import { OPPLEVELSE } from '../../plan/progress.js';
import { fmtDateTime, fmtDuration, fmtNum } from '../../util.js';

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
          ${list.map((r) => `<a class="row" href="#/okt/${r.id}" style="text-decoration:none">
            <span class="small">${esc(fmtDateTime(r.startedAt))}</span>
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
