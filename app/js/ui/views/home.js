// I dag: dagens økt, utstyr, FTP og uka.
import { icon, esc } from '../dom.js';
import { app, navigate, toast } from '../../app.js';
import { devices } from '../../devices.js';
import { profileSvg } from '../chart.js';
import { metricsRow, whyBlock, deviceRows, handleDeviceClick } from './common.js';
import { todaysSession, nextSession, currentWeek, sessionWorkout } from '../../plan/engine.js';
import { prepareRide, rampWorkout } from '../../ride.js';
import { DAGER_KORT, isoDate, addDays, fmtDate, fmtDateTime, fmtDuration, fmtNum, mondayOf, weekday } from '../../util.js';
import { zoneOf } from '../../workout/model.js';
import { FAMILIES } from '../../plan/library.js';
import { icu } from '../../garmin/icu.js';
import { hentAnalyse } from '../../garmin/data.js';
import { tilpassetNotis } from './dynamiskUi.js';
import { status as merkeStatus } from '../../merker.js';
import { oppdaterPlan, sisteEndringer, hentFolelse, lagreFolelse } from '../../plan/dynamisk.js';

export function renderHome(root) {
  const today = isoDate();
  const t = todaysSession(app.plan, today);
  const nxt = !t ? nextSession(app.plan, today) : null;
  let todayHtml;
  let todayWorkout = null;

  if (t && t.session.type === 'test') {
    todayWorkout = rampWorkout();
    todayHtml = todayCard({ title: 'Ramptest', w: todayWorkout, why: { hvorfor: t.session.hvorfor, valgt: t.session.valgt, kilder: t.session.kilder }, sub: `Dagens økt i planen, uke ${t.week.nr}`, notis: tilpassetNotis(t.session) });
  } else if (t) {
    todayWorkout = sessionWorkout(t.session, app.levels);
    todayHtml = todayCard({
      title: todayWorkout.name, w: todayWorkout, sub: `Dagens økt i planen, uke ${t.week.nr}`,
      why: { hvorfor: FAMILIES[t.session.familie].hvorfor, valgt: t.session.valgt, kilder: t.session.kilder },
      notis: tilpassetNotis(t.session),
    });
  } else if (app.plan) {
    todayHtml = `<div class="panel today">
      <img class="hero" src="bilder/hero.webp" srcset="bilder/hero-960.webp 960w, bilder/hero.webp 1600w" sizes="(max-width: 1100px) 100vw, 900px" width="1600" height="900" alt="Rytter i hvit drakt med sonestripe og O Korshaug-logo på ryggen sykler langs en fjordvei i blåtimen, med granskog, et hus med lys i vinduene og snødekte fjell bak.">
      ${borteIDag(today) ? `<div class="title">Borte i dag</div>${tilpassetNotis(borteIDag(today))}` : `<div class="title">Hviledag</div>
      <p class="lead">Ingen økt i planen i dag. Hvile er en del av treningen: det er nå kroppen bygger seg opp.</p>`}
      ${nxt ? `<p class="muted">Neste økt: <b>${esc(nxt.session.tittel)}</b> ${fmtDate(nxt.session.dato)} (${DAGER_KORT[nxt.session.dag].toLowerCase()}).</p>` : ''}
      <div class="btn-row"><a class="btn quiet" href="#/okter">Kjør en økt likevel</a><a class="btn quiet" href="#/plan">Se planen</a></div>
    </div>`;
  } else {
    todayHtml = `<div class="panel today">
      <img class="hero" src="bilder/hero.webp" srcset="bilder/hero-960.webp 960w, bilder/hero.webp 1600w" sizes="(max-width: 1100px) 100vw, 900px" width="1600" height="900" alt="Rytter i hvit drakt med sonestripe og O Korshaug-logo på ryggen sykler langs en fjordvei i blåtimen, med granskog, et hus med lys i vinduene og snødekte fjell bak.">
      <div class="title">Lag en treningsplan</div>
      <p class="lead">Assistenten spør om målet ditt, hvor mye tid du har og hva som gjør en økt gøy. Så lager den en periodeplan med ukeplaner og økter du kan kjøre i ERG, og forklarer hvorfor.</p>
      <div class="btn-row"><a class="btn primary lg" href="#/plan/assistent">Start assistenten</a><a class="btn quiet" href="#/okter">Kjør en enkeltøkt</a></div>
    </div>`;
  }

  const ftpAge = app.profile.ftpDato ? Math.round((Date.now() - app.profile.ftpDato) / 86400000) : null;
  root.innerHTML = `
  <h1 class="visually-hidden">I dag</h1>
  <div class="grid-2">
    <div class="stack">
      ${todayHtml}
      ${weekStrip()}
    </div>
    <aside class="stack">
      <div id="home-fb"></div>
      <div id="home-df"></div>
      ${ukePanel()}
      <section class="panel">
        <div class="panel-head"><h2 class="h-sec">Utstyr</h2></div>
        <div id="home-dev">${deviceRows()}</div>
        ${!navigator.bluetooth ? `<p class="small" style="color:var(--warn)">Denne nettleseren har ikke Web Bluetooth. Åpne appen i Chrome på Macen.</p>` : ''}
      </section>
      <section class="panel">
        <div class="panel-head"><h2 class="h-sec">FTP</h2><a class="small" href="#/innstillinger">Endre</a></div>
        <div class="ftp-big num">${app.profile.ftp}<small>W</small></div>
        <p class="small muted">${({ rampetest: 'Fra ramptest', manuell: 'Skrevet inn', intervals: 'Fra intervals.icu', funn: 'Funnet i en økt' })[app.profile.ftpKilde] || 'Standardverdi, ikke målt'}${ftpAge != null ? ` · ${ftpAge === 0 ? 'i dag' : ftpAge + ' dager siden'}` : ''}${app.profile.vekt ? ` · ${fmtNum(app.profile.ftp / app.profile.vekt, 2)} W/kg` : ''}</p>
        <div class="btn-row" style="margin-top:var(--s4)"><button class="btn sm" id="ramp-btn">${icon('trend-up', { bold: true, size: 16 })}Ta ramptest</button></div>
      </section>
      ${recentRides()}
    </aside>
  </div>`;

  root.querySelector('#start-today')?.addEventListener('click', () => {
    prepareRide(todayWorkout, { planSession: t?.session.id });
  });
  root.querySelector('#ramp-btn').addEventListener('click', () => prepareRide(rampWorkout(), {}));
  root.addEventListener('click', (e) => handleDeviceClick(e, () => { const d = root.querySelector('#home-dev'); if (d) d.innerHTML = deviceRows(); }));
  const onStatus = () => { const d = root.querySelector('#home-dev'); if (d) d.innerHTML = deviceRows(); };
  devices.addEventListener('status', onStatus);
  const timer = setInterval(onStatus, 3000);
  const visDagsform = async () => {
    if (!icu.tilkoblet) return;
    const d = await hentAnalyse();
    const box = root.querySelector('#home-df');
    if (box && d.dagsform) box.innerHTML = dagsformKort(d.dagsform);
  };
  visDagsform();
  window.addEventListener('icu-synk', visDagsform);
  visTilbakemelding(root);
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-folelse]');
    if (!b) return;
    const [id, rpe] = b.dataset.folelse.split('|');
    const for_ = new Set(sisteEndringer().map((x) => x.id + x.kind));
    await lagreFolelse(id, +rpe);
    const nye = (await oppdaterPlan()).filter((x) => !for_.has(x.id + x.kind));
    toast(nye.length ? `Lagret. Planen er tilpasset: ${nye[0].tekst}` : 'Lagret. Planen står som den er.', 'ok', 9000);
    visTilbakemelding(root);
  });
  const omTegn = () => navigate('#/hjem');
  window.addEventListener('plan-endret', omTegn);
  return () => { devices.removeEventListener('status', onStatus); clearInterval(timer); window.removeEventListener('icu-synk', visDagsform); window.removeEventListener('plan-endret', omTegn); };
}

function todayCard({ title, w, why, sub, notis = '' }) {
  return `<section class="panel today" aria-labelledby="today-title">
    <div><h2 class="title" id="today-title">${esc(title)}</h2><p class="muted" style="margin-top:var(--s2)">${esc(sub)}</p></div>
    ${notis}
    ${profileSvg(w, { ftp: app.profile.ftp, width: 1000, height: 150, label: `Profil for ${title}` })}
    ${metricsRow(w)}
    ${w.description ? `<p class="lead">${esc(w.description)}</p>` : ''}
    <div class="btn-row"><button class="btn primary lg" id="start-today">${icon('play', { bold: true })}Start økta</button><a class="btn quiet" href="#/okter">Velg en annen økt</a></div>
    ${whyBlock(why)}
  </section>`;
}

function weekStrip() {
  const mon = mondayOf(isoDate());
  const week = currentWeek(app.plan);
  const today = isoDate();
  if (!week && !app.rides.some((r) => isoDate(new Date(r.startedAt)) >= mon)) return '';
  const cells = [];
  for (let d = 0; d < 7; d++) {
    const date = addDays(mon, d);
    const s = week?.okter.find((x) => x.dato === date && x.type !== 'mal');
    const goal = week?.okter.find((x) => x.dato === date && x.type === 'mal');
    const ridden = app.rides.filter((r) => isoDate(new Date(r.startedAt)) === date);
    const done = s?.status === 'gjort' || (!s && ridden.length);
    let bar = 'transparent';
    let title = '';
    let min = '';
    if (s) {
      const w = s.type === 'okt' ? sessionWorkout(s, app.levels) : null;
      title = w ? w.name : s.tittel;
      min = fmtDuration(s.minutter * 60);
      bar = s.type === 'test' ? 'var(--z5)' : `var(--z${s.slot === 'S3' ? 5 : s.slot === 'S2' ? 3 : 2})`;
    } else if (goal) { title = goal.tittel; bar = 'var(--z4)'; }
    else if (ridden.length) { title = ridden[0].workout.name; bar = 'var(--ink-3)'; }
    cells.push(`<div class="d ${date === today ? 'today' : ''} ${done ? 'done' : ''}">
      <span class="dn">${DAGER_KORT[d]}</span>
      ${done ? `<span class="tick">${icon('check', { size: 16, bold: true, label: 'Gjennomført' })}</span>` : ''}
      <span class="t">${esc(title || (week ? 'Hvile' : ''))}</span>
      <span class="m">${esc(min)}</span>
      <span class="bar" style="background:${bar}"></span>
    </div>`);
  }
  return `<section class="panel"><div class="panel-head"><h2 class="h-sec">Denne uka</h2>${week ? `<a class="small" href="#/plan">Uke ${week.nr} i planen</a>` : ''}</div><div class="week-strip">${cells.join('')}</div></section>`;
}

function recentRides() {
  const list = app.rides.slice(0, 4);
  if (!list.length) return `<section class="panel"><div class="panel-head"><h2 class="h-sec">Siste økter</h2></div><p class="muted small">Ingen økter ennå. Etter hver økt lagres en .fit-fil, og den dukker opp her.</p></section>`;
  return `<section class="panel"><div class="panel-head"><h2 class="h-sec">Siste økter</h2><a class="small" href="#/historikk">Alle</a></div>
    <div class="list">${list.map((r) => `<a class="row" style="grid-template-columns:1fr auto;text-decoration:none" href="#/okt/${r.id}">
      <span><span class="nm">${esc(r.workout.name)}</span><br><span class="sub">${esc(fmtDateTime(r.startedAt))}</span></span>
      <span class="num">${fmtDuration(r.stats?.durationS || 0)}</span></a>`).join('')}</div></section>`;
}

const DF_IKON = { klar: 'check-circle', forsiktig: 'warning', rolig: 'warning-circle' };
function dagsformKort(df) {
  const forste = df.grunner.find((g) => g.minus) || df.grunner[0];
  return `<section class="panel df df-${df.niva} df-mini" aria-labelledby="hdf-t">
    <div class="panel-head"><h2 class="h-sec" id="hdf-t">Dagsform</h2><a class="small" href="#/form">Se form</a></div>
    <div class="df-head">${icon(DF_IKON[df.niva], { size: 28, bold: true })}<div><p class="df-title">${esc(df.tittel)}</p><p class="small" style="color:var(--ink-2);margin-top:var(--s1)">${esc(forste.tekst)}</p></div></div>
  </section>`;
}

function borteIDag(today) {
  for (const w of app.plan?.uker || []) for (const s of w.okter) if (s.dato === today && s.tilpasset?.kind === 'borte') return s;
  return null;
}

const FOLELSE = [[3, 'Lett'], [5, 'Passe'], [7, 'Hard'], [9, 'Svært hard']];

/** Spør hvordan siste økt kjentes: Tråkk-økta (lenke til skjemaet) eller Garmin-aktiviteten (svar her). */
async function visTilbakemelding(root) {
  const box = root.querySelector('#home-fb');
  if (!box) return;
  const grense = Date.now() - 3 * 86400000;
  const r = app.rides.find((x) => !x.simulert);
  if (r && !r.feedback && r.startedAt >= grense) {
    box.innerHTML = `<section class="panel fb-kort" aria-labelledby="hfb-t">
      <h2 class="h-sec" id="hfb-t">Hvordan føltes økta?</h2>
      <p class="small" style="color:var(--ink-2);margin-top:var(--s2)">«${esc(r.workout.name)}» ${esc(fmtDateTime(r.startedAt))}. Svaret justerer nivået og planen de neste dagene.</p>
      <div class="btn-row" style="margin-top:var(--s3)"><a class="btn sm primary" href="#/okt/${r.id}">Svar nå</a></div>
    </section>`;
    return;
  }
  if (!icu.tilkoblet) { box.innerHTML = ''; return; }
  const [d, folelse] = await Promise.all([hentAnalyse(), hentFolelse()]);
  const idag = isoDate();
  const a = [...d.akts].reverse().find((x) => x.kilde !== 'Tråkk' && x.icuId && x.dato >= addDays(idag, -2));
  if (!a || a.rpe != null || folelse[a.icuId]) { box.innerHTML = ''; return; }
  box.innerHTML = `<section class="panel fb-kort" aria-labelledby="hfb-t">
    <h2 class="h-sec" id="hfb-t">Hvordan føltes ${esc(a.navn.toLowerCase())}?</h2>
    <p class="small" style="color:var(--ink-2);margin-top:var(--s2)">${esc(fmtDateTime(a.start))} · ${fmtDuration(a.sek)} fra Garmin. Var den hard, får du en roligere sykkeløkt dagen etter.</p>
    <div class="fb-valg" role="group" aria-label="Hvor hard var den?">${FOLELSE.map(([v, n]) => `<button class="btn sm quiet" data-folelse="${esc(a.icuId)}|${v}">${n}</button>`).join('')}</div>
  </section>`;
}

/** Ukemål, rekke, XP og de siste merkene. */
function ukePanel() {
  const st = merkeStatus({ rides: app.rides, ftpHistory: app.ftpHistory, plan: app.plan, eget: app.settings.ukemaal });
  const andel = Math.min(1, st.uke.min / st.uke.maal);
  const nadd = st.uke.min >= st.uke.maal;
  const siste = st.merker.filter((m) => m.oppnadd).sort((a, b) => b.oppnadd.t - a.oppnadd.t).slice(0, 4);
  return `<section class="panel uke-panel" aria-labelledby="uke-h">
    <div class="panel-head"><h2 class="h-sec" id="uke-h">Uka</h2><a class="small" href="#/historikk">Alle merker</a></div>
    <div class="uke-maal">
      <div class="uke-tall"><b class="num">${fmtDuration(st.uke.min * 60)}</b><span class="muted"> av ${fmtDuration(st.uke.maal * 60)}</span></div>
      <span class="small ${nadd ? 'ok' : 'muted'}">${nadd ? 'Ukemålet er nådd' : st.uke.kilde === 'plan' ? 'Planens økter denne uka' : 'Ditt ukemål'}</span>
    </div>
    <div class="uke-bar${nadd ? ' nadd' : ''}" role="progressbar" aria-label="Ukemål" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(andel * 100)}"><i style="width:${(andel * 100).toFixed(1)}%"></i></div>
    <div class="uke-rad">
      <div><span class="label">Rekke</span><b class="num">${st.rekke}</b><span class="small muted"> ${st.rekke === 1 ? 'uke' : 'uker'} på rad</span></div>
      <div><span class="label">Trinn ${st.trinn.trinn}</span><b class="num">${fmtNum(st.xp)}</b><span class="small muted"> XP</span><span class="xp-bar" aria-hidden="true"><i style="width:${Math.round(st.trinn.andel * 100)}%"></i></span></div>
    </div>
    ${siste.length ? `<div class="merke-rad" aria-label="Siste merker">${siste.map((m) => `<span class="merke-ikon" title="${esc(m.navn)}: ${esc(m.tekst)}">${icon(m.ikon, { size: 18, bold: true })}<span>${esc(m.navn)}</span></span>`).join('')}</div>` : '<p class="small muted" style="margin-top:var(--s3)">Fullfør en økt for å få det første merket.</p>'}
  </section>`;
}
