// Plan: periodeplan, ukeplaner, assistenten (regelmotoren) og stagnasjonshjelperen.
import { icon, esc, citeList } from '../dom.js';
import { app, toast, confirmDialog, navigate } from '../../app.js';
import { MAL, LIKER, MISLIKER, MODELL, FASE_NAVN, generatePlan, sessionWorkout, weekStats, chooseModel } from '../../plan/engine.js';
import { FAMILIES, SYSTEM_NAVN } from '../../plan/library.js';
import { initialLevels } from '../../plan/progress.js';
import { detectSignals, QUESTIONS, diagnose } from '../../plan/stagnation.js';
import { icu } from '../../garmin/icu.js';
import { hentAnalyse } from '../../garmin/data.js';
import { oppdaterPlan } from '../../plan/dynamisk.js';
import { dynPanel, dynKlikk, tilpassetNotis, KIND } from './dynamiskUi.js';
import { whyBlock } from './common.js';
import { profileSvg } from '../chart.js';
import { prepareRide, rampWorkout } from '../../ride.js';
import { download } from '../../files/folder.js';
import { toZwo } from '../../workout/zwo.js';
import { DAGER, DAGER_KORT, isoDate, fmtDate, fmtDuration, fmtNum, daysBetween, addDays, mondayOf, slug, weekday } from '../../util.js';
import { totalDuration } from '../../workout/model.js';

const SHORT = { grunn: 'Grunn', oppbygging: 'Bygg', spesifikk: 'Spes', nedtrapping: 'Topp', videre: 'Videre' };

const TYPE_TAG = {
  belastning: ['', 'Belastning'],
  restitusjon: ['rest', 'Lett uke'],
  nedtrapping: ['taper', 'Nedtrapping'],
  konkurranse: ['mal', 'Måluke'],
};

// ================= planvisning =================

export function renderPlan(root) {
  const plan = app.plan;
  if (!plan) {
    root.innerHTML = `
      <h1 class="h-page">Plan</h1>
      <div class="empty" style="margin-top:var(--s5)">
        <h3>Ingen plan ennå</h3>
        <p class="prose">Assistenten stiller noen spørsmål om målet ditt, tiden du har, erfaring, annen trening og hva som gjør trening gøy for deg. Så lager regelmotoren en periodeplan med formtopp mot måldatoen, ukeplaner og økter som kjører i ERG. Hvert valg får en kort forklaring og en kilde.</p>
        <a class="btn primary lg" href="#/plan/assistent">Start assistenten</a>
      </div>`;
    return;
  }
  const today = isoDate();
  const a = plan.svar;
  const stats = plan.uker.map((w) => weekStats(w, app.levels, app.profile.ftp));
  const curIdx = plan.uker.findIndex((w) => w.start === mondayOf(today));
  const weeksLeft = plan.malDato ? Math.max(0, Math.ceil(daysBetween(today, plan.malDato) / 7)) : null;
  const goal = MAL.find((m) => m.id === a.mal);
  const model = plan.fordeling;

  root.innerHTML = `
  <div class="plan-top">
    <div>
      <h1 class="h-page">${esc(a.malNavn || goal?.navn || 'Treningsplan')}</h1>
      <p class="lead" style="margin-top:var(--s2)">${esc(goal?.navn || '')} · ${fmtNum(a.timer, a.timer % 1 ? 1 : 0)} timer i uka · ${a.dager.length} dager · ${plan.malDato ? `formtopp ${fmtDate(plan.malDato, true)}` : 'løpende plan i blokker på fire uker'}</p>
    </div>
    ${weeksLeft != null ? `<div class="countdown"><div class="n num">${weeksLeft}</div><span class="label">uker igjen</span></div>` : ''}
  </div>

  <section class="panel" style="margin-top:var(--s5)">
    <div class="panel-head"><h2 class="h-sec">Periodeplan</h2>
      <div class="tid-legend" aria-hidden="true"><span><i style="background:var(--z2)"></i>Rolig</span><span><i style="background:var(--z4)"></i>Tempo til terskel</span><span><i style="background:var(--z6)"></i>Over terskel</span><span><i style="background:var(--ink-2)"></i>Ramptest</span></div>
    </div>
    <div class="chart-wrap" id="phase-wrap">${phaseChart(plan, stats, curIdx)}<div id="phase-tip" class="toast" style="position:absolute;pointer-events:none;width:auto" hidden></div></div>
    <div class="phase-band" style="grid-template-columns:repeat(${plan.uker.length}, minmax(0, 1fr))">${plan.faser.map((f) => `<span style="grid-column:span ${f.uker}" class="${f.uker < 3 ? 'tiny' : ''}" title="${esc(f.navn)}"><b class="long">${esc(f.uker >= 4 || f.navn.length <= 6 ? f.navn : SHORT[f.type])}</b><b class="short">${esc(SHORT[f.type])}</b></span>`).join('')}</div>
    <div class="grid-2" style="margin-top:var(--s5);gap:var(--s5)">
      <div class="stack">
        ${plan.faser.map((f) => `<div><span class="h-small">${esc(f.navn)}</span> <span class="muted small">uke ${f.startUke}–${f.startUke + f.uker - 1}${f.modell ? ' · ' + esc(MODELL[f.modell].navn.toLowerCase()) : ''}</span><p class="prose small">${esc(f.hvorfor)}</p>${citeList(f.kilder)}</div>`).join('')}
      </div>
      <div class="stack">
        <h3 class="h-small">Fordeling: ${esc(model.navn)}</h3>
        <div class="tid-bar" role="img" aria-label="Planlagt fordeling: ${Math.round(model.andeler[0] * 100)} % rolig, ${Math.round(model.andeler[1] * 100)} % tempo til terskel, ${Math.round(model.andeler[2] * 100)} % over terskel">
          <span style="width:${model.andeler[0] * 100}%;background:var(--z2)"></span><span style="width:2px"></span><span style="width:${model.andeler[1] * 100}%;background:var(--z4)"></span><span style="width:2px"></span><span style="width:${model.andeler[2] * 100}%;background:var(--z6)"></span>
        </div>
        <p class="small muted num">Mål for tiden: ${Math.round(model.andeler[0] * 100)} / ${Math.round(model.andeler[1] * 100)} / ${Math.round(model.andeler[2] * 100)} %. De rolige delene av intervalløktene teller som rolig tid.</p>
        <p class="prose">${esc(model.hvorfor)}</p>
        ${citeList(model.kilder)}
        ${plan.notater?.length ? `<ul class="prose small" style="padding-left:1.2em;margin:0">${plan.notater.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      </div>
    </div>
  </section>

  <div style="margin-top:var(--s6)">${dynPanel(plan)}</div>

  <section style="margin-top:var(--s6)">
    <div class="panel-head"><h2 class="h-sec">Ukene</h2>
      <div class="btn-row">
        <a class="btn sm quiet" href="#/plan/stagnasjon">${icon('question', { size: 16 })}Står du stille?</a>
        <a class="btn sm quiet" href="#/plan/assistent">${icon('sliders-horizontal', { size: 16 })}Juster svarene</a>
        <button class="btn sm danger" id="del-plan">${icon('trash', { size: 16 })}Slett plan</button>
      </div>
    </div>
    <div>${plan.uker.map((w, i) => weekBlock(w, stats[i], i === curIdx || (curIdx < 0 && i === 0), today)).join('')}</div>
  </section>`;

  // tooltip på søylene
  const wrap = root.querySelector('#phase-wrap');
  const tip = root.querySelector('#phase-tip');
  wrap.addEventListener('pointermove', (e) => {
    const g = e.target.closest('[data-week]');
    if (!g) { tip.hidden = true; return; }
    const w = plan.uker[+g.dataset.week];
    const st = stats[+g.dataset.week];
    tip.innerHTML = `<div><b>Uke ${w.nr}</b> · ${fmtDate(w.start)}<br>${esc(FASE_NAVN[w.fase])} · ${esc(TYPE_TAG[w.type][1].toLowerCase())}<br><span class="num">${fmtDuration(w.planlagtMin * 60)} · TSS ${st.tss}</span><br><span class="num muted">${st.fordeling.map((x) => Math.round(x * 100)).join(' / ')} %</span></div>`;
    tip.hidden = false;
    const r = wrap.getBoundingClientRect();
    const x = e.clientX - r.left;
    tip.style.left = `${Math.min(r.width - 220, Math.max(0, x + 14))}px`;
    tip.style.top = `${Math.max(0, e.clientY - r.top - 110)}px`;
  });
  wrap.addEventListener('pointerleave', () => { tip.hidden = true; });

  // Lytterne på root kobles bare én gang, ellers dobles de for hver ny tegning.
  if (root.dataset.koblet) return;
  root.dataset.koblet = '1';
  const tegnPaNytt = () => renderPlan(root);
  window.addEventListener('plan-endret', tegnPaNytt);
  root.addEventListener('change', async (e) => {
    const f = e.target.closest('[data-flytt]');
    const v = e.target.closest('[data-varighet]');
    if (!f && !v) return;
    const s = findSession((f || v).dataset.flytt || (f || v).dataset.varighet);
    if (!s) return;
    if (f) {
      const feil = flyttOkt(s, +f.value);
      if (feil) { toast(feil, 'warn'); renderPlan(root); return; }
      toast(`Flyttet til ${DAGER[s.dag].toLowerCase()}.`);
    } else {
      s.minutter = +v.value;
      if (s.base) s.base.minutter = +v.value;
      const w = app.plan.uker.find((x) => x.okter.includes(s));
      w.planlagtMin = w.okter.reduce((x, o) => x + (o.minutter || 0), 0);
      toast(`Økta er nå ${fmtDuration(s.minutter * 60)}.`);
    }
    await app.savePlan();
    await oppdaterPlan();
    renderPlan(root);
  });
  root.addEventListener('click', async (e) => {
    if (await dynKlikk(e, tegnPaNytt)) return;
    const st = e.target.closest('[data-start]');
    if (st) {
      const s = findSession(st.dataset.start);
      if (!s) return;
      if (s.type === 'test') prepareRide(rampWorkout(), { planSession: s.id });
      else prepareRide(sessionWorkout(s, app.levels), { planSession: s.id });
      return;
    }
    const sk = e.target.closest('[data-skip]');
    if (sk) {
      const s = findSession(sk.dataset.skip);
      s.status = s.status === 'hoppet' ? 'planlagt' : 'hoppet';
      await app.savePlan();
      await oppdaterPlan();
      renderPlan(root);
      return;
    }
    const ex = e.target.closest('[data-zwo]');
    if (ex) {
      const s = findSession(ex.dataset.zwo);
      const w = s.type === 'test' ? rampWorkout() : sessionWorkout(s, app.levels);
      download(`${s.dato}_${slug(w.name)}.zwo`, toZwo(w, app.profile.ftp), 'application/xml');
      return;
    }
    if (e.target.closest('#del-plan')) {
      if (await confirmDialog({ title: 'Slette planen?', body: 'Øktene du har kjørt, blir liggende i historikken. Nivåene dine beholdes.', ok: 'Slett planen', danger: true })) {
        app.plan = null; await app.savePlan(); renderPlan(root);
      }
    }
  });
  return () => window.removeEventListener('plan-endret', tegnPaNytt);
}

/** Flytt ei økt til en annen dag samme uke. Står det en økt der fra før, bytter de plass. */
function flyttOkt(s, nyDag) {
  const w = app.plan.uker.find((x) => x.okter.includes(s));
  const dato = addDays(w.start, nyDag);
  const annen = w.okter.find((x) => x !== s && x.dato === dato && x.type !== 'mal');
  if (annen?.status === 'gjort') return 'Den dagen har du allerede kjørt en økt.';
  if (annen) { annen.dato = s.dato; annen.dag = s.dag; }
  s.dato = dato;
  s.dag = nyDag;
  w.okter.sort((x, y) => x.dag - y.dag);
  return null;
}

function redigerOkt(s, today) {
  const start = addDays(s.dato, -s.dag);
  const w = app.plan.uker.find((x) => x.okter.includes(s));
  const dager = [];
  for (let d = 0; d < 7; d++) {
    const dato = addDays(start, d);
    if (dato < today || w.okter.some((x) => x.type === 'mal' && x.dato === dato)) continue;
    const annen = w.okter.find((x) => x !== s && x.dato === dato && x.type !== 'mal');
    dager.push(`<option value="${d}" ${d === s.dag ? 'selected' : ''}>${DAGER[d]} ${fmtDate(dato)}${annen && d !== s.dag ? ` (bytter med ${esc(annen.type === 'test' ? 'ramptesten' : (FAMILIES[annen.familie]?.navn || '').toLowerCase())})` : ''}</option>`);
  }
  const lo = s.type === 'okt' ? FAMILIES[s.familie]?.minMin || 30 : 30;
  const valg = [...new Set([30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, s.minutter])].filter((m) => m >= lo).sort((x, y) => x - y);
  return `<div class="sess-edit">
    <label class="small">Flytt til <select class="input sm" data-flytt="${s.id}" aria-label="Flytt økta til en annen dag">${dager.join('')}</select></label>
    ${s.type === 'okt' ? `<label class="small">Varighet <select class="input sm" data-varighet="${s.id}" aria-label="Varighet for økta">${valg.map((m) => `<option value="${m}" ${m === s.minutter ? 'selected' : ''}>${fmtDuration(m * 60)}</option>`).join('')}</select></label>` : ''}
    ${s.laast ? `<button class="linkish small" data-laas-opp="${s.id}">La planen tilpasse økta igjen</button>` : ''}
  </div>`;
}

function findSession(id) {
  for (const w of app.plan.uker) for (const s of w.okter) if (s.id === id) return s;
  return null;
}

function phaseChart(plan, stats, curIdx) {
  const W = 1000, H = 170, band = 0, gap = 2;
  const n = plan.uker.length;
  const bw = (W - gap * (n - 1)) / n;
  const maxMin = Math.max(plan.svar.timer * 60, ...plan.uker.map((w) => w.planlagtMin)) * 1.05;
  const plotH = H - 8;
  const parts = [];
  plan.uker.forEach((w, i) => {
    const x = i * (bw + gap);
    const st = stats[i];
    const total = (w.planlagtMin / maxMin) * plotH;
    let y = plotH;
    const segs = [[st.fordeling[0], 'var(--z2)'], [st.fordeling[1], 'var(--z4)'], [st.fordeling[2], 'var(--z6)']];
    const rects = [];
    for (const [f, c] of segs) {
      const h = total * f;
      if (h < 0.5) continue;
      const hh = Math.max(0.5, h - gap);
      y -= h;
      rects.push(`<rect x="${x.toFixed(1)}" y="${(y + gap).toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" fill="${c}" ${w.type === 'restitusjon' ? 'opacity="0.55"' : ''}/>`);
    }
    const test = w.okter.some((s) => s.type === 'test');
    parts.push(`<g data-week="${i}" tabindex="-1"><rect x="${x.toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${plotH}" fill="transparent"/>${rects.join('')}
      ${test ? `<rect x="${(x + bw / 2 - 3).toFixed(1)}" y="${(plotH - total - 12).toFixed(1)}" width="6" height="6" fill="var(--ink-2)"/>` : ''}
      ${i === curIdx ? `<rect x="${x.toFixed(1)}" y="${plotH + 2}" width="${bw.toFixed(1)}" height="3" fill="var(--ink)"/>` : ''}</g>`);
  });
  return `<svg class="phase-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Planlagte timer per uke, fordelt på intensitet, gjennom ${n} uker">${parts.join('')}</svg>`;
}

function weekBlock(w, st, open, today) {
  const [cls, label] = TYPE_TAG[w.type];
  const keys = w.okter.filter((s) => s.slot === 'S2' || s.slot === 'S3' || s.type === 'test').map((s) => (s.type === 'test' ? 'Ramptest' : FAMILIES[s.familie].navn));
  const done = w.okter.filter((s) => s.status === 'gjort').length;
  const n = w.okter.filter((s) => s.type !== 'mal').length;
  return `<details class="week ${open ? 'current' : ''}" ${open ? 'open' : ''}>
    <summary>
      <span><b>Uke ${w.nr}</b><br><span class="small muted">${fmtDate(w.start)}–${fmtDate(addDays(w.start, 6))}</span></span>
      <span>${cls ? `<span class="tag ${cls}">${label}</span>` : `<span class="small muted">${esc(FASE_NAVN[w.fase])}</span>`}</span>
      <span class="small" style="color:var(--ink-2)">${esc(keys.join(' · ') || 'Rolige økter')}</span>
      <span class="num small">${fmtDuration(w.planlagtMin * 60)}</span>
      <span class="num small muted">${done ? `${done}/${n} gjort` : `TSS ${st.tss}`}</span>
      <span class="chev">${icon('caret-down', { size: 16 })}</span>
    </summary>
    <div class="body">
      <p class="small muted" style="margin-bottom:var(--s2)">${esc(w.hvorfor)} ${citeList(w.kilder).replace('class="cites"', 'class="cites" style="display:inline-flex"')}</p>
      ${w.okter.map((s) => sessionRow(s, today)).join('')}
    </div>
  </details>`;
}

function sessionRow(s, today) {
  const dayTxt = `<span><b>${DAGER_KORT[s.dag]}</b> <span class="muted small">${fmtDate(s.dato)}</span></span>`;
  if (s.type === 'mal') {
    return `<div class="sess">${dayTxt}<span><span class="tag mal">${icon('flag-checkered', { size: 14 })}&nbsp;Målet</span></span><span class="ttl">${esc(s.tittel)}</span><span></span></div>`;
  }
  const w = s.type === 'test' ? rampWorkout() : sessionWorkout(s, app.levels);
  const fam = s.type === 'okt' ? FAMILIES[s.familie] : null;
  const t = s.tilpasset;
  const vekk = t && (t.kind === 'borte' || t.kind === 'flyttet_bort') && s.status === 'planlagt';
  const kjort = s.status === 'gjort' ? app.rides.find((r) => r.id === s.rideId) : null;
  const status = s.status === 'gjort'
    ? `<span class="st-wrap"><a class="st-done" href="#/okt/${s.rideId}">${icon('check-circle', { size: 18 })}Gjort</a>${kjort && !kjort.feedback && kjort.workout?.meta?.family !== 'ramptest' ? `<a class="small" href="#/okt/${s.rideId}">Hvordan føltes den?</a>` : ''}</span>`
    : s.status === 'hoppet' ? `<span class="muted small">Hoppet over <button class="linkish" data-skip="${s.id}">angre</button></span>`
      : vekk ? `<span class="muted small">${t.kind === 'borte' ? 'Borte' : 'Ikke kjørt'}${t.til ? ` · flyttet til ${esc(DAGER[weekday(t.til)].toLowerCase())}` : ''}</span>`
        : `<div class="btn-row"><button class="btn sm ${s.dato === today ? 'primary' : 'quiet'}" data-start="${s.id}">${icon('play', { size: 14, bold: true })}Start</button>${s.dato <= today ? `<button class="linkish small" data-skip="${s.id}">Hopp over</button>` : ''}</div>`;
  const merke = t ? ` <span class="tag sm dyn-tag k-${t.kind}">${esc(KIND[t.kind]?.navn || 'Tilpasset')}</span>` : s.laast ? ' <span class="tag sm">Låst</span>' : '';
  const kanEndres = s.status === 'planlagt' && s.dato >= today && !vekk;
  return `<div class="sess${vekk ? ' vekk' : ''}${t ? ' tilpasset' : ''}">
    ${dayTxt}
    <span>${profileSvg(w, { ftp: app.profile.ftp, width: 150, height: 34, cls: 'mini', showFtp: false })}</span>
    <span><span class="ttl">${esc(w.name)}</span>${merke}<br><span class="small muted">${fmtDuration(totalDuration(w))}${w.meta?.level ? ` · nivå ${fmtNum(w.meta.level, 1)} ${esc((SYSTEM_NAVN[w.meta.system] || '').toLowerCase())}` : ''}</span></span>
    ${status}
    <details${t && s.dato >= today && s.dato <= addDays(today, 1) ? ' open' : ''}><summary>${t ? 'Hvorfor er økta endret?' : 'Hvorfor denne økta?'}</summary>${tilpassetNotis(s)}${whyBlock({ hvorfor: s.hvorfor || fam?.hvorfor, valgt: s.valgt, kilder: s.kilder })}${kanEndres ? redigerOkt(s, today) : ''}<p style="margin-top:var(--s2)"><button class="linkish small" data-zwo="${s.id}">Last ned som .zwo</button></p></details>
  </div>`;
}

// ================= assistenten =================

const STEPS = ['Mål', 'Tid', 'Erfaring', 'Annen trening', 'Gøy', 'Minst gøy', 'Oppsummering'];
let wz = null;

function defaultAnswers() {
  const prev = app.plan?.svar;
  if (prev) return JSON.parse(JSON.stringify(prev));
  return {
    mal: 'ftp', malNavn: '', malDato: '', harDato: false, timer: 6, dager: [1, 3, 5, 6], langDag: 5, maksOkt: 120,
    erfaring: 'noe', ftp: app.profile.ftp || 200, ftpKjent: !!app.profile.ftpKilde, vekt: app.profile.vekt || '',
    annen: { type: '', timer: 0, hardhet: 'moderat', dager: [] },
    liker: [], misliker: [], goyTekst: '', misTekst: '', start: new Date().getDay() >= 4 || new Date().getDay() === 0 ? 'neste' : 'denne',
  };
}

export function renderWizard(root) {
  if (!wz) wz = { step: 0, a: defaultAnswers() };
  const a = wz.a;
  const draw = (err = '') => {
    root.innerHTML = `
    <div class="wizard">
      <h1 class="h-page">Assistenten</h1>
      <div class="steps" aria-hidden="true">${STEPS.map((_, i) => `<span class="${i <= wz.step ? 'on' : ''}"></span>`).join('')}</div>
      <p class="small muted" style="margin-top:calc(-1 * var(--s5));margin-bottom:var(--s5)">Steg ${wz.step + 1} av ${STEPS.length}: ${STEPS[wz.step]}</p>
      <form id="wz-form" novalidate>
        ${stepHtml(wz.step, a)}
        ${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}
        <div class="nav-row">
          ${wz.step > 0 ? `<button type="button" class="btn quiet" data-wz="back">${icon('arrow-left', { size: 18 })}Tilbake</button>` : `<a class="btn quiet" href="#/plan">Avbryt</a>`}
          ${wz.step < STEPS.length - 1 ? `<button type="submit" class="btn primary">Neste${icon('arrow-right', { size: 18 })}</button>` : `<button type="submit" class="btn primary lg">Lag planen</button>`}
        </div>
      </form>
    </div>`;
    root.querySelector('#wz-form [autofocus], #wz-form input, #wz-form select')?.focus({ preventScroll: true });
  };

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-wz="back"]')) { collect(root, a); wz.step--; draw(); }
  });
  root.addEventListener('change', (e) => {
    collect(root, a);
    if (e.target.name === 'harDato' || e.target.name === 'dag' || e.target.name === 'ftpUsikker') draw();
  });
  root.addEventListener('input', (e) => {
    if (e.target.name === 'timer') { a.timer = +e.target.value; root.querySelector('#timer-val').textContent = fmtNum(a.timer, a.timer % 1 ? 1 : 0) + ' t'; }
  });
  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    collect(root, a);
    const err = validate(wz.step, a);
    if (err) { draw(err); return; }
    if (wz.step < STEPS.length - 1) { wz.step++; draw(); window.scrollTo({ top: 0 }); return; }
    await createPlan(a);
  });
  draw();
}

async function createPlan(a) {
  const answers = { ...a, timer: +a.timer, maksOkt: +a.maksOkt, ftp: +a.ftp, vekt: a.vekt ? +a.vekt : null, malDato: a.harDato ? a.malDato : null };
  answers.annen = { ...a.annen, timer: +a.annen.timer || 0 };
  // FTP og nivåer fra svarene
  if (answers.ftpKjent && answers.ftp && answers.ftp !== app.profile.ftp) await app.setFtp(answers.ftp, 'manuell');
  if (!answers.ftpKjent && answers.ftp) { app.profile.ftp = answers.ftp; await app.saveProfile(); }
  if (answers.vekt) { app.profile.vekt = answers.vekt; await app.saveProfile(); }
  if (!app.plan || app.plan.svar.erfaring !== answers.erfaring) {
    if (!app.rides.length) { app.levels = initialLevels(answers.erfaring); await app.saveLevels(); }
  }
  const plan = generatePlan(answers, { levels: app.levels, funScores: app.funScores, today: isoDate() });
  // Behold status for økter som allerede er gjort.
  if (app.plan) {
    const done = new Map();
    for (const w of app.plan.uker) for (const s of w.okter) if (s.status === 'gjort') done.set(s.dato, s);
    for (const w of plan.uker) for (const s of w.okter) { const d = done.get(s.dato); if (d && s.type !== 'mal') { s.status = 'gjort'; s.rideId = d.rideId; } }
  }
  app.plan = plan;
  await app.savePlan();
  wz = null;
  toast(`Planen er klar: ${plan.uker.length} uker.`);
  navigate('#/plan');
}

function radio(name, value, checked, text, small = '', big = false) {
  return `<label class="choice ${big ? 'big' : ''}"><input type="radio" name="${name}" value="${esc(value)}" ${checked ? 'checked' : ''}><span>${esc(text)}${small ? `<small>${esc(small)}</small>` : ''}</span></label>`;
}
function check(name, value, checked, text) {
  return `<label class="choice"><input type="checkbox" name="${name}" value="${esc(value)}" ${checked ? 'checked' : ''}><span>${esc(text)}</span></label>`;
}

function stepHtml(step, a) {
  if (step === 0) {
    return `<fieldset><legend>Hva trener du mot?</legend>
      <div class="choices" role="radiogroup">${MAL.map((m) => radio('mal', m.id, a.mal === m.id, m.navn, m.tekst, true)).join('')}</div>
      <label class="choice" style="width:max-content"><input type="checkbox" name="harDato" ${a.harDato ? 'checked' : ''}><span>Jeg har en dato der formen skal være på topp</span></label>
      ${a.harDato ? `<div class="inline-fields">
        <div class="field"><label for="malDato">Dato</label><input class="input" type="date" id="malDato" name="malDato" value="${esc(a.malDato)}" min="${addDays(isoDate(), 7)}"></div>
        <div class="field" style="flex:1"><label for="malNavn">Hva heter målet? <span class="muted">(valgfritt)</span></label><input class="input" id="malNavn" name="malNavn" value="${esc(a.malNavn)}" placeholder="For eksempel Styrkeprøven"></div>
      </div>` : ''}
    </fieldset>`;
  }
  if (step === 1) {
    const daysOpts = a.dager.length ? a.dager : [0, 1, 2, 3, 4, 5, 6];
    return `<fieldset><legend>Hvor mye tid har du?</legend>
      <div class="field"><label for="timer">Timer på sykkelen per uke</label>
        <div class="range-wrap"><input type="range" id="timer" name="timer" min="2" max="16" step="0.5" value="${a.timer}"><span class="range-val num" id="timer-val">${fmtNum(+a.timer, a.timer % 1 ? 1 : 0)} t</span></div>
        <span class="help">Bare sykling. Annen trening spør vi om senere.</span></div>
      <div class="field"><span class="label-text">Hvilke dager kan du trene?</span><div class="choices">${DAGER.map((d, i) => check('dag', i, a.dager.includes(i), d)).join('')}</div></div>
      <div class="inline-fields">
        <div class="field"><label for="langDag">Dag for den lengste økta</label><select class="input" id="langDag" name="langDag">${daysOpts.map((d) => `<option value="${d}" ${a.langDag === d ? 'selected' : ''}>${DAGER[d]}</option>`).join('')}</select></div>
        <div class="field"><label for="maksOkt">Lengste økt du orker innendørs</label><select class="input" id="maksOkt" name="maksOkt">${[60, 75, 90, 120, 150, 180].map((m) => `<option value="${m}" ${+a.maksOkt === m ? 'selected' : ''}>${fmtDuration(m * 60)}</option>`).join('')}</select></div>
      </div>
    </fieldset>`;
  }
  if (step === 2) {
    return `<fieldset><legend>Erfaring og FTP</legend>
      <div class="field"><span class="label-text">Hvor lenge har du trent strukturert på sykkel?</span>
        <div class="choices">${radio('erfaring', 'ny', a.erfaring === 'ny', 'Under ett år', 'Nytt med intervaller og watt', true)}${radio('erfaring', 'noe', a.erfaring === 'noe', 'Noen år', 'Kjenner intervaller og soner', true)}${radio('erfaring', 'erfaren', a.erfaring === 'erfaren', 'Lenge, med ritt', 'Vant til høy treningsmengde', true)}</div></div>
      <div class="inline-fields">
        <div class="field"><label for="ftp">FTP (watt)</label><input class="input num" type="number" inputmode="numeric" id="ftp" name="ftp" min="50" max="600" value="${esc(a.ftp)}"></div>
        <div class="field"><label for="vekt">Vekt (kg) <span class="muted">(valgfritt)</span></label><input class="input num" type="number" inputmode="decimal" id="vekt" name="vekt" min="30" max="200" step="0.1" value="${esc(a.vekt)}"></div>
      </div>
      <label class="choice" style="width:max-content"><input type="checkbox" name="ftpUsikker" ${!a.ftpKjent ? 'checked' : ''}><span>Jeg er usikker på FTP-en. Start planen med en ramptest.</span></label>
    </fieldset>`;
  }
  if (step === 3) {
    return `<fieldset><legend>Annen trening</legend>
      <p class="prose">Løping, styrke, ski eller ballspill teller med i den totale belastningen. Hard annen trening gir én hard sykkeløkt mindre, og harde sykkeløkter legges ikke dagen etter.</p>
      <div class="inline-fields">
        <div class="field" style="flex:1"><label for="annenType">Hva slags? <span class="muted">(valgfritt)</span></label><input class="input" id="annenType" name="annenType" value="${esc(a.annen.type)}" placeholder="For eksempel styrke og løping"></div>
        <div class="field"><label for="annenTimer">Timer per uke</label><input class="input num" type="number" id="annenTimer" name="annenTimer" min="0" max="20" step="0.5" value="${esc(a.annen.timer)}"></div>
      </div>
      <div class="field"><span class="label-text">Hvor hard er den?</span><div class="choices">${radio('hardhet', 'lett', a.annen.hardhet === 'lett', 'Lett')}${radio('hardhet', 'moderat', a.annen.hardhet === 'moderat', 'Moderat')}${radio('hardhet', 'hard', a.annen.hardhet === 'hard', 'Hard')}</div></div>
      <div class="field"><span class="label-text">Hvilke dager?</span><div class="choices">${DAGER.map((d, i) => check('annenDag', i, a.annen.dager.includes(i), d)).join('')}</div></div>
    </fieldset>`;
  }
  if (step === 4) {
    return `<fieldset><legend>Hva gjør en økt gøy for deg?</legend>
      <p class="prose">Hvordan økta føles mens du sykler, henger sammen med om du fortsetter å trene. Svarene her endrer hvilke økter planen velger.</p>${citeList(['rhodes2015'])}
      <div class="choices">${LIKER.map((l) => check('liker', l.id, a.liker.includes(l.id), l.navn)).join('')}</div>
      <div class="field"><label for="goyTekst">Noe mer? <span class="muted">(valgfritt, lagres til senere)</span></label><textarea class="input" id="goyTekst" name="goyTekst" placeholder="For eksempel: liker å se watten stige, musikk med høy puls">${esc(a.goyTekst)}</textarea></div>
    </fieldset>`;
  }
  if (step === 5) {
    return `<fieldset><legend>Hva liker du minst?</legend>
      <p class="prose">Planen bytter ut det du ikke liker med en annen økt som trener det samme når det finnes et godt alternativ. Liker du ikke lange VO2maks-drag, får du for eksempel korte 30/15-intervaller, som har gitt like god eller bedre effekt.</p>${citeList(['ronnestad2015', 'ronnestad2020'])}
      <div class="choices">${MISLIKER.map((l) => check('misliker', l.id, a.misliker.includes(l.id), l.navn)).join('')}</div>
      <div class="field"><label for="misTekst">Noe mer? <span class="muted">(valgfritt, lagres til senere)</span></label><textarea class="input" id="misTekst" name="misTekst">${esc(a.misTekst)}</textarea></div>
    </fieldset>`;
  }
  // Oppsummering
  const m = MAL.find((x) => x.id === a.mal);
  const model = MODELL[chooseModel({ ...a, timer: +a.timer }, 'oppbygging')];
  return `<fieldset><legend>Klar til å lage planen</legend>
    <div class="panel stack-sm">
      <p><span class="muted">Mål:</span> <b>${esc(m.navn)}</b>${a.harDato && a.malDato ? ` · ${esc(a.malNavn || 'måldato')} ${fmtDate(a.malDato, true)}` : ' · ingen måldato (løpende plan)'}</p>
      <p><span class="muted">Tid:</span> <b>${fmtNum(+a.timer, a.timer % 1 ? 1 : 0)} timer</b> på ${a.dager.map((d) => DAGER[d].toLowerCase()).join(', ')}</p>
      <p><span class="muted">Erfaring og FTP:</span> <b>${esc({ ny: 'under ett år', noe: 'noen år', erfaren: 'lang erfaring' }[a.erfaring])}</b>, ${esc(a.ftp)} W${a.ftpKjent ? '' : ' (testes først)'}</p>
      <p><span class="muted">Liker:</span> ${a.liker.length ? esc(a.liker.map((x) => LIKER.find((l) => l.id === x).navn.toLowerCase()).join(', ')) : 'ikke oppgitt'} · <span class="muted">liker minst:</span> ${a.misliker.length ? esc(a.misliker.map((x) => MISLIKER.find((l) => l.id === x).navn.toLowerCase()).join(', ')) : 'ikke oppgitt'}</p>
    </div>
    <div class="stack-sm"><h3 class="h-small">Fordeling i oppbyggingen: ${esc(model.navn)}</h3><p class="prose">${esc(model.hvorfor({ timer: fmtNum(+a.timer, a.timer % 1 ? 1 : 0) }))}</p>${citeList(model.kilder)}</div>
    <div class="field"><span class="label-text">Når skal planen starte?</span><div class="choices">${radio('start', 'denne', a.start === 'denne', 'Denne uka')}${radio('start', 'neste', a.start === 'neste', 'Neste mandag')}</div></div>
  </fieldset>`;
}

function collect(root, a) {
  const f = root.querySelector('#wz-form');
  if (!f) return;
  const fd = new FormData(f);
  const step = wz.step;
  if (step === 0) {
    a.mal = fd.get('mal') || a.mal;
    a.harDato = fd.get('harDato') === 'on';
    if (fd.has('malDato')) a.malDato = fd.get('malDato');
    if (fd.has('malNavn')) a.malNavn = fd.get('malNavn').trim();
  } else if (step === 1) {
    a.timer = +fd.get('timer');
    a.dager = fd.getAll('dag').map(Number);
    a.langDag = +fd.get('langDag');
    if (!a.dager.includes(a.langDag)) a.langDag = a.dager.includes(5) ? 5 : a.dager.includes(6) ? 6 : a.dager[a.dager.length - 1];
    a.maksOkt = +fd.get('maksOkt');
  } else if (step === 2) {
    a.erfaring = fd.get('erfaring') || a.erfaring;
    a.ftp = fd.get('ftp');
    a.vekt = fd.get('vekt');
    a.ftpKjent = fd.get('ftpUsikker') !== 'on';
  } else if (step === 3) {
    a.annen = { type: fd.get('annenType').trim(), timer: fd.get('annenTimer'), hardhet: fd.get('hardhet') || 'moderat', dager: fd.getAll('annenDag').map(Number) };
  } else if (step === 4) {
    a.liker = fd.getAll('liker'); a.goyTekst = fd.get('goyTekst');
  } else if (step === 5) {
    a.misliker = fd.getAll('misliker'); a.misTekst = fd.get('misTekst');
  } else if (step === 6) {
    a.start = fd.get('start') || a.start;
  }
}

function validate(step, a) {
  if (step === 0 && a.harDato) {
    if (!a.malDato) return 'Velg en dato, eller fjern haken for måldato.';
    if (daysBetween(isoDate(), a.malDato) < 7) return 'Måldatoen må være minst en uke fram i tid.';
    if (daysBetween(isoDate(), a.malDato) > 365) return 'Velg en dato innen ett år. Planen kan lages på nytt senere.';
  }
  if (step === 1 && !a.dager.length) return 'Velg minst én treningsdag.';
  if (step === 2) {
    const f = +a.ftp;
    if (!f || f < 50 || f > 600) return 'Skriv inn en FTP mellom 50 og 600 W. Er du usikker, skriv et anslag og huk av for ramptest.';
    if (a.vekt && (+a.vekt < 30 || +a.vekt > 200)) return 'Vekten ser feil ut. La feltet stå tomt hvis du ikke vil oppgi den.';
  }
  return '';
}

// ================= stagnasjon =================

let stagAnswers = {};
export async function renderStagnation(root) {
  const garmin = await hentAnalyse();
  const signals = [...detectSignals({ rides: [...app.rides].reverse(), ftpHistory: app.ftpHistory, levelHistory: app.levelHistory, plan: app.plan }), ...garmin.signaler];
  // Fyll ut søvn og hvilepuls fra Garmin når det finnes data. Svarene kan endres.
  const fraGarmin = [];
  const sv = garmin.helsemaal.sleepSecs;
  if (icu.tilkoblet && sv?.snitt7 != null && !stagAnswers.sovn) { stagAnswers.sovn = sv.snitt7 >= 7.5 ? 'god' : sv.snitt7 >= 6.5 ? 'middels' : 'lite'; fraGarmin.push('søvn'); }
  const hp = garmin.helsemaal.restingHR;
  if (icu.tilkoblet && hp?.status && !stagAnswers.hvilepuls) { stagAnswers.hvilepuls = hp.status === 'hoy' ? 'ja' : 'nei'; fraGarmin.push('hvilepuls'); }
  const draw = (result = null) => {
    root.innerHTML = `
    <div class="wizard">
      <a class="small" href="#/plan">${icon('arrow-left', { size: 14 }).replace('class="ico ', 'style="display:inline;vertical-align:-2px" class="ico ')} Tilbake til planen</a>
      <h1 class="h-page" style="margin-top:var(--s3)">Hvorfor står jeg stille?</h1>
      <p class="lead" style="margin-top:var(--s3)">Svar på noen spørsmål, så finner assistenten de mest sannsynlige årsakene og hva du kan gjøre. ${icu.tilkoblet ? 'Appen ser også på belastning, HRV, hvilepuls og søvn fra Garmin.' : 'Kobler du til Garmin under <a href="#/form">Form</a>, ser appen også på belastning, HRV, hvilepuls og søvn.'}</p>
      <section class="panel" style="margin:var(--s5) 0">
        <h2 class="h-sec">Det appen ser i historikken</h2>
        ${signals.length ? `<ul class="prose" style="padding-left:1.2em;margin:var(--s3) 0 0">${signals.map((s) => `<li>${esc(s.tekst)}</li>`).join('')}</ul>` : `<p class="prose" style="margin-top:var(--s2)">Ingen tydelige tegn ennå. Appen trenger noen uker med økter og tilbakemeldinger, og helst to ramptester.</p>`}
        ${fraGarmin.length ? `<p class="small muted" style="margin-top:var(--s3)">Svarene om ${fraGarmin.join(' og ')} er fylt ut fra Garmin. Endre dem hvis de ikke stemmer.</p>` : ''}
      </section>
      <form id="stag-form">
        ${QUESTIONS.map((q) => `<fieldset style="margin-bottom:var(--s5)"><legend class="q">${esc(q.sporsmal)}</legend><div class="choices">${q.valg.map(([v, t]) => radio(q.id, v, stagAnswers[q.id] === v, t)).join('')}</div></fieldset>`).join('')}
        <div class="nav-row"><span></span><button class="btn primary" type="submit">Finn årsaken</button></div>
      </form>
      <div id="stag-result">${result || ''}</div>
    </div>`;
  };
  root.addEventListener('change', (e) => { if (e.target.type === 'radio') stagAnswers[e.target.name] = e.target.value; });
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const missing = QUESTIONS.filter((q) => !stagAnswers[q.id]).length;
    const causes = diagnose(stagAnswers, signals);
    const html = `<section style="margin-top:var(--s6)" aria-live="polite">
      <h2 class="h-sec">Mest sannsynlig</h2>
      ${missing ? `<p class="small muted" style="margin-top:var(--s2)">${missing} spørsmål er ubesvart, så resultatet er mindre sikkert.</p>` : ''}
      ${causes.length ? causes.map((c, i) => `<div class="panel stack-sm" style="margin-top:var(--s4)">
        <h3 class="h-small">${i + 1}. ${esc(c.tittel)}</h3>
        <p class="prose">${esc(c.forklaring)}</p>
        <ul class="prose" style="padding-left:1.2em;margin:0">${c.tiltak.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        ${c.handling ? `<div class="btn-row" style="margin-top:var(--s2)">${actionBtn(c.handling)}</div>` : ''}
        ${citeList(c.kilder)}
      </div>`).join('') : `<div class="panel" style="margin-top:var(--s4)"><p class="prose">Svarene peker ikke mot én klar årsak. Fortsett planen, gi tilbakemelding etter hver økt, og ta en ny ramptest om to til tre uker. ${icu.tilkoblet ? '' : 'Når intervals.icu er koblet til, kan appen se på belastning og hvilepuls over tid.'}</p></div>`}
    </section>`;
    draw(html);
    root.querySelector('#stag-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'ny_plan') navigate('#/plan/assistent');
    if (act === 'restitusjonsuke') await insertRecoveryWeek();
    if (act === 'ny_test') await scheduleTest();
    if (act === 'bytt_stimulus') await switchStimulus();
  });
  draw();
}

function actionBtn(h) {
  if (!app.plan && h !== 'ny_plan') return '';
  const t = { restitusjonsuke: 'Gjør denne uka lett', ny_test: 'Legg inn ramptest om ti dager', bytt_stimulus: 'Bytt til korte intervaller', ny_plan: 'Juster svarene i assistenten' }[h];
  return `<button class="btn sm" data-act="${h}">${esc(t)}</button>`;
}

async function insertRecoveryWeek() {
  const today = isoDate();
  const w = app.plan.uker.find((x) => x.start === mondayOf(today));
  if (!w) { toast('Fant ikke denne uka i planen.', 'warn'); return; }
  let hardKept = false;
  for (const s of w.okter) {
    if (s.dato < today || s.status !== 'planlagt' || s.type !== 'okt') continue;
    if ((s.slot === 'S2' || s.slot === 'S3') && !hardKept) { hardKept = true; s.minutter = Math.max(45, Math.round(s.minutter * 0.75 / 15) * 15); s.nivaaOffset = -1; continue; }
    if (s.slot === 'S2' || s.slot === 'S3') { s.familie = 'utholdenhet'; s.slot = 'S1'; s.nivaaOffset = 0; s.tittel = FAMILIES.utholdenhet.navn; s.hvorfor = FAMILIES.utholdenhet.hvorfor; s.kilder = FAMILIES.utholdenhet.kilder; }
    s.minutter = Math.max(45, Math.round(s.minutter * 0.6 / 15) * 15);
    s.valgt = ['Gjort lettere etter stagnasjonshjelperen.'];
  }
  w.type = 'restitusjon';
  w.hvorfor = 'Gjort om til en lett uke fordi stagnasjonshjelperen fant tegn på for lite restitusjon.';
  w.kilder = ['meeusen2013'];
  w.planlagtMin = w.okter.reduce((x, s) => x + s.minutter, 0);
  await app.savePlan();
  toast('Denne uka er nå en lett uke.');
  navigate('#/plan');
}

async function scheduleTest() {
  const target = addDays(isoDate(), 10);
  for (const w of app.plan.uker) {
    const s = w.okter.find((x) => x.dato >= target && x.status === 'planlagt' && (x.slot === 'S2' || x.slot === 'S3'));
    if (s) {
      Object.assign(s, { type: 'test', slot: 'test', familie: 'ramptest', tittel: 'Ramptest', minutter: 30, hvorfor: 'Ny test lagt inn av stagnasjonshjelperen.', valgt: [], kilder: ['mackey2021'] });
      await app.savePlan();
      toast(`Ramptest lagt inn ${fmtDate(s.dato)}.`);
      navigate('#/plan');
      return;
    }
  }
  toast('Fant ingen hard økt å bytte ut de neste ukene.', 'warn');
}

async function switchStimulus() {
  const today = isoDate();
  let n = 0;
  for (const w of app.plan.uker) for (const s of w.okter) {
    if (s.dato < today || s.status !== 'planlagt' || s.slot !== 'S3' || n >= 6) continue;
    const to = s.familie === 'korte_30_15' ? 'vo2_8min' : 'korte_30_15';
    s.familie = to; s.tittel = FAMILIES[to].navn; s.hvorfor = FAMILIES[to].hvorfor; s.kilder = FAMILIES[to].kilder;
    s.valgt = ['Byttet for å gi kroppen en ny stimulus.'];
    n++;
  }
  await app.savePlan();
  toast(n ? `Byttet ${n} harde økter til en annen intervalltype.` : 'Ingen harde intervalløkter å bytte de neste ukene.', n ? 'ok' : 'warn');
  navigate('#/plan');
}
