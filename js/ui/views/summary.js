// Etter økta: nøkkeltall, graf, intervaller, .fit-fil, ramptestresultat og tilbakemelding.
import { icon, esc, citeList } from '../dom.js';
import { app, toast, confirmDialog, navigate } from '../../app.js';
import { rides } from '../../store.js';
import { rideChartSvg, soneFordeling, faktiskSoneTid } from '../chart.js';
import { lapRows } from '../../rideStats.js';
import { analyzeRamp } from '../../workout/ramp.js';
import { OPPLEVELSE, applyFeedback, applyFun } from '../../plan/progress.js';
import { SYSTEM_NAVN } from '../../plan/library.js';
import { zoneOf } from '../../workout/model.js';
import { folderPermission, writeFile, download, pickFolder, folderSupported } from '../../files/folder.js';
import { fmtClock, fmtDateTime, fmtDuration, fmtNum } from '../../util.js';
import { audio } from '../audio.js';
import { oppdaterPlan, sisteEndringer } from '../../plan/dynamisk.js';
import { KIND } from './dynamiskUi.js';
import { ftpAnslag, effektkurve } from '../../kraft.js';
import { status as merkeStatus, nyeMerker } from '../../merker.js';
import { rute as finnRute } from '../../rute/ruter.js';
import { hoydeSvg, km } from '../ruteSvg.js';

/** Anstrengelse (0–10) som følger opplevelsen, til du flytter glidebryteren selv. */
const RPE_FOR = { lett: 3, passe: 5, hard: 7, svaert_hard: 9, klarte_ikke: 10 };

export async function renderSummary(root, { id }) {
  const ride = await rides.get(id);
  if (!ride) { root.innerHTML = `<div class="empty"><h3>Fant ikke økta</h3><a class="btn quiet" href="#/historikk">Til historikken</a></div>`; return; }
  const st = ride.stats;
  const isRamp = ride.workout?.meta?.family === 'ramptest';
  const ramp = isRamp ? analyzeRamp(ride) : null;
  const laps = lapRows(ride).filter((l) => l.role !== 'warmup' || l.dur > 120);
  const prevBest = bestBefore(ride);
  // FTP-funn i akkurat denne økta (bare oppover, se kraft.js).
  const funn = !isRamp && !ride.simulert && st.mmp ? ftpAnslag(effektkurve([{ id: ride.id, dato: '', mmp: st.mmp }])) : null;

  let planEndr = null;
  const draw = (levelInfo = null) => {
    const fb = ride.feedback;
    const prs = Object.entries(st.best || {}).filter(([w, v]) => v && prevBest[w] && v > prevBest[w]);
    root.innerHTML = `
    <div class="plan-top">
      <div>
        <h1 class="h-page">${esc(ride.workout.name)}</h1>
        <p class="lead" style="margin-top:var(--s2)">${esc(fmtDateTime(ride.startedAt))}${ride.early ? ' · avsluttet før tiden' : ''} · FTP ${ride.ftp} W${ride.simulert ? ' · <span class="tag">Simulert</span>' : ''}</p>
      </div>
      <div class="btn-row">${fileButtons(ride)}</div>
    </div>

    ${!fb ? `<section class="panel fb-top" id="fb" style="margin-top:var(--s5)">${feedbackForm(ride)}</section>` : planEndr ? `<section class="panel fb-top fb-svar" id="fb" style="margin-top:var(--s5)">${feedbackDone(fb, levelInfo, planEndr)}</section>` : ''}

    ${ramp ? rampCard(ramp) : ''}

    <div class="stats" style="margin-top:var(--s5);--cols:${ride.compliance != null ? 5 : 3}">
      ${stat('Tid', fmtClock(st.durationS))}
      ${stat('Snitt', st.avgPower, 'W')}
      ${stat('NP', st.np, 'W')}
      ${stat('TSS', fmtNum(st.tss, 0))}
      ${stat('IF', fmtNum(st.if, 2))}
      ${stat('Arbeid', st.kj, 'kJ')}
      ${stat('Snittpuls', st.avgHr || '–', st.avgHr ? 'slag' : '')}
      ${stat('Makspuls', st.maxHr || '–', st.maxHr ? 'slag' : '')}
      ${stat('Kadens', st.avgCad || '–', st.avgCad ? 'rpm' : '')}
      ${ride.compliance != null ? stat('Treff på målet', Math.round(ride.compliance * 100), '%') : ''}
    </div>

    ${ride.rute ? rutePanel(ride) : ''}
    ${belonning(ride, funn)}
    ${prs.length ? `<div class="levelup" style="margin-top:var(--s4)">${icon('trophy', { size: 28, bold: true })}<div><b>Ny rekord!</b> ${prs.map(([w, v]) => `${esc(winName(+w))}: <b class="num">${v} W</b> <span class="muted">(før ${prevBest[w]} W)</span>`).join(' · ')}</div></div>` : ''}

    <section class="panel" style="margin-top:var(--s5)">
      <div class="panel-head"><h2 class="h-sec">Effekt og puls</h2><div class="tid-legend" aria-hidden="true"><span><i class="ln"></i>Effekt</span><span><i class="ln dash"></i>Puls</span><span><i class="ln ftp"></i>FTP</span><span><i class="zones-sw"></i>Mål, farget etter sone</span></div></div>
      ${rideChartSvg(ride)}
      <div class="sum-soner"><h3 class="label">Tid i soner</h3>${soneFordeling(faktiskSoneTid(ride))}</div>
    </section>

    <div class="${fb && !planEndr ? 'grid-2' : ''}" style="margin-top:var(--s5)">
      <section class="panel">
        <div class="panel-head"><h2 class="h-sec">Intervaller</h2></div>
        ${laps.length ? `<table class="laps"><thead><tr><th>Del</th><th>Tid</th><th>Mål</th><th>Snitt</th><th>Treff</th><th>Puls</th><th>Kadens</th></tr></thead><tbody>
          ${laps.map((l) => `<tr><td>${l.frac != null ? `<span class="z" style="background:var(--z${zoneOf(l.frac)})"></span>` : '<span class="z" style="box-shadow:inset 0 0 0 1px var(--line-2)" title="Uten mål"></span>'}${esc(l.label)}</td><td class="num">${fmtClock(l.dur)}</td><td class="num">${l.target ?? 'fri'}</td><td class="num">${l.avg}</td><td class="num">${l.pct != null && (l.role === 'work' || l.role === 'test') ? l.pct + ' %' : '–'}</td><td class="num">${l.hr ?? '–'}</td><td class="num">${l.cad || '–'}</td></tr>`).join('')}
        </tbody></table>${laps.some((l) => l.role === 'work' && l.pct != null) ? '<p class="small muted" style="margin-top:var(--s3)">Treff regnes uten de første sekundene av hvert drag, mens treneren svinger seg inn. Derfor kan treffet være høyere enn snittet mot målet.</p>' : ''}` : '<p class="muted">Ingen intervaller å vise.</p>'}
      </section>
      ${fb && !planEndr ? `<section class="panel" id="fb">${feedbackDone(fb, levelInfo, null)}</section>` : ''}
    </div>`;
  };

  /** Lagre tilbakemeldingen: nivå, gøy-score, økta og den dynamiske planen. */
  const lagreFb = async (fb) => {
    const info = isRamp ? null : applyFeedback(app.levels, ride, fb);
    if (info) await app.saveLevels();
    applyFun(app.funScores, ride.workout.meta?.family, fb.goy);
    await app.saveFun();
    ride.feedback = fb;
    ride.levelChange = info;
    await rides.put(ride);
    await app.refreshRides();
    if (info && info.after > info.before) audio.levelUp();
    // Kjør den dynamiske planen og vis hva svaret endret.
    const for_ = new Set(sisteEndringer().map((x) => x.id + x.kind + x.tekst));
    const etter = await oppdaterPlan().catch(() => []);
    planEndr = app.plan ? etter.filter((x) => !for_.has(x.id + x.kind + x.tekst)) : 'ingen-plan';
    draw(info);
  };
  root.addEventListener('submit', async (e) => {
    if (e.target.id !== 'fb-form') return;
    e.preventDefault();
    const fd = new FormData(e.target);
    const opplevelse = fd.get('opplevelse');
    if (!opplevelse) { e.target.querySelector('.err').textContent = 'Velg hvordan økta kjentes.'; return; }
    await lagreFb({ opplevelse, rpe: +fd.get('rpe'), goy: +fd.get('goy') || null, kommentar: fd.get('kommentar').trim(), t: Date.now() });
    root.querySelector('#fb')?.scrollIntoView({ block: 'nearest' });
  });
  // Anstrengelsen følger opplevelsen til du flytter glidebryteren selv.
  let rpeRort = false;
  root.addEventListener('input', (e) => { if (e.target.name === 'rpe') { rpeRort = true; root.querySelector('#rpe-val').textContent = e.target.value; } });
  root.addEventListener('change', (e) => {
    if (e.target.name !== 'opplevelse' || rpeRort) return;
    const r = root.querySelector('#rpe');
    if (r) { r.value = RPE_FOR[e.target.value] ?? 5; root.querySelector('#rpe-val').textContent = r.value; }
  });
  root.addEventListener('click', async (e) => {
    if (e.target.closest('#dl-fit')) download(ride.fitName, ride.fit);
    if (e.target.closest('#save-fit')) {
      try {
        if (!app.folder) app.folder = await pickFolder();
        app.folderPerm = await folderPermission(app.folder, true);
        if (app.folderPerm !== 'granted') { toast('Fikk ikke tilgang til mappa.', 'warn'); return; }
        await writeFile(app.folder, ride.fitName, ride.fit);
        ride.fileSaved = true; await rides.put(ride); await app.refreshRides();
        toast(`Lagret ${ride.fitName}`); draw(ride.levelChange);
      } catch (err) { if (err.name !== 'AbortError') toast(err.message, 'bad'); }
    }
    const g = e.target.closest('[data-goy]');
    if (g && ride.feedback && ride.feedback.goy == null) {
      const goy = +g.dataset.goy;
      applyFun(app.funScores, ride.workout.meta?.family, goy);
      await app.saveFun();
      ride.feedback = { ...ride.feedback, goy };
      await rides.put(ride);
      await app.refreshRides();
      draw(ride.levelChange);
      return;
    }
    const fb = e.target.closest('[data-bruk-ftp]');
    if (fb) {
      await app.setFtp(+fb.dataset.brukFtp, 'funn');
      toast(`FTP er satt til ${fb.dataset.brukFtp} W. Øktene regner watt fra den nye verdien.`);
      draw(ride.levelChange);
    }
    if (e.target.closest('#accept-ftp')) {
      await app.setFtp(ramp.ftp, 'rampetest');
      toast(`FTP er satt til ${ramp.ftp} W. Alle økter bruker den nye verdien.`);
      draw(ride.levelChange);
    }
    if (e.target.closest('#del-ride')) {
      if (await confirmDialog({ title: 'Slette økta?', body: 'Økta fjernes fra appen. En .fit-fil som er lagret i mappa, blir ikke slettet.', ok: 'Slett', danger: true })) {
        await rides.del(ride.id); await app.refreshRides(); navigate('#/historikk');
      }
    }
  });
  // Svarte du på sykkelen («Hvordan føltes økta?» på TV-en), lagres svaret med en gang.
  if (!ride.feedback && ride.hurtigFolelse && !isRamp && OPPLEVELSE.some((o) => o.id === ride.hurtigFolelse)) {
    draw(ride.levelChange);
    await lagreFb({ opplevelse: ride.hurtigFolelse, rpe: RPE_FOR[ride.hurtigFolelse] ?? 5, goy: null, kommentar: '', t: Date.now(), fraSykkel: true });
    return;
  }
  draw(ride.levelChange);
}

/** Ruta: distanse, høydemeter, tid mot rekorden og stigningene. */
function rutePanel(ride) {
  const r = ride.rute;
  const def = finnRute(r.id);
  const pr = r.pr || { rute: null, segmenter: {} };
  const snitt = r.tid ? (r.dist / r.tid) * 3.6 : 0;
  const prTekst = !r.fullfort ? `Avsluttet etter ${km(r.dist)} av ${km(r.lengde)} km. Rekorden teller bare når du kommer i mål.`
    : pr.rute?.forrige == null ? 'Første tur på ruta. Tida er rekorden og spøkelset ditt neste gang.'
      : pr.rute.ny ? `Ny rekord, ${fmtClock(pr.rute.forrige - r.tid)} raskere enn ${fmtClock(pr.rute.forrige)}.`
        : `${fmtClock(r.tid - pr.rute.forrige)} bak rekorden på ${fmtClock(pr.rute.forrige)}.`;
  return `<section class="panel rute-sum" style="margin-top:var(--s5)" aria-labelledby="rute-h">
    <div class="panel-head"><h2 class="h-sec" id="rute-h">${icon('path', { size: 18, bold: true })}${esc(r.navn)}</h2>${r.fullfort && pr.rute?.ny && pr.rute.forrige != null ? `<span class="tag mal">${icon('trophy', { size: 14, bold: true })}Ny rekord</span>` : ''}</div>
    ${def ? `<div class="sum-h">${hoydeSvg(def, { width: 1000, height: 90, cls: 'hoyde' }).svg}</div>` : ''}
    <div class="stats" style="--cols:4">
      ${stat('Distanse', km(r.dist), 'km')}
      ${stat('Høydemeter', r.hm, 'm')}
      ${stat('Snittfart', fmtNum(snitt, 1), 'km/t')}
      ${stat('Tid i bevegelse', fmtClock(r.tid))}
    </div>
    <p class="prose" style="margin-top:var(--s4)">${esc(prTekst)}</p>
    ${r.segmenter?.length ? `<table class="laps" style="margin-top:var(--s4)"><thead><tr><th>Stigning</th><th>Tid</th><th>Rekord før</th><th></th></tr></thead><tbody>
      ${r.segmenter.map((sg) => { const p = pr.segmenter[sg.id] || {}; return `<tr><td>${esc(sg.navn)}</td><td class="num">${fmtClock(sg.tid)}</td><td class="num">${p.forrige != null ? fmtClock(p.forrige) : '–'}</td><td>${p.ny && p.forrige != null ? `<span class="tag sm mal">Rekord</span>` : p.forrige == null ? '<span class="small muted">Første gang</span>' : ''}</td></tr>`; }).join('')}
    </tbody></table>` : ''}
    <p class="small muted" style="margin-top:var(--s3)">Treneren fikk ${Math.round((r.vanskelighet ?? 0.5) * 100)} % av stigningen. Farten er regnet fra watt, vekt og luftmotstand.</p>
  </section>`;
}

/** Merker, XP og FTP-funn fra denne økta. */
function belonning(ride, funn) {
  if (ride.simulert) return '';
  const st = merkeStatus({ rides: app.rides, ftpHistory: app.ftpHistory, plan: app.plan, eget: app.settings.ukemaal });
  const nye = nyeMerker(st, ride.id);
  const xp = Math.round((ride.stats?.durationS || 0) / 60) * 10 + (ride.planSession ? 50 : 0) + nye.length * 100;
  const visFunn = funn && funn.ftp >= app.profile.ftp * 1.03;
  return `<div class="reward" style="margin-top:var(--s4)">
    <div class="xp"><span class="label">Økta ga</span><b class="num">+${fmtNum(xp)} XP</b><span class="small muted">Trinn ${st.trinn.trinn} · ${fmtNum(st.trinn.inn)} av ${fmtNum(st.trinn.behov)}</span><span class="xp-bar" aria-hidden="true"><i style="width:${Math.round(st.trinn.andel * 100)}%"></i></span></div>
    ${nye.map((m) => `<div class="merke ny">${icon(m.ikon, { size: 22, bold: true })}<div><span class="label">Nytt merke</span><b>${esc(m.navn)}</b><span class="small muted">${esc(m.tekst)}</span></div></div>`).join('')}
    ${visFunn ? `<div class="merke funn">${icon('trend-up', { size: 22, bold: true })}<div><span class="label">FTP funnet</span><b class="num">${funn.ftp} W</b><span class="small muted">${esc(funn.metode)} (${funn.grunnlag.w} W). Tråkk bruker ${app.profile.ftp} W.</span><button class="btn sm" data-bruk-ftp="${funn.ftp}" style="margin-top:var(--s2)">Bruk ${funn.ftp} W</button></div></div>` : ''}
  </div>`;
}

function stat(label, v, unit = '') {
  return `<div class="stat"><span class="label">${esc(label)}</span><span class="v num">${esc(v)}${unit ? `<small>${esc(unit)}</small>` : ''}</span></div>`;
}

function winName(w) { return { 5: '5 sekunder', 60: '1 minutt', 300: '5 minutter', 1200: '20 minutter' }[w]; }

function bestBefore(ride) {
  const out = {};
  for (const r of app.rides) {
    if (r.id === ride.id || r.startedAt >= ride.startedAt) continue;
    for (const [w, v] of Object.entries(r.stats?.best || {})) if (v && (!out[w] || v > out[w])) out[w] = v;
  }
  return out;
}

function fileButtons(ride) {
  const saved = ride.fileSaved;
  if (!ride.fit) {
    return `<span class="small muted">${saved ? 'Fila ligger i lagringsmappa.' : 'Importert fra sikkerhetskopi uten .fit-fil.'}</span>
    <button class="btn sm danger" id="del-ride" aria-label="Slett økta">${icon('trash', { size: 16 })}</button>`;
  }
  return `${saved ? `<span class="small" style="color:var(--ok);display:inline-flex;gap:6px;align-items:center">${icon('check-circle', { size: 18 })}Lagret i «${esc(app.folder?.name || 'mappa')}»</span>` : folderSupported() ? `<button class="btn sm" id="save-fit">${icon('folder-simple', { size: 16 })}Lagre .fit i mappa</button>` : ''}
    <button class="btn sm quiet" id="dl-fit">${icon('download-simple', { size: 16 })}Last ned .fit</button>
    <button class="btn sm danger" id="del-ride" aria-label="Slett økta">${icon('trash', { size: 16 })}</button>`;
}

function rampCard(r) {
  if (!r.ok) return `<section class="panel" style="margin-top:var(--s5)"><h2 class="h-sec">Ramptest</h2><p class="prose">${esc(r.reason)}</p></section>`;
  const same = r.ftp === app.profile.ftp;
  return `<section class="panel" style="margin-top:var(--s5)">
    <div class="panel-head"><h2 class="h-sec">Forslag til ny FTP</h2></div>
    <div class="inline-fields" style="gap:var(--s6)">
      <div class="metric"><span class="label">Ny FTP</span><span class="ftp-big num">${r.ftp}<small>W</small></span></div>
      <div class="metric"><span class="label">Beste minutt</span><span class="v num">${r.best60}<small>W</small></span></div>
      <div class="metric"><span class="label">Nå</span><span class="v num">${app.profile.ftp}<small>W</small></span></div>
    </div>
    <p class="prose" style="margin-top:var(--s4)">Forslaget er 75 % av det beste minuttet ditt i testen. Det er samme regel som Zwift og TrainerRoad bruker, men det er en tommelfingerregel: har du mye kort, hard kapasitet, kan den overvurdere FTP-en, og omvendt. Kjennes terskeldragene for harde de neste ukene, senk FTP-en litt i innstillingene.</p>
    ${citeList(['mackey2021'])}
    <div class="btn-row" style="margin-top:var(--s4)">${same ? '<span class="muted">Dette er allerede FTP-en din.</span>' : `<button class="btn primary" id="accept-ftp">Bruk ${r.ftp} W som FTP</button>`}<a class="btn quiet" href="#/innstillinger">Skriv inn selv</a></div>
  </section>`;
}

function feedbackForm(ride) {
  return `<form id="fb-form" class="stack">
    <h2 class="h-sec">Hvordan føltes økta?</h2>
    <p class="prose small">Svaret justerer nivået for denne økttypen og planen de neste dagene. Kjentes den tung, blir neste harde økt lettere. Gøy-scoren styrer hvilke økttyper planen velger.</p>
    <fieldset class="fb-group"><legend>Opplevelse</legend>
      <div class="choices">${OPPLEVELSE.map((o) => `<label class="choice big"><input type="radio" name="opplevelse" value="${o.id}"><span>${esc(o.navn)}<small>${esc(o.tekst)}</small></span></label>`).join('')}</div>
    </fieldset>
    <div class="field"><label for="rpe">Anstrengelse for hele økta (0–10)</label>
      <div class="range-wrap"><input type="range" id="rpe" name="rpe" min="0" max="10" step="1" value="5"><span class="range-val num" id="rpe-val">5</span></div>
      <span class="help">0 er hvile, 10 er det hardeste du kan tenke deg. Ganget med minutter gir det belastningen for økta.</span>
      ${citeList(['foster2001'])}
    </div>
    <fieldset class="fb-group"><legend>Hvor gøy var økta?</legend>
      <div class="choices">${[1, 2, 3, 4, 5].map((n) => `<label class="choice"><input type="radio" name="goy" value="${n}"><span>${n}${n === 1 ? ' · kjedelig' : n === 5 ? ' · veldig gøy' : ''}</span></label>`).join('')}</div>
    </fieldset>
    <div class="field"><label for="kommentar">Kommentar <span class="muted">(valgfritt)</span></label><textarea class="input" id="kommentar" name="kommentar" placeholder="Søvn, form, utstyr, noe som skjedde"></textarea></div>
    <p class="err" role="alert"></p>
    <div><button class="btn primary" type="submit">Lagre tilbakemelding</button></div>
  </form>`;
}

function feedbackDone(fb, info, planEndr) {
  const o = OPPLEVELSE.find((x) => x.id === fb.opplevelse);
  const plan = planEndr == null ? '' : planEndr === 'ingen-plan' ? '<div class="fb-plan"><span class="label">Planen</span><p class="small muted">Du har ingen plan ennå. Svaret lagres og brukes når assistenten lager en.</p></div>' : `<div class="fb-plan"><span class="label">Planen</span>${planEndr.length
    ? `<ul>${planEndr.slice(0, 4).map((e) => `<li>${icon(KIND[e.kind]?.ikon || 'gauge', { size: 16, bold: true })}<span>${esc(e.tekst)}</span></li>`).join('')}</ul><a class="small" href="#/plan">Se planen</a>`
    : '<p class="small muted">Planen står som den er. Neste økt av samme type får det nye nivået.</p>'}</div>`;
  return `<div class="stack">
    <h2 class="h-sec">${planEndr ? 'Takk! Dette endret seg' : 'Tilbakemelding'}</h2>
    <p class="prose">${esc(o?.navn || '')} · anstrengelse ${fb.rpe}/10${fb.fraSykkel ? ' (anslått fra svaret på sykkelen)' : ''}${fb.goy ? ` · gøy ${fb.goy}/5` : ''}</p>
    ${fb.goy == null ? `<div class="fb-goy" role="group" aria-labelledby="fb-goy-h"><span class="label" id="fb-goy-h">Hvor gøy var økta?</span><div class="choices">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="btn sm quiet" data-goy="${n}">${n}${n === 1 ? ' · kjedelig' : n === 5 ? ' · veldig gøy' : ''}</button>`).join('')}</div><span class="small muted">Gøy-scoren styrer hvilke økttyper planen velger.</span></div>` : ''}
    ${fb.kommentar ? `<p class="prose small">«${esc(fb.kommentar)}»</p>` : ''}
    ${info ? `<div class="levelup">${icon(info.after > info.before ? 'trend-up' : 'gauge', { size: 28, bold: true })}<div><span class="label">${esc(SYSTEM_NAVN[info.system])}</span><br><span class="from num">${fmtNum(info.before, 1)}</span> → <span class="to num">${fmtNum(info.after, 1)}</span></div></div>
    <p class="small muted">${info.after > info.before ? 'Neste økt av denne typen blir litt hardere.' : info.after < info.before ? 'Neste økt av denne typen blir litt lettere.' : 'Nivået står stille til neste økt.'} ${esc(info.note || '')}</p>` : ''}
    ${plan}
  </div>`;
}
