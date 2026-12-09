// Økter: innebygd bibliotek (bygges etter nivået ditt) og importerte .zwo-filer.
import { icon, esc } from '../dom.js';
import { app, toast, confirmDialog } from '../../app.js';
import { profileSvg, soneFordeling, planlagtSoneTid } from '../chart.js';
import { metricsRow, whyBlock, workoutMeta } from './common.js';
import { FAMILIES, LIBRARY_ORDER, buildWorkout, SYSTEM_NAVN } from '../../plan/library.js';
import { parseZwo, toZwo } from '../../workout/zwo.js';
import { workouts as wstore } from '../../store.js';
import { prepareRide, rampWorkout } from '../../ride.js';
import { download } from '../../files/folder.js';
import { fmtDuration, fmtNum, slug, fmtClock, fmtDate, isoDate } from '../../util.js';
import { RUTER, anslattTid } from '../../rute/ruter.js';
import { ruteWorkout, hentRekorder } from '../../rute/okt.js';
import { hoydeSvg, km } from '../ruteSvg.js';

const CATS = [
  { id: 'rolig', navn: 'Rolig og utholdenhet', fams: ['utholdenhet', 'utholdenhet_bolger', 'utholdenhet_kadens', 'utholdenhet_spurter', 'lang_med_tempo', 'restitusjon'] },
  { id: 'terskel', navn: 'Tempo, sweetspot og terskel', fams: ['tempo', 'sweetspot', 'sweetspot_klatring', 'terskel', 'over_under'] },
  { id: 'vo2', navn: 'VO2maks', fams: ['vo2_8min', 'vo2_lange', 'korte_30_15', 'korte_40_20', 'pyramide'] },
  { id: 'anaerob', navn: 'Anaerob og sprint', fams: ['anaerob', 'mikrostot', 'sprint', 'apnere'] },
  { id: 'ruter', navn: 'Ruter i SIM-modus', fams: [] },
  { id: 'test', navn: 'Test', fams: [] },
  { id: 'import', navn: 'Importerte (.zwo)', fams: [] },
];
const LENGTHS = [45, 60, 75, 90, 120];

let state = { cat: 'terskel', sel: null, min: 60 };
let rekorder = {};

function itemsFor(cat) {
  if (cat === 'test') return [{ key: 'ramp', w: rampWorkout() }];
  if (cat === 'ruter') return RUTER.map((def) => ({ key: 'rute:' + def.id, w: ruteWorkout(def), def }));
  if (cat === 'import') return app.imported.map((w) => ({ key: 'imp:' + w.id, w }));
  const c = CATS.find((x) => x.id === cat);
  return c.fams.map((f) => {
    const fam = FAMILIES[f];
    const lvl = app.levels[fam.system] ?? 3;
    return { key: 'fam:' + f, w: buildWorkout(f, lvl, Math.max(fam.minMin || 45, state.min)) };
  });
}

export function renderLibrary(root, params = {}) {
  if (params.cat) state.cat = params.cat;
  const draw = () => {
    const items = itemsFor(state.cat);
    if (!items.find((x) => x.key === state.sel)) state.sel = items[0]?.key || null;
    const sel = items.find((x) => x.key === state.sel);
    root.innerHTML = `
    <div class="plan-top" style="margin-bottom:var(--s5)">
      <div><h1 class="h-page">Økter</h1><p class="lead" style="margin-top:var(--s2)">Innebygde økter bygges etter nivået ditt for hvert energisystem. Ruter kjøres i SIM-modus med bakker. Importer egne økter som .zwo-filer.</p></div>
      <div class="btn-row">
        <label class="btn quiet" for="zwo-input">${icon('upload-simple', { bold: true, size: 18 })}Importer .zwo</label>
        <input type="file" id="zwo-input" accept=".zwo,application/xml,text/xml" multiple hidden>
      </div>
    </div>
    <div class="lib">
      <nav class="lib-cats" aria-label="Kategorier">
        ${CATS.map((c) => `<button type="button" data-cat="${c.id}" aria-pressed="${c.id === state.cat}"><span>${esc(c.navn)}</span><span class="muted num">${c.id === 'import' ? app.imported.length : c.id === 'test' ? 1 : c.id === 'ruter' ? RUTER.length : c.fams.length}</span></button>`).join('')}
      </nav>
      <section>
        ${state.cat !== 'import' && state.cat !== 'test' && state.cat !== 'ruter' ? `<div class="field" style="margin-bottom:var(--s4)"><span class="label-text">Lengde</span><div class="choices" role="radiogroup" aria-label="Lengde">${LENGTHS.map((m) => `<label class="choice"><input type="radio" name="len" value="${m}" ${m === state.min ? 'checked' : ''}><span>${m} min</span></label>`).join('')}</div></div>` : ''}
        ${state.cat === 'import' ? dropZone() : ''}
        <div class="list lib-list" role="listbox" aria-label="Økter">
          ${items.map((x) => row(x)).join('') || (state.cat === 'import' ? '' : '<p class="muted">Ingen økter.</p>')}
        </div>
      </section>
      <aside class="lib-detail">${sel ? detail(sel) : state.cat === 'import' ? '' : ''}</aside>
    </div>`;
  };

  const row = ({ key, w, def }) => {
    if (def) {
      const b = rekorder[def.id]?.beste;
      return `<button class="row" role="option" data-key="${esc(key)}" aria-selected="${key === state.sel}">
      ${hoydeSvg(def, { width: 150, height: 40, cls: 'hoyde mini', label: false }).svg}
      <span><span class="nm">${esc(def.navn)}</span><br><span class="sub">${def.stigninger.length} ${def.stigninger.length === 1 ? 'stigning' : 'stigninger'}${b ? ` · rekord ${fmtClock(b.tid)}` : ''}</span></span>
      <span class="num sub" style="text-align:right">${km(def.lengde)} km<br>${def.hm} hm</span>
    </button>`;
    }
    const m = workoutMeta(w);
    return `<button class="row" role="option" data-key="${esc(key)}" aria-selected="${key === state.sel}">
      ${profileSvg(w, { ftp: app.profile.ftp, width: 150, height: 40, cls: 'mini', showFtp: false })}
      <span><span class="nm">${esc(w.name)}</span><br><span class="sub">${esc(w.meta?.family ? FAMILIES[w.meta.family]?.navn || '' : w.author || '')}${w.meta?.level ? ` · nivå ${fmtNum(w.meta.level, 1)}` : ''}</span></span>
      <span class="num sub" style="text-align:right">${fmtDuration(m.dur)}<br>TSS ${m.tss}</span>
    </button>`;
  };

  const ruteDetail = ({ key, def }) => {
    const rek = rekorder[def.id] || { segmenter: {} };
    const masse = (app.profile.vekt || 75) + 8;
    return `<div class="panel stack">
      <h2 class="h-sec">${esc(def.navn)}</h2>
      ${hoydeSvg(def, { width: 600, height: 140, cls: 'hoyde lib-h' }).svg}
      <div class="stats" style="--cols:3">
        <div class="stat"><span class="label">Lengde</span><span class="v num">${km(def.lengde)}<small>km</small></span></div>
        <div class="stat"><span class="label">Høydemeter</span><span class="v num">${def.hm}<small>m</small></span></div>
        <div class="stat"><span class="label">${rek.beste ? 'Rekord' : 'Anslått tid'}</span><span class="v num">${fmtClock(rek.beste ? rek.beste.tid : anslattTid(def, app.profile.ftp * 0.75, masse))}</span><span class="small muted">${rek.beste ? esc(fmtDate(isoDate(new Date(rek.beste.dato)), true)) : 'på 75 % av FTP'}</span></div>
      </div>
      <p class="prose">${esc(def.tekst)}</p>
      <table class="laps"><thead><tr><th>Stigning</th><th>Lengde</th><th>Snitt</th><th>Maks</th><th>Rekord</th></tr></thead><tbody>
        ${def.stigninger.map((sg) => `<tr><td>${esc(sg.navn)}</td><td class="num">${km(sg.lengde)} km</td><td class="num">${fmtNum(sg.snitt, 1)} %</td><td class="num">${fmtNum(sg.maks, 1)} %</td><td class="num">${rek.segmenter[sg.id] ? fmtClock(rek.segmenter[sg.id].tid) : '–'}</td></tr>`).join('')}
      </tbody></table>
      <div class="btn-row"><button class="btn primary" data-start="${esc(key)}">${icon('play', { bold: true })}Sykle ruta</button></div>
      <p class="small muted">Treneren går i SIM-modus: den får stigningen der du er, og farten regnes fra watt, vekten din (${app.profile.vekt ? `${fmtNum(app.profile.vekt)} kg` : 'standard 75 kg'}) og luftmotstand. Spøkelset er din beste tur på ruta. Stedene er oppdiktet.</p>
    </div>`;
  };

  const detail = (it) => {
    if (it.def) return ruteDetail(it);
    const { key, w } = it;
    const fam = w.meta?.family && FAMILIES[w.meta.family];
    const warn = w.meta?.warnings?.length ? `<p class="small" style="color:var(--warn)">${w.meta.warnings.map(esc).join(' ')}</p>` : '';
    return `<div class="panel stack">
      <h2 class="h-sec">${esc(w.name)}</h2>
      ${profileSvg(w, { ftp: app.profile.ftp, width: 600, height: 140, label: 'Øktprofil' })}
      ${metricsRow(w)}
      ${key === 'ramp' ? '' : `<div class="sum-soner"><h3 class="label">Tid i soner</h3>${soneFordeling(planlagtSoneTid(w, app.profile.ftp))}</div>`}
      ${w.description ? `<p class="prose">${esc(w.description)}</p>` : ''}
      ${warn}
      <div class="btn-row">
        <button class="btn primary" data-start="${esc(key)}">${icon('play', { bold: true })}Start</button>
        <button class="btn quiet sm" data-export="${esc(key)}">${icon('download-simple', { size: 16 })}Last ned .zwo</button>
        ${key.startsWith('imp:') ? `<button class="btn danger sm" data-del="${esc(key)}">${icon('trash', { size: 16 })}Fjern</button>` : ''}
      </div>
      ${fam ? whyBlock({ hvorfor: fam.hvorfor, kilder: fam.kilder }) : ''}
      ${key === 'ramp' ? whyBlock({ hvorfor: 'Effekten øker hvert minutt til du ikke klarer mer. Ny FTP foreslås som 75 % av det beste minuttet. Den regelen er praksis fra treningsplattformene, ikke en forskningsvalidert konstant: FTP-tester er stabile fra gang til gang, men ikke det samme som en laboratorieterskel.', kilder: ['mackey2021'] }) : ''}
      ${fam ? `<p class="small muted">Nivået ditt i ${esc((SYSTEM_NAVN[fam.system] || '').toLowerCase())}: ${fmtNum(app.levels[fam.system] ?? 3, 1)}. Det justeres etter tilbakemeldingen du gir etter hver økt.</p>` : ''}
    </div>`;
  };

  const dropZone = () => `<div class="drop" id="drop" style="margin-bottom:var(--s4)">
    ${icon('upload-simple', { size: 28 }).replace('class="ico ', 'style="margin:0 auto var(--s2)" class="ico ')}
    <p><b>Slipp .zwo-filer her</b> eller bruk «Importer .zwo». Økter fra Zwift, TrainerRoad-eksport, whatsonzwift.com og intervals.icu virker.</p>
  </div>`;

  const importFiles = async (files) => {
    let ok = 0;
    for (const f of files) {
      try {
        const w = parseZwo(await f.text(), f.name);
        w.importert = Date.now();
        await wstore.put(w);
        ok++;
      } catch (err) { toast(err.message, 'bad', 8000); }
    }
    app.imported = await wstore.list();
    if (ok) { toast(`Importerte ${ok} ${ok === 1 ? 'økt' : 'økter'}.`); state.cat = 'import'; state.sel = 'imp:' + app.imported[0].id; }
    draw();
  };

  const find = (key) => itemsFor(state.cat).find((x) => x.key === key);

  root.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-cat]');
    if (c) { state.cat = c.dataset.cat; state.sel = null; draw(); return; }
    const r = e.target.closest('[data-key]');
    if (r) { state.sel = r.dataset.key; draw(); root.querySelector(`[data-key="${CSS.escape(state.sel)}"]`)?.focus(); return; }
    const s = e.target.closest('[data-start]');
    if (s) { const it = find(s.dataset.start); if (it) prepareRide(it.w, it.def ? { rute: { id: it.def.id } } : {}); return; }
    const x = e.target.closest('[data-export]');
    if (x) { const it = find(x.dataset.export); if (it) download(`${slug(it.w.name)}.zwo`, toZwo(it.w, app.profile.ftp), 'application/xml'); return; }
    const d = e.target.closest('[data-del]');
    if (d) {
      const it = find(d.dataset.del);
      if (it && await confirmDialog({ title: `Fjerne «${it.w.name}»?`, body: 'Økta fjernes fra appen. Fila på disken din blir ikke rørt.', ok: 'Fjern', danger: true })) {
        await wstore.del(it.w.id); app.imported = await wstore.list(); state.sel = null; draw();
      }
    }
  });
  root.addEventListener('change', (e) => {
    if (e.target.name === 'len') { state.min = +e.target.value; draw(); }
    if (e.target.id === 'zwo-input') importFiles([...e.target.files]);
  });
  root.addEventListener('keydown', (e) => {
    if (!e.target.closest('.lib-list')) return;
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const rows = [...root.querySelectorAll('.lib-list [data-key]')];
    const i = rows.findIndex((x) => x.dataset.key === state.sel);
    const n = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) { state.sel = n.dataset.key; draw(); root.querySelector(`[data-key="${CSS.escape(state.sel)}"]`)?.focus(); }
  });
  // Dra og slipp hvor som helst på siden
  const over = (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); root.querySelector('#drop')?.classList.add('over'); } };
  const leave = () => root.querySelector('#drop')?.classList.remove('over');
  const drop = (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault(); leave();
    importFiles([...e.dataTransfer.files].filter((f) => /\.zwo$/i.test(f.name)));
  };
  window.addEventListener('dragover', over);
  window.addEventListener('dragleave', leave);
  window.addEventListener('drop', drop);
  draw();
  hentRekorder().then((r) => { rekorder = r; if (state.cat === 'ruter') draw(); }).catch(() => {});
  return () => { window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
}
