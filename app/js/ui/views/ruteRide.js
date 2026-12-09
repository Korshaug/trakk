// Økt-skjermen på en rute: watt, stigning, fart, høydeprofil, stigninger og spøkelset fra rekorden.
import { icon, esc } from '../dom.js';
import { hoydeSvg, km } from '../ruteSvg.js';
import { zoneOf, ZONES } from '../../workout/model.js';
import { nesteStigning, spokelse, spokelseTid } from '../../rute/ruter.js';
import { fmtClock, fmtNum } from '../../util.js';
import { app, confirmDialog, toast } from '../../app.js';
import { devices } from '../../devices.js';
import { toggleFullscreen } from './ride.js';

const pst = (v) => `${v < 0 ? '−' : ''}${fmtNum(Math.abs(v), 1)}`;

export function mountRute(root, player, { onEnd } = {}) {
  const r = player.rute;
  const def = r.def;
  const prof = hoydeSvg(def, { width: 1000, height: 120, cls: 'hoyde ride-h' });
  root.innerHTML = `
  <div class="ride rute-ride" id="ride-root" data-view="${esc(app.settings.visning)}">
    <div class="scene" hidden></div>
    <header class="r-top">
      <div class="r-zones" aria-hidden="true">${[7, 6, 5, 4, 3, 2, 1].map((z) => `<span data-z="${z}" style="--c:var(--z${z})"></span>`).join('')}</div>
      <div class="r-step"><div class="nm">${esc(def.navn)}</div><div class="sub" id="r-seg"></div></div>
      <div class="r-total"><div class="r-lbl">Igjen</div><div class="v num" id="r-left"></div><div class="r-ghost num" id="r-ghost"></div></div>
    </header>
    <section class="r-main" aria-live="off">
      <div class="r-cell power">
        <div class="r-lbl">Watt · snitt ${app.settings.wattSnitt} s</div>
        <div class="r-val xl num" id="r-power">–</div>
        <div class="r-foot"><span id="r-zone"></span><b id="r-wkg"></b></div>
      </div>
      <div class="r-cell time grade">
        <div class="r-lbl">Stigning</div>
        <div class="r-val xl num" id="r-grade">0<span class="u">%</span></div>
        <div class="r-foot"><span>Treneren</span><b id="r-trainer"></b></div>
      </div>
      <div class="r-cell hr">
        <div class="r-lbl">Puls</div>
        <div class="r-val l num" id="r-hr">–</div>
        <div class="r-foot" id="r-hr-foot"></div>
      </div>
      <div class="r-cell cad">
        <div class="r-lbl">Kadens</div>
        <div class="r-val l num" id="r-cad">–</div>
        <div class="r-foot" id="r-cad-foot"></div>
      </div>
      <div class="r-cell elapsed">
        <div class="r-lbl">Fart</div>
        <div class="r-val l num" id="r-speed">0</div>
        <div class="r-foot"><span id="r-elapsed">0:00</span><span id="r-hm"></span></div>
      </div>
    </section>
    <div class="r-chart" id="r-chart">
      <div class="r-hwrap">
        ${prof.svg}
        <svg class="hoyde ride-h done" viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true"><defs><clipPath id="r-clip"><rect id="r-cliprect" x="0" y="0" width="0" height="120"/></clipPath></defs><path class="h-done" d="${prof.area}" clip-path="url(#r-clip)"/></svg>
        ${def.stigninger.map((s) => `<span class="h-navn" style="left:${(prof.x(s.fra) / 10).toFixed(2)}%">${esc(s.navn)}</span>`).join('')}
        ${r.spokelse ? '<span class="h-mark ghost" id="r-gm" title="Rekorden din"></span>' : ''}
        <span class="h-mark meg" id="r-me"></span>
      </div>
    </div>
    <footer class="r-bottom">
      <div class="r-msg hide" id="r-msg" role="status" aria-live="polite"></div>
      <div class="r-ctrl">
        <button class="r-btn primary" data-act="pause" id="r-pause" title="Pause (mellomrom)">${icon('pause', { bold: true })}<span>Pause</span></button>
        <button class="r-btn" data-act="down" title="Mindre stigning på treneren (pil ned)" aria-label="Mindre stigning på treneren">${icon('minus', { bold: true })}</button>
        <span class="r-int num" id="r-diff" aria-label="Stigningsfølelse"></span>
        <button class="r-btn" data-act="up" title="Mer stigning på treneren (pil opp)" aria-label="Mer stigning på treneren">${icon('plus', { bold: true })}</button>
        <button class="r-btn" data-act="view" id="r-view" title="Bytt visning (L)">${icon('mountains', { bold: true })}<span>Landskap</span></button>
        <button class="r-btn" data-act="fs" title="Fullskjerm (F)" aria-label="Fullskjerm">${icon('arrows-out', { bold: true })}</button>
        <button class="r-btn" data-act="end" title="Avslutt turen">${icon('stop', { bold: true })}<span>Avslutt</span></button>
      </div>
    </footer>
    <div class="pause-veil" aria-hidden="true"><div>Pause<small id="r-pause-why"></small></div></div>
    <div class="net-warn" id="r-warn" hidden></div>
  </div>`;

  const el = (id) => root.querySelector('#' + id);
  const rideEl = root.querySelector('.ride');
  let msgTimer = null;
  const showMsg = (text, secs = 8) => {
    const m = el('r-msg');
    m.textContent = text;
    m.classList.remove('hide');
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => m.classList.add('hide'), secs * 1000);
  };
  const fitText = () => {
    for (const v of root.querySelectorAll('.r-val')) {
      v.style.fontSize = '';
      const over = v.scrollWidth / Math.max(1, v.clientWidth);
      if (over > 1.001) v.style.fontSize = `${parseFloat(getComputedStyle(v).fontSize) / over * 0.97}px`;
    }
  };
  let lastLens = '';
  let hrSum = 0, hrN = 0, cadSum = 0, cadN = 0;
  const segRek = r.rekorder?.segmenter || {};

  const update = () => {
    const p = player;
    const pw = devices.power(app.settings.wattSnitt);
    const z = pw ? zoneOf(pw / p.ftp) : 1;
    rideEl.style.setProperty('--zc', `var(--z${z})`);
    if (rideEl.dataset.zone !== String(z)) {
      rideEl.dataset.zone = String(z);
      for (const seg of root.querySelectorAll('.r-zones span')) seg.classList.toggle('on', +seg.dataset.z <= z);
    }
    root.querySelector('.r-cell.power').style.setProperty('--accent', `var(--z${z})`);
    el('r-power').textContent = pw == null ? '–' : Math.round(pw);
    el('r-zone').textContent = pw ? ZONES[z - 1].navn : '';
    el('r-wkg').textContent = pw && r.vekt ? `${fmtNum(pw / r.vekt, 1)} W/kg` : '';

    const g = p.ruteGrade;
    el('r-grade').innerHTML = `${pst(g)}<span class="u">%</span>`;
    const ga = Math.abs(g);
    root.querySelector('.r-cell.grade').style.setProperty('--accent', ga < 2 ? 'transparent' : g > 0 ? (g > 6 ? 'var(--ink)' : g > 4 ? 'var(--ink-2)' : 'var(--ink-3)') : 'var(--line-2)');
    el('r-trainer').textContent = `${pst(p.sendtGrade ?? 0)} %`;
    el('r-diff').textContent = `${Math.round(r.vanskelighet * 100)} %`;

    el('r-speed').innerHTML = `${fmtNum(p.v * 3.6, 1)}<span class="u">km/t</span>`;
    el('r-elapsed').textContent = fmtClock(p.active);
    el('r-hm').textContent = `${Math.round(p.hm)} hm`;
    el('r-left').textContent = `${km(def.lengde - p.rd)} km`;

    // Stigningen du er i, eller den neste.
    const s = nesteStigning(def, p.rd);
    let segTxt = 'Ingen flere stigninger. Hold farten inn til mål.';
    if (s && p.rd >= s.fra) segTxt = `${s.navn} · ${km(s.til - p.rd)} km igjen · snitt ${pst(s.snitt)} %${segRek[s.id] ? ` · rekord ${fmtClock(segRek[s.id].tid)}` : ''}`;
    else if (s) segTxt = `Neste: ${s.navn} om ${km(s.fra - p.rd)} km · ${km(s.lengde)} km, ${pst(s.snitt)} %`;
    el('r-seg').textContent = segTxt;

    // Spøkelset: rekordturen din på samme rute.
    if (r.spokelse) {
      const gd = spokelse(r.spokelse, p.active);
      const gt = spokelseTid(r.spokelse, p.rd);
      const gm = el('r-gm');
      gm.style.left = `${(gd / def.lengde) * 100}%`;
      gm.style.top = `${(prof.y(def.alt[Math.min(def.alt.length - 1, Math.round(gd / 10))]) / prof.height) * 100}%`;
      if (gt != null) {
        const diff = Math.round(gt - p.active);
        el('r-ghost').textContent = diff === 0 ? 'Likt med rekorden' : `${diff > 0 ? '' : '+'}${fmtClock(Math.abs(diff))} ${diff > 0 ? 'foran rekorden' : 'bak rekorden'}`;
        el('r-ghost').dataset.v = diff > 0 ? 'foran' : 'bak';
      }
    }
    const me = el('r-me');
    me.style.left = `${(p.rd / def.lengde) * 100}%`;
    me.style.top = `${(prof.y(p.ruteAlt) / prof.height) * 100}%`;
    el('r-cliprect').setAttribute('width', prof.x(p.rd).toFixed(1));

    const { hr, source } = devices.heartRate();
    el('r-hr').innerHTML = hr ? `${hr}` : '<span class="stale">–</span>';
    if (hr) { hrSum += hr; hrN++; }
    el('r-hr-foot').innerHTML = !hr && devices.hrMissing()
      ? '<span class="hint">Ingen puls fra treneren. Koble pulsbeltet fra hjem-skjermen.</span>'
      : `<span>${source === 'belte' ? 'Fra pulsbelte' : source === 'trener' ? 'Via treneren' : ''}</span><span>${hrN ? 'Snitt <b>' + Math.round(hrSum / hrN) + '</b>' : ''}</span>`;
    const cad = devices.cadenceNow();
    el('r-cad').innerHTML = cad == null ? '<span class="stale">–</span>' : `${Math.round(cad)}<span class="u">rpm</span>`;
    if (cad) { cadSum += cad; cadN++; }
    el('r-cad-foot').innerHTML = `<span>${cadN ? 'Snitt' : ''}</span><b>${cadN ? Math.round(cadSum / cadN) : ''}</b>`;

    rideEl.classList.toggle('paused', p.state === 'pause');
    el('r-pause-why').textContent = p.pauseReason === 'auto' ? 'Starter igjen når du tråkker' : 'Trykk mellomrom for å fortsette';
    const pb = el('r-pause');
    const paused = p.state === 'pause';
    if (pb.dataset.paused !== String(paused)) {
      pb.dataset.paused = String(paused);
      pb.innerHTML = paused ? `${icon('play', { bold: true })}<span>Fortsett</span>` : `${icon('pause', { bold: true })}<span>Pause</span>`;
    }
    const warn = el('r-warn');
    const st = devices.trainerStatus;
    if (st === 'gjenoppretter') { warn.hidden = false; warn.textContent = 'Mistet kontakt med treneren. Kobler til igjen …'; }
    else if (st === 'frakoblet' && !devices.isSim) { warn.hidden = false; warn.textContent = 'Treneren er ikke tilkoblet. Opptaket fortsetter.'; }
    else warn.hidden = true;

    const lens = ['r-power', 'r-grade', 'r-hr', 'r-cad', 'r-speed'].map((id) => el(id).textContent.length).join();
    if (lens !== lastLens) { lastLens = lens; fitText(); }
  };

  const onSeg = (e) => {
    const { kind, seg, tid } = e.detail;
    const rek = segRek[seg.id]?.tid;
    if (kind === 'start') showMsg(`${seg.navn}: ${km(seg.lengde)} km med snitt ${pst(seg.snitt)} %.${rek ? ` Rekorden er ${fmtClock(rek)}.` : ''}`, 8);
    else showMsg(`${seg.navn} på ${fmtClock(tid)}.${rek == null ? '' : tid < rek ? ` Ny rekord, ${fmtClock(rek - tid)} raskere!` : ` Rekorden er ${fmtClock(rek)}.`}`, 10);
  };
  player.addEventListener('tick', update);
  player.addEventListener('state', update);
  player.addEventListener('intensity', update);
  player.addEventListener('segment', onSeg);
  const onDevMsg = () => { if (devices.message) showMsg(devices.message, 8); };
  devices.addEventListener('status', onDevMsg);

  let scene = null;
  const setView = async (v) => {
    app.settings.visning = v;
    app.saveSettings();
    rideEl.classList.toggle('landscape', v === 'landskap');
    el('r-view').innerHTML = v === 'landskap' ? `${icon('gauge', { bold: true })}<span>Tall</span>` : `${icon('mountains', { bold: true })}<span>Landskap</span>`;
    const box = root.querySelector('.scene');
    if (v === 'landskap') {
      box.hidden = false;
      try {
        if (!scene) {
          const mod = await import('../scene.js');
          scene = mod.createScene(box, player);
          scene.ready.catch(() => toast('Fant ikke 3D-modellen med rytteren. Last inn siden på nytt.', 'warn'));
        }
        scene.start();
      } catch (err) {
        toast('Landskapet kunne ikke startes: ' + err.message, 'warn');
        rideEl.classList.remove('landscape');
        box.hidden = true;
      }
    } else { scene?.stop(); box.hidden = true; }
    requestAnimationFrame(fitText);
  };

  const act = async (a) => {
    if (a === 'pause') player.togglePause();
    else if (a === 'up') player.adjustDifficulty(0.25);
    else if (a === 'down') player.adjustDifficulty(-0.25);
    else if (a === 'view') setView(app.settings.visning === 'landskap' ? 'tall' : 'landskap');
    else if (a === 'fs') toggleFullscreen();
    else if (a === 'end') {
      const ok = await confirmDialog({ title: 'Avslutte turen?', body: 'Det som er tatt opp så langt, blir lagret som en .fit-fil. Rekorden for hele ruta teller bare når du kommer i mål.', ok: 'Avslutt og lagre', cancel: 'Fortsett å sykle' });
      if (ok) player.finish(true);
    }
    // Etter «Avslutt» er skjermen allerede revet ned.
    if (player.state !== 'ferdig') update();
  };
  root.querySelector('.r-ctrl').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act); });
  const onKey = (e) => {
    if (document.querySelector('dialog[open]') || e.target.matches('input, textarea, select')) return;
    const a = { ' ': 'pause', ArrowUp: 'up', ArrowDown: 'down', l: 'view', L: 'view', f: 'fs', F: 'fs' }[e.key];
    if (!a) return;
    e.preventDefault();
    act(a);
  };
  document.addEventListener('keydown', onKey);
  let wake = null;
  const lock = async () => { try { wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; } };
  const onVis = () => { if (document.visibilityState === 'visible') lock(); };
  lock();
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('resize', fitText);

  if (app.settings.visning === 'landskap') setView('landskap');
  if (!root.contains(document.activeElement)) document.activeElement?.blur?.();
  update();
  requestAnimationFrame(fitText);
  showMsg(`${def.navn}: ${km(def.lengde)} km og ${def.hm} høydemeter. Treneren får ${Math.round(r.vanskelighet * 100)} % av stigningen.`, 8);
  player.addEventListener('finished', () => onEnd?.(), { once: true });

  return function unmount() {
    player.removeEventListener('tick', update);
    player.removeEventListener('state', update);
    player.removeEventListener('intensity', update);
    player.removeEventListener('segment', onSeg);
    devices.removeEventListener('status', onDevMsg);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('resize', fitText);
    clearTimeout(msgTimer);
    scene?.dispose();
    try { wake?.release(); } catch { /* ignorer */ }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    root.innerHTML = '';
  };
}
