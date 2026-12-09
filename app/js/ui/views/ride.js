// Økt-skjermen: det som vises på TV-en mens du sykler.
import { icon, esc } from '../dom.js';
import { profileSvg } from '../chart.js';
import { zoneOf, ZONES, stepFracAt, totalDuration, stepStarts } from '../../workout/model.js';
import { OPPLEVELSE } from '../../plan/progress.js';
import { ETTER_NEDTELLING } from '../../workout/player.js';
import { fmtClock, fmtNum } from '../../util.js';
import { app, confirmDialog, toast } from '../../app.js';
import { devices } from '../../devices.js';
import { mountRute } from './ruteRide.js';

const CH_W = 1000;
const CH_H = 120;
/** Et drag teller som «på mål» når snittet er minst 95 % av målet. */
const TREFF = 0.95;

/** Drag med watt-mål: de som får treffmerke og telles i «På mål». */
const tellbare = (w) => w.steps.map((s, i) => ({ s, i })).filter(({ s }) => s.role === 'work' && s.type !== 'free' && s.type !== 'max');

function stepTitle(s) {
  if (!s) return '';
  if (s.label) return s.label;
  if (s.type === 'free') return 'Fri tråkking';
  if (s.type === 'max') return 'Maks innsats';
  if (s.role === 'warmup') return 'Oppvarming';
  if (s.role === 'cooldown') return 'Nedtrapping';
  return 'Intervall';
}

function stepDesc(p, s, index) {
  if (!s) return '';
  if (s.type === 'free') return 'Treneren slipper ERG. Tråkk i eget tempo.';
  if (s.type === 'max') return 'Full innsats. Treneren slipper ERG.';
  const z = zoneOf(stepFracAt(s, s.dur / 2, p.ftp));
  const a = p.targetWatts(index, 0);
  const b = p.targetWatts(index, s.dur);
  const w = s.type === 'ramp' && Math.abs(a - b) > 2 ? `${a}–${b} W` : `${a} W`;
  return `${ZONES[z - 1].navn} · ${w} i ${fmtClock(s.dur)}`;
}

function nextDesc(p) {
  const n = p.nextStep;
  if (!n) return 'Siste del';
  const i = p.stepIndex + 1;
  const w = n.type === 'free' || n.type === 'max' ? 'fri' : `${p.targetWatts(i, 0)} W`;
  return `${stepTitle(n)} · ${fmtClock(n.dur)} · ${w}`;
}

export function mountRide(root, player, { onEnd } = {}) {
  if (player.rute) return mountRute(root, player, { onEnd });
  const w = player.w;
  const total = totalDuration(w);
  root.innerHTML = `
  <div class="ride" id="ride-root" data-view="${esc(app.settings.visning)}">
    <div class="scene" hidden></div>
    <header class="r-top">
      <div class="r-zones" aria-hidden="true">${[7, 6, 5, 4, 3, 2, 1].map((z) => `<span data-z="${z}" style="--c:var(--z${z})"></span>`).join('')}</div>
      <div class="r-step"><div class="nm" id="r-step-nm"></div><div class="sub" id="r-step-sub"></div></div>
      ${tellbare(w).length > 1 && !player.ramp ? `<div class="r-total r-paamal" title="Drag der snittet var minst 95 % av målet"><div class="r-lbl">På mål</div><div class="v num" id="r-paamal">0<small>/${tellbare(w).length}</small></div></div>` : ''}
      <div class="r-total"><div class="r-lbl" id="r-total-lbl">Økt igjen</div><div class="v num" id="r-total"></div></div>
    </header>
    <section class="r-main" aria-live="off">
      <div class="r-cell power">
        <div class="r-lbl">Watt · snitt ${app.settings.wattSnitt} s</div>
        <div class="r-val xl num" id="r-power">–</div>
        <div>
          <div class="r-foot"><span>Mål <b id="r-target">–</b><span id="r-target-u"> W</span></span><span id="r-int"></span></div>
          <div class="comp-bar" aria-hidden="true"><div class="tgt"></div><div class="cur" id="r-comp"></div></div>
        </div>
      </div>
      <div class="r-cell time">
        <div class="r-lbl" id="r-step-lbl">Intervall igjen</div>
        <div class="r-val xl num" id="r-step-left">–</div>
        <div class="r-foot"><span id="r-next-lbl">Neste</span><b id="r-next"></b></div>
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
        <div class="r-lbl">Tid</div>
        <div class="r-val l num" id="r-elapsed">0:00</div>
        <div class="r-foot"><span id="r-done"></span><span id="r-kj"></span></div>
      </div>
    </section>
    <div class="r-chart" id="r-chart"></div>
    <footer class="r-bottom">
      <div class="r-msg hide" id="r-msg" role="status" aria-live="polite"></div>
      <div class="r-ctrl">
        <button class="r-btn" data-act="prev" title="Forrige intervall (venstre pil)">${icon('skip-back', { bold: true })}<span>Forrige</span></button>
        <button class="r-btn primary" data-act="pause" id="r-pause" title="Pause (mellomrom)">${icon('pause', { bold: true })}<span>Pause</span></button>
        <button class="r-btn" data-act="next" title="Neste intervall (høyre pil)"><span>Neste</span>${icon('skip-forward', { bold: true })}</button>
        <button class="r-btn" data-act="down" title="Senk intensiteten 1 % (pil ned)" aria-label="Senk intensiteten">${icon('minus', { bold: true })}</button>
        <span class="r-int num" id="r-intensity" aria-label="Intensitet">100 %</span>
        <button class="r-btn" data-act="up" title="Øk intensiteten 1 % (pil opp)" aria-label="Øk intensiteten">${icon('plus', { bold: true })}</button>
        <button class="r-btn" data-act="view" id="r-view" title="Bytt visning (L)">${icon('mountains', { bold: true })}<span>Landskap</span></button>
        <button class="r-btn" data-act="fs" title="Fullskjerm (F)" aria-label="Fullskjerm">${icon('arrows-out', { bold: true })}</button>
        <button class="r-btn" data-act="end" id="r-end" title="Avslutt økta">${icon('stop', { bold: true })}<span>Avslutt</span></button>
      </div>
    </footer>
    <section class="r-slutt" id="r-slutt" hidden aria-labelledby="rs-h">
      <div class="rs-tid" aria-hidden="true"><i id="rs-tid"></i></div>
      <div class="rs-head" role="status">
        <div class="rs-tittel">
          <h2 class="rs-h" id="rs-h">Økta er fullført</h2>
          <p class="rs-sub" id="rs-sub"></p>
        </div>
        <p class="rs-ned" id="rs-ned"></p>
      </div>
      <div class="rs-body">
        <div class="rs-fol" role="group" aria-labelledby="rs-fol-h">
          <div class="r-lbl" id="rs-fol-h">Hvordan føltes økta?</div>
          <div class="rs-valg">${OPPLEVELSE.map((o, k) => `<button type="button" class="rs-v" data-fol="${o.id}" aria-pressed="false"><kbd>${k + 1}</kbd><span>${esc(o.navn)}</span></button>`).join('')}</div>
        </div>
        <div class="rs-act">
          <button type="button" class="r-btn" data-slutt="videre">${icon('bicycle', { bold: true })}<span>Sykle videre</span><kbd>V</kbd></button>
          <button type="button" class="r-btn primary" data-slutt="lagre">${icon('check', { bold: true })}<span>Lagre nå</span><kbd>Enter</kbd></button>
        </div>
      </div>
    </section>
    <div class="pause-veil" aria-hidden="true"><div>Pause<small id="r-pause-why"></small></div></div>
    <div class="net-warn" id="r-warn" hidden></div>
  </div>`;

  const el = (id) => root.querySelector('#' + id);
  const rideEl = root.querySelector('.ride');
  const chart = el('r-chart');
  chart.innerHTML = `<div class="r-ch">${profileSvg(w, { ftp: player.ftp, width: CH_W, height: CH_H, cls: 'profile' }).replace('</svg>', '')}
    <rect id="r-donebox" x="0" y="0" width="0" height="${CH_H}" fill="oklch(0.155 0.012 250 / 0.55)"/>
    <polyline id="r-trace" fill="none" stroke="var(--ink)" stroke-width="1.6" vector-effect="non-scaling-stroke" points=""/>
    <line id="r-cursor" x1="0" x2="0" y1="0" y2="${CH_H}" stroke="var(--ink)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><div class="r-treff" id="r-treff"></div></div>`;
  const svg = chart.querySelector('svg');
  svg.setAttribute('aria-label', `Øktprofil for ${w.name}`);
  svg.setAttribute('role', 'img');
  // Skala for sporet: samme som profilen
  let top = 0;
  for (const s of w.steps) {
    const a = stepFracAt(s, 0, player.ftp) ?? 0.6;
    const b = stepFracAt(s, s.dur, player.ftp) ?? a;
    top = Math.max(top, a, b);
  }
  const ymax = Math.max(1.25, top * 1.08);
  const yOf = (watts) => Math.max(0, CH_H - (watts / player.ftp / ymax) * CH_H);

  // ---------- treff per drag ----------
  const starts = stepStarts(w);
  const nTellbare = tellbare(w).length;
  const visTreff = (index, andel) => {
    const s = w.steps[index];
    const venstre = ((starts[index] + s.dur / 2) / total) * 100;
    const bredde = (s.dur / total) * 100;
    const f = Math.max(stepFracAt(s, 0, player.ftp) ?? 0, stepFracAt(s, s.dur, player.ftp) ?? 0);
    const topp = (1 - f / ymax) * 100;
    const pct = Math.round(andel * 100);
    const hit = andel >= TREFF;
    const m = document.createElement('span');
    m.className = `tr${hit ? ' hit' : ''}${bredde < 4.5 ? ' smal' : ''}`;
    m.style.left = `${venstre}%`;
    m.style.top = `${topp}%`;
    m.title = `${stepTitle(s)}: ${pct} % av målet`;
    m.innerHTML = bredde < 4.5 ? '' : `${hit ? icon('check', { bold: true }) : ''}<span class="num">${pct} %</span>`;
    el('r-treff').append(m);
    const pm = el('r-paamal');
    if (pm) pm.innerHTML = `${Object.values(player.treff).filter((a) => a >= TREFF).length}<small>/${nTellbare}</small>`;
  };
  const onTreff = (e) => visTreff(e.detail.index, e.detail.andel);

  // ---------- oppdatering ----------
  let msgTimer = null;
  let lastMsg = '';
  const showMsg = (text, secs = 8) => {
    const m = el('r-msg');
    m.textContent = text; lastMsg = text;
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

  let traceN = 0;
  const trace = [];
  let hrSum = 0, hrN = 0, cadSum = 0, cadN = 0;

  const sluttEl = el('r-slutt');
  const update = () => {
    const p = player;
    if (p.etter) { updateEtter(); return; }
    const s = p.step;
    const zc = s.type === 'free' || s.type === 'max' ? (s.type === 'max' ? 'var(--z7)' : 'var(--z1)') : `var(--z${zoneOf(stepFracAt(s, p.tInStep, p.ftp))})`;
    rideEl.style.setProperty('--zc', zc);
    const zNow = s.type === 'max' ? 7 : s.type === 'free' ? 1 : zoneOf(stepFracAt(s, p.tInStep, p.ftp));
    if (rideEl.dataset.zone !== String(zNow)) {
      rideEl.dataset.zone = String(zNow);
      for (const seg of root.querySelectorAll('.r-zones span')) seg.classList.toggle('on', +seg.dataset.z <= zNow);
    }
    el('r-step-nm').textContent = stepTitle(s);
    el('r-step-sub').textContent = stepDesc(p, s, p.stepIndex);
    el('r-total').textContent = fmtClock(p.totalRemaining);
    el('r-step-left').textContent = fmtClock(p.stepRemaining);
    el('r-next').textContent = nextDesc(p);

    const pw = devices.power(app.settings.wattSnitt);
    const tgt = p.targetWatts();
    el('r-power').textContent = pw == null ? '–' : Math.round(pw);
    el('r-target').textContent = tgt == null ? 'fri' : tgt;
    el('r-target-u').hidden = tgt == null;
    let delta = '';
    if (pw != null && tgt) {
      const diff = Math.round(pw - tgt);
      const dev = diff / tgt;
      el('r-comp').style.left = `${50 + Math.max(-50, Math.min(50, dev * 250))}%`;
      delta = Math.abs(dev) <= 0.03 ? 'På mål' : `${diff > 0 ? '+' : '−'}${Math.abs(diff)} W`;
      rideEl.dataset.hit = Math.abs(dev) <= 0.05 ? 'pa' : dev > 0 ? 'over' : 'under';
    } else { el('r-comp').style.left = '50%'; rideEl.dataset.hit = ''; }
    root.querySelector('.r-cell.power').style.setProperty('--accent', zc);
    el('r-int').innerHTML = `<span class="delta">${delta}</span>${p.intensity !== 1 ? ` · ${Math.round(p.intensity * 100)} %` : ''}`;
    el('r-intensity').textContent = `${Math.round(p.intensity * 100)} %`;

    const { hr, source } = devices.heartRate();
    el('r-hr').innerHTML = hr ? `${hr}` : '<span class="stale">–</span>';
    if (hr) { hrSum += hr; hrN++; }
    const hrFoot = el('r-hr-foot');
    if (!hr && devices.hrMissing()) hrFoot.innerHTML = '<span class="hint">Ingen puls fra treneren. Koble pulsbeltet fra hjem-skjermen.</span>';
    else hrFoot.innerHTML = `<span>${source === 'belte' ? 'Fra pulsbelte' : source === 'trener' ? 'Via treneren' : ''}</span><span>${hrN ? 'Snitt <b>' + Math.round(hrSum / hrN) + '</b>' : ''}</span>`;

    const cad = devices.cadenceNow();
    el('r-cad').innerHTML = cad == null ? '<span class="stale">–</span>' : `${Math.round(cad)}<span class="u">rpm</span>`;
    if (cad) { cadSum += cad; cadN++; }
    el('r-cad-foot').innerHTML = s.cadence ? `<span>Forslag</span><b>${Math.round(s.cadence)} rpm</b>` : `<span>${cadN ? 'Snitt' : ''}</span><b>${cadN ? Math.round(cadSum / cadN) : ''}</b>`;

    el('r-elapsed').textContent = fmtClock(p.active);
    el('r-done').textContent = `${Math.round((p.pos / total) * 100)} % fullført`;
    const kj = p.samples.reduce((a, x) => a + x.power, 0) / 1000;
    el('r-kj').textContent = `${fmtNum(kj, 0)} kJ`;

    const x = (p.pos / total) * CH_W;
    el('r-cursor').setAttribute('x1', x.toFixed(1));
    el('r-cursor').setAttribute('x2', x.toFixed(1));
    el('r-donebox').setAttribute('width', x.toFixed(1));
    if (p.samples.length !== traceN) {
      for (let k = traceN; k < p.samples.length; k++) trace.push(`${x.toFixed(1)},${yOf(p.samples[k].power).toFixed(1)}`);
      traceN = p.samples.length;
      if (traceN % 3 === 0) el('r-trace').setAttribute('points', trace.join(' '));
    }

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

    const lens = [el('r-power').textContent, el('r-step-left').textContent, el('r-hr').textContent, el('r-cad').textContent, el('r-elapsed').textContent].map((t) => t.length).join();
    if (lens !== lastLens) { lastLens = lens; fitText(); }
  };

  // ---------- etter økta ----------
  let etterVist = false;
  const updateEtter = () => {
    const p = player;
    if (!etterVist) {
      etterVist = true;
      rideEl.classList.add('etter');
      rideEl.style.setProperty('--zc', 'var(--z1)');
      rideEl.dataset.hit = '';
      root.querySelector('.r-cell.power').style.setProperty('--accent', 'var(--z1)');
      for (const seg of root.querySelectorAll('.r-zones span')) seg.classList.toggle('on', +seg.dataset.z <= 1);
      for (const b of root.querySelectorAll('[data-act="prev"], [data-act="next"], [data-act="up"], [data-act="down"]')) b.disabled = true;
      el('r-end').innerHTML = `${icon('check', { bold: true })}<span>Lagre</span>`;
      el('r-end').title = 'Lagre økta (Enter)';
      el('r-step-lbl').textContent = 'Etter økta';
      el('r-total-lbl').textContent = 'Fullført';
      el('r-total').textContent = fmtClock(p.total);
      el('r-next-lbl').textContent = '';
      el('r-target').textContent = 'fri';
      el('r-target-u').hidden = true;
      el('r-comp').style.left = '50%';
      const tb = tellbare(w).length;
      const hits = Object.values(p.treff).filter((a) => a >= TREFF).length;
      const snitt = p.samples.length ? Math.round(p.samples.reduce((a, x) => a + x.power, 0) / p.samples.length) : null;
      el('rs-sub').textContent = [fmtClock(p.active), snitt ? `snitt ${snitt} W` : '', tb ? `${hits} av ${tb} drag på mål` : ''].filter(Boolean).join(' · ');
    }
    const videre = p.nedtelling == null;
    sluttEl.hidden = videre;
    rideEl.classList.toggle('slutt-apen', !videre);
    el('r-step-nm').textContent = 'Fri tråkking';
    el('r-step-sub').textContent = videre ? 'Økta er fullført. Trykk Lagre når du er ferdig.' : 'Økta er fullført';
    el('r-step-left').textContent = '+' + fmtClock(p.etterS);
    el('r-next').textContent = videre ? 'Lagre når du vil' : '';
    if (!videre) {
      const sek = Math.max(0, Math.ceil(p.nedtelling));
      el('rs-ned').innerHTML = `Lagrer om <b class="num">${sek}</b> s`;
      el('rs-tid').style.width = `${(Math.max(0, p.nedtelling) / ETTER_NEDTELLING) * 100}%`;
    }
    for (const b of sluttEl.querySelectorAll('[data-fol]')) b.setAttribute('aria-pressed', String(b.dataset.fol === p.hurtigFolelse));
    const pw = devices.power(app.settings.wattSnitt);
    el('r-power').textContent = pw == null ? '–' : Math.round(pw);
    el('r-int').innerHTML = '';
    const { hr } = devices.heartRate();
    el('r-hr').innerHTML = hr ? `${hr}` : '<span class="stale">–</span>';
    const cad = devices.cadenceNow();
    el('r-cad').innerHTML = cad == null ? '<span class="stale">–</span>' : `${Math.round(cad)}<span class="u">rpm</span>`;
    el('r-elapsed').textContent = fmtClock(p.active);
    el('r-done').textContent = '100 % fullført';
    const kj = p.samples.reduce((a, x) => a + x.power, 0) / 1000;
    el('r-kj').textContent = `${fmtNum(kj, 0)} kJ`;
    rideEl.classList.toggle('paused', p.state === 'pause');
    el('r-pause-why').textContent = 'Økta er fullført. Trykk Lagre, eller tråkk videre.';
    const lens = [el('r-power').textContent, el('r-step-left').textContent, el('r-hr').textContent, el('r-cad').textContent, el('r-elapsed').textContent].map((t) => t.length).join();
    if (lens !== lastLens) { lastLens = lens; fitText(); }
  };
  const onEtter = () => update();
  sluttEl.addEventListener('click', (e) => {
    const f = e.target.closest('[data-fol]');
    if (f) { player.settFolelse(f.dataset.fol); return; }
    const b = e.target.closest('[data-slutt]');
    if (b?.dataset.slutt === 'videre') player.sykleVidere();
    else if (b?.dataset.slutt === 'lagre') player.finish(false, 'fullfort');
  });

  // ---------- trenerens meldinger ----------
  const onStep = (e) => {
    const { index } = e.detail;
    const s = w.steps[index];
    const n = w.steps.filter((x) => x.role === 'work');
    if (s.role === 'work' && s.label && /(\d+) av (\d+)/.test(s.label)) {
      const [, a, b] = s.label.match(/(\d+) av (\d+)/);
      if (a === b) showMsg(`Siste drag! ${p0(s)}`, 6);
      else if (+a === 1) showMsg(`Første drag. ${p0(s)}`, 6);
      else showMsg(`${s.label}. ${p0(s)}`, 5);
    } else if (s.type === 'max') showMsg('Spurt! Gi alt du har.', 5);
    else if (s.role === 'cooldown') showMsg('Nedtrapping. Godt jobbet!', 8);
    else if (s.role === 'rest' && index > 0 && w.steps[index - 1].role === 'work') showMsg('Pause. Pust rolig og hold beina i gang.', 5);
    void n;
    update();
  };
  const p0 = (s) => (s.type === 'steady' ? `${player.targetWatts(w.steps.indexOf(s), 0)} W i ${fmtClock(s.dur)}.` : '');
  const onText = (e) => showMsg(e.detail.msg, Math.min(20, e.detail.dur || 10));
  const onState = () => update();
  player.addEventListener('tick', update);
  player.addEventListener('step', onStep);
  player.addEventListener('text', onText);
  player.addEventListener('state', onState);
  player.addEventListener('intensity', update);
  player.addEventListener('treff', onTreff);
  player.addEventListener('etter', onEtter);
  const onDevMsg = () => { if (devices.message && devices.message !== lastMsg) showMsg(devices.message, 8); };
  devices.addEventListener('status', onDevMsg);

  // ---------- landskap ----------
  let scene = null;
  const setView = async (v) => {
    app.settings.visning = v;
    app.saveSettings();
    rideEl.classList.toggle('landscape', v === 'landskap');
    // Knappen sier hvilken visning den bytter til.
    el('r-view').innerHTML = v === 'landskap'
      ? `${icon('gauge', { bold: true })}<span>Tall</span>`
      : `${icon('mountains', { bold: true })}<span>Landskap</span>`;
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
    } else {
      scene?.stop();
      box.hidden = true;
    }
    requestAnimationFrame(fitText);
  };

  // ---------- kontroller ----------
  const act = async (a) => {
    if (a === 'pause') player.togglePause();
    else if (a === 'next') player.next();
    else if (a === 'prev') player.prev();
    else if (a === 'up') player.adjustIntensity(1);
    else if (a === 'down') player.adjustIntensity(-1);
    else if (a === 'view') setView(app.settings.visning === 'landskap' ? 'tall' : 'landskap');
    else if (a === 'fs') toggleFullscreen();
    else if (a === 'end' && player.etter) player.finish(false, 'fullfort');
    else if (a === 'end') {
      const ok = await confirmDialog({ title: 'Avslutte økta?', body: 'Det som er tatt opp så langt, blir lagret som en .fit-fil.', ok: 'Avslutt og lagre', cancel: 'Fortsett å sykle' });
      if (ok) player.finish(true);
    }
    // Etter «Avslutt» er skjermen allerede revet ned.
    if (player.state !== 'ferdig') update();
  };
  root.querySelector('.r-ctrl').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) act(b.dataset.act);
  });
  const onKey = (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (e.target.matches('input, textarea, select')) return;
    if (player.etter) {
      // Etter økta: 1–5 svarer, Enter lagrer, V sykler videre. Enter på en knapp klikker knappen selv.
      if (e.key === 'Enter' && e.target.closest('#ride-root button')) return;
      const k = OPPLEVELSE[+e.key - 1];
      if (k && player.nedtelling != null) { e.preventDefault(); player.settFolelse(k.id); return; }
      if (e.key === 'Enter') { e.preventDefault(); player.finish(false, 'fullfort'); return; }
      if ((e.key === 'v' || e.key === 'V') && player.nedtelling != null) { e.preventDefault(); player.sykleVidere(); return; }
    }
    const map = { ' ': 'pause', ArrowRight: 'next', ArrowLeft: 'prev', ArrowUp: 'up', ArrowDown: 'down', l: 'view', L: 'view', f: 'fs', F: 'fs' };
    const a = map[e.key];
    if (!a) return;
    e.preventDefault();
    act(a);
  };
  document.addEventListener('keydown', onKey);

  // Skjermen skal ikke slokne under økta.
  let wake = null;
  const lock = async () => { try { wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; } };
  const onVis = () => { if (document.visibilityState === 'visible') lock(); };
  lock();
  document.addEventListener('visibilitychange', onVis);
  const onResize = () => fitText();
  window.addEventListener('resize', onResize);

  // Knappen som startet økta ligger bak økt-skjermen: uten fokus der treffer ikke Enter og mellomrom den.
  if (!rideEl.contains(document.activeElement)) document.activeElement?.blur?.();
  if (app.settings.visning === 'landskap') setView('landskap');
  update();
  requestAnimationFrame(fitText);

  player.addEventListener('finished', () => onEnd?.(), { once: true });

  return function unmount() {
    player.removeEventListener('tick', update);
    player.removeEventListener('step', onStep);
    player.removeEventListener('text', onText);
    player.removeEventListener('state', onState);
    player.removeEventListener('intensity', update);
    player.removeEventListener('treff', onTreff);
    player.removeEventListener('etter', onEtter);
    devices.removeEventListener('status', onDevMsg);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('resize', onResize);
    clearTimeout(msgTimer);
    scene?.dispose();
    try { wake?.release(); } catch { /* ignorer */ }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    root.innerHTML = '';
  };
}

export function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}
