// Innstillinger: FTP, økt-skjermen, utstyr og data.
import { icon, esc } from '../dom.js';
import { app, toast, confirmDialog, VERSJON } from '../../app.js';
import { kv, rides, clearAll } from '../../store.js';
import { download } from '../../files/folder.js';
import { devices } from '../../devices.js';
import { setSound } from '../audio.js';
import { fmtDateTime, isoDate } from '../../util.js';
import { icu } from '../../garmin/icu.js';
import { icuOppsett, icuTilkoblet, icuHendelser } from './icuPanel.js';

export function renderSettings(root) {
  const s = app.settings;
  const draw = () => {
    root.innerHTML = `
    <h1 class="h-page">Innstillinger</h1>
    <div class="grid-2" style="margin-top:var(--s5)">
      <div class="stack">
        <section class="panel">
          <div class="panel-head"><h2 class="h-sec">FTP og kropp</h2></div>
          <form id="ftp-form" class="stack">
            <div class="inline-fields">
              <div class="field"><label for="ftp">FTP (watt)</label><input class="input num" type="number" id="ftp" name="ftp" min="50" max="600" value="${app.profile.ftp}"></div>
              <div class="field"><label for="vekt">Vekt (kg)</label><input class="input num" type="number" id="vekt" name="vekt" min="30" max="200" step="0.1" value="${esc(app.profile.vekt ?? '')}"></div>
              <button class="btn" type="submit">Lagre</button>
            </div>
            <p class="small muted">Alle økter regner watt fra FTP. Du kan også ta en ramptest fra hjem-skjermen.</p>
          </form>
          ${app.ftpHistory.length ? `<h3 class="h-small" style="margin-top:var(--s5)">Tidligere FTP</h3><div class="list">${[...app.ftpHistory].reverse().slice(0, 8).map((f) => `<div class="row" style="grid-template-columns:1fr auto auto;cursor:default"><span class="small">${esc(fmtDateTime(f.t))}</span><span class="small muted">${{ rampetest: 'Ramptest', manuell: 'Skrevet inn', intervals: 'Fra intervals.icu', funn: 'Funnet i en økt' }[f.kilde] || 'Skrevet inn'}</span><span class="num"><b>${f.ftp}</b> W</span></div>`).join('')}</div>` : ''}
        </section>

        <section class="panel">
          <div class="panel-head"><h2 class="h-sec">Økt-skjermen</h2></div>
          <div class="toggle"><label for="lyd"><b>Lydsignaler</b><br><span class="small muted">Nedtelling før nytt intervall</span></label><input type="checkbox" class="switch" id="lyd" ${s.lyd ? 'checked' : ''}></div>
          <div class="toggle"><label for="autoPause"><b>Automatisk pause</b><br><span class="small muted">Pause når du slutter å tråkke, fortsett når du starter igjen</span></label><input type="checkbox" class="switch" id="autoPause" ${s.autoPause ? 'checked' : ''}></div>
          <div class="toggle"><label for="landskap"><b>Start i landskapsvisning</b><br><span class="small muted">Bytt når som helst med L under økta</span></label><input type="checkbox" class="switch" id="landskap" ${s.visning === 'landskap' ? 'checked' : ''}></div>
          <div class="toggle"><span><b>Watt vises som snitt over</b></span>
            <div class="choices">${[1, 3, 5].map((n) => `<label class="choice"><input type="radio" name="wattSnitt" value="${n}" ${s.wattSnitt === n ? 'checked' : ''}><span>${n} s</span></label>`).join('')}</div></div>
          <div class="toggle"><label for="ukemaal"><b>Ukemål uten plan</b><br><span class="small muted">Minutter per uke. Med en plan er målet planens økter den uka.</span></label><input class="input num sm" type="number" id="ukemaal" min="30" max="1500" step="15" value="${s.ukemaal ?? 180}" style="width:96px"></div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2 class="h-sec">Data</h2></div>
          <p class="prose small">Alt ligger lokalt i Chrome på denne Macen. Eksporter en sikkerhetskopi før du bytter maskin eller nullstiller nettleseren. Nøkkelen til intervals.icu er ikke med i sikkerhetskopien.</p>
          <div class="btn-row" style="margin-top:var(--s4)">
            <button class="btn sm" id="export">${icon('download-simple', { size: 16 })}Eksporter sikkerhetskopi</button>
            <label class="btn sm quiet" for="import-file">${icon('upload-simple', { size: 16 })}Importer sikkerhetskopi</label>
            <input type="file" id="import-file" accept=".json,application/json" hidden>
            <button class="btn sm danger" id="wipe">${icon('trash', { size: 16 })}Slett alt</button>
          </div>
        </section>
      </div>

      <aside class="stack">
        <section class="panel" aria-labelledby="icu-h">
          <div class="panel-head"><h2 class="h-sec" id="icu-h">Garmin via intervals.icu</h2></div>
          ${icu.tilkoblet ? icuTilkoblet() : `<p class="prose small">Henter aktiviteter (også fotball og løping) og helsedata som HRV, hvilepuls og søvn fra Garmin Connect. Alt vises under Form.</p>${icuOppsett()}`}
        </section>
        <section class="panel prose">
          <div class="panel-head"><h2 class="h-sec">Utstyr og tilkobling</h2></div>
          <p><b>Første gang</b> må Chrome få Bluetooth-tilgang i macOS: Systeminnstillinger → Personvern og sikkerhet → Bluetooth → slå på Google Chrome.</p>
          <p><b>Treneren</b> kobles direkte med Bluetooth (FTMS). Lukk Zwift, Zwift Companion og andre apper som kan holde på treneren, og velg treneren i listen Chrome viser. Ser du den ikke, hold inne Alt (⌥) når du trykker «Koble til» for å se alle enheter.</p>
          <p><b>Pulsen</b> kommer først via broen i treneren. Kommer det ingen puls etter noen sekunder, koble pulsbeltet direkte. Garmin Fenix kan også sende puls hvis du slår på «Send puls» på klokka.</p>
          <p><b>Huske enheter:</b> Chrome kan koble til igjen uten å spørre hvis du slår på <code>chrome://flags/#enable-web-bluetooth-new-permissions-backend</code>.</p>
          <p><b>TV-en:</b> Speil skjermen med AirPlay (Kontrollsenter → Skjermspeiling) eller koble til med HDMI. Trykk F under økta for fullskjerm. Tallene er laget for å leses fra tre meter.</p>
          <p><b>Tastatur under økta:</b> mellomrom = pause, piltaster ← → = forrige og neste intervall, ↑ ↓ = intensitet ±1 %, L = landskap, F = fullskjerm. På ruter gir ↑ ↓ mer eller mindre stigning i pedalene. Når økta er ferdig: 1–5 svarer på hvordan den føltes, V = sykle videre, Enter = lagre.</p>
        </section>
        <section class="panel">
          <div class="panel-head"><h2 class="h-sec">Simulert trener</h2></div>
          <div class="toggle"><label for="simulator"><b>Bruk simulator når ingen trener er koblet til</b><br><span class="small muted">For å prøve appen og økt-skjermen uten utstyr. Øktene lagres som vanlig.</span></label><input type="checkbox" class="switch" id="simulator" ${s.simulator ? 'checked' : ''}></div>
          <div class="btn-row" style="margin-top:var(--s3)"><button class="btn sm quiet" id="sim-now" ${devices.trainerStatus === 'tilkoblet' ? 'disabled' : ''}>Koble til simulatoren nå</button></div>
        </section>
        <section class="panel" aria-labelledby="om-h">
          <div class="panel-head"><h2 class="h-sec" id="om-h">Om Tråkk</h2><span class="small muted num">Versjon ${VERSJON}</span></div>
          <p class="small">Nytt i ${VERSJON}: når økta er ferdig, spør TV-en hvordan den føltes (tast 1–5), og du kan sykle videre før du lagrer. Hvert drag får et treffmerke underveis, og «På mål» teller dem. Tid i soner vises før og etter økta, og planen minner om økter uten svar.</p>
          <p class="small muted">0.2: planen tilpasser seg dagsformen og hvordan øktene kjennes, ruter med bakker i SIM-modus, effektkurve, FTP-funn, formprognose, nivåer, merker, XP og ukemål.</p>
        </section>
      </aside>
    </div>`;
  };

  icuHendelser(root, draw);
  root.addEventListener('submit', async (e) => {
    if (e.target.id !== 'ftp-form') return;
    e.preventDefault();
    const fd = new FormData(e.target);
    const ftp = +fd.get('ftp');
    if (!ftp || ftp < 50 || ftp > 600) { toast('FTP må være mellom 50 og 600 W.', 'warn'); return; }
    if (ftp !== app.profile.ftp) await app.setFtp(ftp, 'manuell');
    const v = fd.get('vekt');
    app.profile.vekt = v ? +v : null;
    await app.saveProfile();
    toast('Lagret.');
    draw();
  });
  root.addEventListener('change', async (e) => {
    const id = e.target.id;
    if (id === 'lyd') { s.lyd = e.target.checked; setSound(s.lyd); }
    else if (id === 'autoPause') s.autoPause = e.target.checked;
    else if (id === 'landskap') s.visning = e.target.checked ? 'landskap' : 'tall';
    else if (id === 'simulator') s.simulator = e.target.checked;
    else if (e.target.name === 'wattSnitt') s.wattSnitt = +e.target.value;
    else if (id === 'ukemaal') { const v = Math.round(+e.target.value); if (!(v >= 30 && v <= 1500)) { toast('Ukemålet må være mellom 30 og 1500 minutter.', 'warn'); return; } s.ukemaal = v; toast(`Ukemålet er ${v} minutter.`); }
    else if (id === 'import-file') { await importBackup(e.target.files[0]); return; }
    else return;
    await app.saveSettings();
  });
  root.addEventListener('click', async (e) => {
    if (e.target.closest('#export')) await exportBackup();
    if (e.target.closest('#sim-now')) { await devices.useSimulator({ ftp: app.profile.ftp, timeScale: app.timeScale }); toast('Simulatoren er koblet til.'); draw(); }
    if (e.target.closest('#wipe')) {
      if (await confirmDialog({ title: 'Slette alle data?', body: 'Plan, nivåer, historikk og importerte økter slettes fra Chrome. Filene i mappa di blir ikke rørt. Dette kan ikke angres.', ok: 'Slett alt', danger: true })) {
        await clearAll(); location.reload();
      }
    }
  });
  draw();
}

async function exportBackup() {
  const all = await rides.all();
  const data = {
    app: 'Tråkk', versjon: 1, laget: new Date().toISOString(),
    profil: app.profile, innstillinger: app.settings, nivaa: app.levels, goy: app.funScores,
    nivaahistorikk: app.levelHistory, ftphistorikk: app.ftpHistory, plan: app.plan,
    okter: all.map(({ fit, ...r }) => r),
  };
  download(`trakk-sikkerhetskopi-${isoDate()}.json`, new Blob([JSON.stringify(data)], { type: 'application/json' }));
}

async function importBackup(file) {
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== 'Tråkk') throw new Error('Fila er ikke en sikkerhetskopi fra Tråkk.');
    const ok = await confirmDialog({ title: 'Importere sikkerhetskopien?', body: `Laget ${d.laget?.slice(0, 10)}. Plan, nivåer og innstillinger erstattes. Økter som ikke finnes fra før, legges til.`, ok: 'Importer' });
    if (!ok) return;
    if (d.profil) await kv.set('profil', d.profil);
    if (d.innstillinger) await kv.set('innstillinger', d.innstillinger);
    if (d.nivaa) await kv.set('nivaa', d.nivaa);
    if (d.goy) await kv.set('goy', d.goy);
    if (d.nivaahistorikk) await kv.set('nivaahistorikk', d.nivaahistorikk);
    if (d.ftphistorikk) await kv.set('ftphistorikk', d.ftphistorikk);
    if (d.plan !== undefined) await kv.set('plan', d.plan);
    const existing = new Set((await rides.list()).map((r) => r.id));
    for (const r of d.okter || []) if (!existing.has(r.id)) await rides.put({ ...r, samples: r.samples || [], fit: null, fileSaved: r.fileSaved });
    toast('Sikkerhetskopien er importert.');
    setTimeout(() => location.reload(), 800);
  } catch (err) { toast(err.message, 'bad', 8000); }
}
