// Form: fitness, form og helse fra Garmin (via intervals.icu) sammen med øktene i Tråkk.
import { icon, esc, citeList } from '../dom.js';
import { app, toast } from '../../app.js';
import { icu } from '../../garmin/icu.js';
import { hentAnalyse, glemAnalyse } from '../../garmin/data.js';
import { KATEGORIER, typeNavn } from '../../garmin/analyse.js';
import { MODELL, todaysSession } from '../../plan/engine.js';
import { buildWorkout } from '../../plan/library.js';
import { prepareRide } from '../../ride.js';
import { icuOppsett, icuHendelser } from './icuPanel.js';
import { fmtDate, fmtNum, fmtDuration, fmtDateTime, addDays, daysBetween, weekday, DAGER } from '../../util.js';
import { prognose, prognoseNokkel } from '../../plan/prognose.js';
import { kraftPanel, wireKraft, ftpFunnPanel, nivaaPanel } from './kraftUi.js';

const MND = ['jan.', 'feb.', 'mars', 'apr.', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'];
const VIS_DAGER = 120;

export function renderForm(root) {
  let alive = true;
  let d = null;

  const draw = async () => {
    d = await hentAnalyse();
    if (!alive) return;
    const kurve = d.kurve.slice(-VIS_DAGER);
    const prog = prognose({ kurve: d.kurve, plan: app.plan, levels: app.levels, ftp: app.profile.ftp, akts: d.akts, idag: d.idag, dager: 21 });
    const harTrening = d.akts.length > 0;
    root.innerHTML = `
    <div class="plan-top">
      <div>
        <h1 class="h-page">Form</h1>
        <p class="lead" style="margin-top:var(--s2)">${icu.tilkoblet ? 'Fitness, form og helse fra Garmin, sammen med øktene du kjører i Tråkk.' : 'Koble til Garmin for å se fotball, løping, søvn, HRV og hvilepuls sammen med sykkeløktene.'}</p>
      </div>
      ${icu.tilkoblet ? `<div class="sync-box"><button class="btn sm quiet" id="icu-synk">${icon('arrow-clockwise', { size: 16 })}Hent nå</button><span class="small muted">${esc(synkTekst())}</span></div>` : ''}
    </div>
    ${!icu.tilkoblet ? `<section class="panel" style="margin-top:var(--s5)" aria-labelledby="icu-h">
      <div class="panel-head"><h2 class="h-sec" id="icu-h">Hent data fra Garmin</h2></div>
      <p class="prose" style="max-width:68ch">Garmin Connect deler ikke data direkte med nettsider, men intervals.icu henter alt fra Garmin og lar Tråkk lese det. Da teller fotball, løping og sykkelturer ute med i formen din, og helsedata som HRV, hvilepuls og søvn gir råd om dagsformen.</p>
      ${icuOppsett()}
    </section>` : ''}
    ${!harTrening && !icu.tilkoblet ? '' : `<div class="grid-2" style="margin-top:var(--s5)">
      <div class="stack">
        ${dagsformPanel(d)}
        ${harTrening ? fitnessPanel(kurve, prog) : !icu.tilkoblet ? '' : `<section class="panel"><div class="empty"><h3>Ingen trening ennå</h3><p class="prose">intervals.icu har ikke sendt noen aktiviteter. Sjekk at Garmin Connect er koblet til der, og trykk «Hent nå».</p></div></section>`}
        ${d.kraft.length ? kraftPanel(d) : ''}
        ${harTrening ? volumPanel(d) : ''}
        ${harTrening ? fordelingPanel(d) : ''}
      </div>
      <aside class="stack">
        ${ftpFunnPanel(d)}
        ${helsePanel(d)}
        ${eftpPanel(d)}
        ${nivaaPanel()}
        ${harTrening ? aktivitetPanel(d) : ''}
      </aside>
    </div>`}`;
    if (d.kraft.length) wireKraft(root, d);
    if (harTrening) {
      wireFitness(root, prog.length ? [...kurve, ...prog.slice(1)] : kurve);
      wireVolum(root, d);
    }
    wireSparks(root, d);
  };

  icuHendelser(root, () => { glemAnalyse(); draw(); });
  root.addEventListener('click', async (e) => {
    const ftpB = e.target.closest('[data-bruk-ftp]');
    if (ftpB) {
      await app.setFtp(+ftpB.dataset.brukFtp, ftpB.dataset.kilde || 'intervals');
      toast(`FTP er satt til ${ftpB.dataset.brukFtp} W. Øktene regner watt fra den nye verdien.`);
      glemAnalyse();
      draw();
      return;
    }
    const sw = e.target.closest('#df-rolig');
    if (sw) {
      const t = todaysSession(app.plan);
      const min = Math.max(45, Math.min(90, t?.session.minutter || 60));
      const w = buildWorkout('utholdenhet', Math.min(app.levels.utholdenhet || 3, 4), min);
      prepareRide(w, { planSession: t?.session.id });
    }
  });
  const onSynk = () => draw();
  window.addEventListener('icu-synk', onSynk);
  draw();
  return () => { alive = false; window.removeEventListener('icu-synk', onSynk); };
}

function synkTekst() {
  const s = icu.cfg.sistSynk;
  if (!s) return 'Ikke hentet ennå';
  const min = Math.round((Date.now() - Date.parse(s)) / 60000);
  if (min < 1) return 'Hentet nå nettopp';
  if (min < 60) return `Hentet for ${min} min siden`;
  return `Hentet ${fmtDateTime(Date.parse(s))}`;
}

// ---------- dagsform ----------

const DF_IKON = { klar: 'check-circle', forsiktig: 'warning', rolig: 'warning-circle' };

function dagsformPanel(d) {
  const df = d.dagsform;
  if (!df) return '';
  const t = todaysSession(app.plan, d.idag);
  const hard = t && t.session.type === 'okt' && (t.session.slot === 'S2' || t.session.slot === 'S3');
  return `<section class="panel df df-${df.niva}" aria-labelledby="df-t">
    <div class="panel-head"><h2 class="h-sec" id="df-t">Dagsform</h2><span class="small muted">${esc(fmtDate(d.idag))}</span></div>
    <div class="df-head">${icon(DF_IKON[df.niva], { size: 40, bold: true })}<div><p class="df-title">${esc(df.tittel)}</p><p class="lead">${esc(df.raad)}</p></div></div>
    <ul class="df-list">${df.grunner.map((g) => `<li class="${g.minus ? 'minus' : 'pluss'}">${icon(g.minus ? 'warning' : 'check', { size: 18, bold: true, label: g.minus ? 'Tegn på lite restitusjon' : 'I orden' })}<span>${esc(g.tekst)}</span></li>`).join('')}</ul>
    ${df.niva !== 'klar' && hard ? `<div class="btn-row" style="margin-top:var(--s4)"><button class="btn" id="df-rolig">${icon('play', { bold: true, size: 18 })}Kjør en rolig tur i stedet</button><span class="small muted">Dagens økt i planen blir merket som gjort med den rolige turen.</span></div>` : ''}
    <div style="margin-top:var(--s4)">${citeList(df.kilder)}</div>
    <p class="small muted" style="margin-top:var(--s2)">Rådet er veiledende og bygger på dine egne normalverdier. Er du syk, gjelder ikke dette: da hviler du.</p>
  </section>`;
}

// ---------- fitness og form ----------

function formOrd(tsb) {
  if (tsb > 15) return 'uthvilt';
  if (tsb > 5) return 'frisk';
  if (tsb >= -10) return 'nøytral';
  if (tsb >= -30) return 'bygger form';
  return 'høy belastning';
}

const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '±') + fmtNum(Math.abs(v));

function prognoseTekst(prog) {
  const n = prognoseNokkel(prog, app.plan);
  if (!n) return '';
  const dag = (p) => `${DAGER[weekday(p.dato)].toLowerCase()} ${fmtDate(p.dato)}`;
  const deler = [{ dato: n.lav.dato, t: `laveste form ${dag(n.lav)} (${sign(Math.round(n.lav.tsb))})` }];
  if (n.sondag && n.sondag.dato !== n.lav.dato) deler.push({ dato: n.sondag.dato, t: `${dag(n.sondag)} (${sign(Math.round(n.sondag.tsb))})` });
  if (n.mal && n.mal.dato !== n.lav.dato) deler.push({ dato: n.mal.dato, t: `måldagen (${sign(Math.round(n.mal.tsb))})` });
  deler.sort((a, b) => a.dato.localeCompare(b.dato));
  const varsel = n.lav.tsb < -30 ? ' Planen letter de harde øktene automatisk hvis formen faktisk havner under −30.' : '';
  return `<p class="prog-txt"><span class="label">Prognose</span>Følger du planen, går fitness ${sign(Math.round(n.slutt.ctl - n.start.ctl))} de neste tre ukene. Form: ${deler.map((x) => x.t).join(', ')}.${varsel}</p>`;
}

function fitnessPanel(kurve, prog = []) {
  if (!kurve.length) return '';
  const na = kurve[kurve.length - 1];
  const uke = kurve[Math.max(0, kurve.length - 8)];
  const tbl = kurve.filter((_, i) => (kurve.length - 1 - i) % 7 === 0);
  const alle = prog.length ? [...kurve, ...prog.slice(1)] : kurve;
  return `<section class="panel" aria-labelledby="fit-h">
    <div class="panel-head"><h2 class="h-sec" id="fit-h">Fitness og form</h2><span class="small muted">Siste ${VIS_DAGER} dager · all trening</span></div>
    <div class="stats" style="--cols:3">
      <div class="stat"><span class="label"><i class="sw ln"></i>Fitness</span><span class="v num">${fmtNum(na.ctl)}</span><span class="small muted num">${sign(Math.round(na.ctl - uke.ctl))} siste uke</span></div>
      <div class="stat"><span class="label"><i class="sw ln dash"></i>Tretthet</span><span class="v num">${fmtNum(na.atl)}</span><span class="small muted num">${sign(Math.round(na.atl - uke.atl))} siste uke</span></div>
      <div class="stat"><span class="label"><i class="sw area"></i>Form</span><span class="v num">${sign(Math.round(na.tsb))}</span><span class="small muted">${esc(formOrd(na.tsb))}</span></div>
    </div>
    <div class="fchart" id="fit-chart" style="height:210px">${linjeSvg(alle, 'fit', kurve.length)}</div>
    <div class="fchart tsb" id="tsb-chart" style="height:120px">${linjeSvg(alle, 'tsb', kurve.length)}</div>
    ${prog.length ? prognoseTekst(prog) : ''}
    <p class="prose small" style="margin-top:var(--s5)">Fitness er et glidende snitt av treningsbelastningen de siste seks ukene, tretthet av den siste uka. Form er fitness minus tretthet: negativ mens du bygger, positiv når du er uthvilt. Belastningen regnes fra watt der det finnes, ellers fra puls.${prog.length ? ' Prognosen bruker de planlagte øktene med nivåene dine og den faste andre treningen din (snittet fra Garmin de siste fire ukene).' : ''}</p>
    ${citeList(['clarke2013', 'coggan'])}
    <details class="tbl"><summary>Vis tallene</summary>
      <table class="laps"><thead><tr><th>Dato</th><th>Fitness</th><th>Tretthet</th><th>Form</th></tr></thead>
      <tbody>${tbl.map((p) => `<tr><td>${esc(fmtDate(p.dato))}</td><td class="num">${fmtNum(p.ctl)}</td><td class="num">${fmtNum(p.atl)}</td><td class="num">${sign(Math.round(p.tsb))}</td></tr>`).join('')}</tbody></table>
    </details>
  </section>`;
}

const niceMax = (v, step) => Math.max(step, Math.ceil(v / step) * step);

function skala(kurve, kind) {
  if (kind === 'fit') {
    const top = Math.max(...kurve.map((p) => Math.max(p.ctl, p.atl)));
    const step = top > 120 ? 40 : top > 60 ? 20 : 10;
    const max = niceMax(top * 1.08, step);
    const ticks = [];
    for (let v = step; v <= max; v += step) ticks.push(v);
    return { min: 0, max, ticks };
  }
  const lo = Math.min(-40, Math.floor(Math.min(...kurve.map((p) => p.tsb)) / 10) * 10 - 5);
  const hi = Math.max(25, Math.ceil(Math.max(...kurve.map((p) => p.tsb)) / 10) * 10 + 5);
  return { min: lo, max: hi, ticks: [-30, 0] };
}

function linjeSvg(kurve, kind, nHist = kurve.length) {
  const W = 1000, H = kind === 'fit' ? 210 : 120;
  const n = kurve.length;
  const hist = kurve.slice(0, nHist);
  const fram = nHist < n ? kurve.slice(nHist - 1) : [];
  const { min, max, ticks } = skala(kurve, kind);
  const x = (i) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const y = (v) => H - ((v - min) / (max - min)) * H;
  const path = (key, rekke = hist, off = 0) => rekke.map((p, i) => `${i ? 'L' : 'M'}${x(i + off).toFixed(1)},${y(p[key]).toFixed(1)}`).join('');
  const framPath = (key, cls) => (fram.length ? `<path d="${path(key, fram, nHist - 1)}" class="${cls} prog" vector-effect="non-scaling-stroke"/>` : '');
  const xi = x(nHist - 1);
  const band = fram.length ? `<rect x="${xi.toFixed(1)}" y="0" width="${(W - xi).toFixed(1)}" height="${H}" class="prog-band"/><line x1="${xi.toFixed(1)}" x2="${xi.toFixed(1)}" y1="0" y2="${H}" class="idag" vector-effect="non-scaling-stroke"/>` : '';
  const pct = (v) => ((y(v) / H) * 100).toFixed(2);
  const grid = ticks.map((t) => `<line class="${t === 0 ? 'zero' : 'grid'}" x1="0" x2="${W}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" vector-effect="non-scaling-stroke"/>`).join('');
  const ylab = ticks.map((t) => `<span class="yl num" style="top:${pct(t)}%">${t > 0 && kind === 'tsb' ? '+' : ''}${t === 0 || kind === 'fit' ? t : '−' + Math.abs(t)}</span>`).join('');
  let body;
  let ends = '';
  let xl = '';
  if (kind === 'fit') {
    body = `${band}<path d="${path('ctl')}" class="ln-ctl" vector-effect="non-scaling-stroke"/><path d="${path('atl')}" class="ln-atl" vector-effect="non-scaling-stroke"/>${framPath('ctl', 'ln-ctl')}${framPath('atl', 'ln-atl')}`;
    if (fram.length) xl += `<span class="prog-l" style="left:${(xi / 10).toFixed(2)}%">Prognose</span>`;
    const a = kurve[n - 1];
    let yc = +pct(a.ctl), ya = +pct(a.atl);
    if (Math.abs(yc - ya) < 12) { if (yc < ya) { yc -= 6; ya += 6; } else { yc += 6; ya -= 6; } }
    ends = `<span class="el" style="top:${yc}%">Fitness</span><span class="el muted" style="top:${ya}%">Tretthet</span>`;
  } else {
    const z = y(0).toFixed(1);
    const area = `M0,${z}` + hist.map((p, i) => `L${x(i).toFixed(1)},${y(p.tsb).toFixed(1)}`).join('') + `L${xi.toFixed(1)},${z}Z`;
    const riskTop = y(-30);
    body = `<rect x="0" y="${riskTop.toFixed(1)}" width="${W}" height="${(H - riskTop).toFixed(1)}" class="risk"/>${band}<path d="${area}" class="ar-tsb"/><path d="${path('tsb')}" class="ln-tsb" vector-effect="non-scaling-stroke"/>${framPath('tsb', 'ln-tsb')}`;
    ends = `<span class="band-l small" style="top:${pct(-30)}%">Høy belastning</span>`;
    // Månedene under den nederste grafen (felles tidsakse for begge).
    kurve.forEach((p, i) => { if (p.dato.endsWith('-01') && i > 2 && i < n - 4) xl += `<span class="xl" style="left:${(x(i) / 10).toFixed(2)}%">${MND[+p.dato.slice(5, 7) - 1]}</span>`; });
  }
  const na = hist[nHist - 1];
  const progTxt = fram.length ? ` Prognose de neste ${fram.length - 1} dagene med planen: ${kind === 'fit' ? `fitness ${Math.round(kurve[n - 1].ctl)}` : `form ${Math.round(kurve[n - 1].tsb)}`}.` : '';
  const aria = kind === 'fit'
    ? `Fitness og tretthet de siste ${nHist} dagene. Fitness er nå ${Math.round(na.ctl)}, tretthet ${Math.round(na.atl)}.${progTxt}`
    : `Form de siste ${nHist} dagene. Nå ${Math.round(na.tsb)}.${progTxt}`;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(aria)}">${grid}${body}</svg>${ylab}${ends}${xl}
    <div class="xh" hidden></div>${kind === 'fit' ? '<div class="dot" data-k="ctl" hidden></div><div class="dot hollow" data-k="atl" hidden></div>' : '<div class="dot" data-k="tsb" hidden></div>'}
    ${kind === 'fit' ? '<div class="ctip" hidden></div>' : ''}`;
}

function wireFitness(root, kurve) {
  const fit = root.querySelector('#fit-chart');
  const tsb = root.querySelector('#tsb-chart');
  if (!fit || !tsb) return;
  const n = kurve.length;
  const sF = skala(kurve, 'fit');
  const sT = skala(kurve, 'tsb');
  const tip = fit.querySelector('.ctip');
  const show = (i) => {
    const p = kurve[i];
    const left = n <= 1 ? 0 : (i / (n - 1)) * 100;
    for (const [box, s] of [[fit, sF], [tsb, sT]]) {
      const xh = box.querySelector('.xh');
      xh.hidden = false;
      xh.style.left = left + '%';
      for (const dot of box.querySelectorAll('.dot')) {
        dot.hidden = false;
        dot.style.left = left + '%';
        dot.style.top = (100 - ((p[dot.dataset.k] - s.min) / (s.max - s.min)) * 100) + '%';
      }
    }
    tip.innerHTML = `<b>${esc(fmtDate(p.dato, true))}</b>${p.prognose ? ' <span class="muted">· prognose</span>' : ''}<br><span class="num">Fitness ${fmtNum(p.ctl)} · tretthet ${fmtNum(p.atl)}</span><br><span class="num">Form ${sign(Math.round(p.tsb))} · belastning ${fmtNum(p.last)}</span>`;
    tip.hidden = false;
    tip.style.left = left > 60 ? '' : `calc(${left}% + 14px)`;
    tip.style.right = left > 60 ? `calc(${100 - left}% + 14px)` : '';
  };
  const hide = () => { for (const el of root.querySelectorAll('#fit-chart .xh, #fit-chart .dot, #tsb-chart .xh, #tsb-chart .dot, #fit-chart .ctip')) el.hidden = true; };
  for (const box of [fit, tsb]) {
    box.addEventListener('pointermove', (e) => {
      const r = box.getBoundingClientRect();
      const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      show(Math.round(f * (n - 1)));
    });
    box.addEventListener('pointerleave', hide);
  }
}

// ---------- ukevolum ----------

function volumGrupper(uker) {
  const sum = {};
  for (const u of uker) for (const [k, s] of Object.entries(u.sek)) sum[k] = (sum[k] || 0) + s;
  const andre = KATEGORIER.filter((k) => k.id !== 'sykkel' && sum[k.id] > 0).sort((a, b) => sum[b.id] - sum[a.id]);
  const grupper = [{ id: 'sykkel', navn: 'Sykkel', ids: ['sykkel'], cls: 'g1' }];
  if (andre[0]) grupper.push({ id: andre[0].id, navn: andre[0].navn, ids: [andre[0].id], cls: 'g2' });
  if (andre.length > 1) grupper.push({ id: 'rest', navn: andre.length === 2 ? andre[1].navn : 'Annet', ids: andre.slice(1).map((k) => k.id), cls: 'g3' });
  return grupper;
}

function volumPanel(d) {
  const uker = d.uker;
  const grupper = volumGrupper(uker);
  const maxH = Math.max(...uker.map((u) => u.totalSek / 3600));
  if (maxH <= 0) return '';
  const step = maxH > 16 ? 5 : maxH > 6 ? 2 : 1;
  const top = niceMax(maxH * 1.08, step);
  const W = 1000, H = 180, gap = 6;
  const bw = (W - gap * (uker.length - 1)) / uker.length;
  const y = (h) => H - (h / top) * H;
  const bars = uker.map((u, i) => {
    const x = i * (bw + gap);
    let acc = 0;
    const segs = grupper.map((g) => {
      const h = g.ids.reduce((s, id) => s + (u.sek[id] || 0), 0) / 3600;
      if (h <= 0) return '';
      const y1 = y(acc + h), y0 = y(acc);
      acc += h;
      const hh = Math.max(0.5, y0 - y1 - 2);
      return `<rect x="${x.toFixed(1)}" y="${(y1 + 2).toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" class="${g.cls}"/>`;
    }).join('');
    return `<g data-uke="${i}"><rect x="${(x - gap / 2).toFixed(1)}" y="0" width="${(bw + gap).toFixed(1)}" height="${H}" fill="transparent"/>${segs}</g>`;
  }).join('');
  const ticks = [];
  for (let v = step; v <= top; v += step) ticks.push(v);
  const grid = ticks.map((t) => `<line class="grid" x1="0" x2="${W}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" vector-effect="non-scaling-stroke"/>`).join('');
  const ylab = ticks.map((t) => `<span class="yl num" style="top:${((y(t) / H) * 100).toFixed(2)}%">${t} t</span>`).join('');
  const xl = uker.map((u, i) => (i % 4 === 3 || i === uker.length - 1) && i !== uker.length - 2 ? `<span class="xl" style="left:${(((i * (bw + gap)) + bw / 2) / 10).toFixed(2)}%">${i === uker.length - 1 ? 'Denne uka' : 'u. ' + ukeNr(u.uke)}</span>` : '').join('');
  const siste4 = uker.slice(-5, -1);
  const snitt = siste4.reduce((s, u) => s + u.totalSek, 0) / Math.max(1, siste4.length);
  return `<section class="panel" aria-labelledby="vol-h">
    <div class="panel-head"><h2 class="h-sec" id="vol-h">Timer per uke</h2>
      <div class="tid-legend">${grupper.map((g) => `<span><i class="sw ${g.cls}"></i>${esc(g.navn)}</span>`).join('')}</div></div>
    <p class="small muted">Snitt de fire siste hele ukene: <b class="num" style="color:var(--ink)">${fmtDuration(snitt)}</b></p>
    <div class="fchart vchart" id="vol-chart" style="height:180px"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Timer trening per uke de siste ${uker.length} ukene, fordelt på idrett.">${grid}${bars}</svg>${ylab}${xl}<div class="ctip" hidden></div></div>
    <details class="tbl" style="margin-top:var(--s6)"><summary>Vis tallene</summary>
      <table class="laps"><thead><tr><th>Uke</th>${grupper.map((g) => `<th>${esc(g.navn)}</th>`).join('')}<th>Belastning</th></tr></thead>
      <tbody>${uker.map((u) => `<tr><td>u. ${ukeNr(u.uke)}</td>${grupper.map((g) => `<td class="num">${fmtDuration(g.ids.reduce((s, id) => s + (u.sek[id] || 0), 0))}</td>`).join('')}<td class="num">${fmtNum(u.last)}</td></tr>`).join('')}</tbody></table>
    </details>
  </section>`;
}

function wireVolum(root, d) {
  const box = root.querySelector('#vol-chart');
  if (!box) return;
  const tip = box.querySelector('.ctip');
  box.addEventListener('pointermove', (e) => {
    const g = e.target.closest('[data-uke]');
    if (!g) { tip.hidden = true; return; }
    const u = d.uker[+g.dataset.uke];
    const linjer = KATEGORIER.filter((k) => u.sek[k.id] > 0).map((k) => `${esc(k.navn)} ${fmtDuration(u.sek[k.id])}`);
    tip.innerHTML = `<b>Uke ${ukeNr(u.uke)}</b> · ${esc(fmtDate(u.uke))}<br><span class="num">${fmtDuration(u.totalSek)} · ${u.okter} ${u.okter === 1 ? 'økt' : 'økter'} · belastning ${fmtNum(u.last)}</span>${linjer.length ? `<br><span class="num muted">${linjer.join(' · ')}</span>` : ''}`;
    tip.hidden = false;
    const r = box.getBoundingClientRect();
    const left = ((e.clientX - r.left) / r.width) * 100;
    tip.style.left = left > 60 ? '' : `calc(${left}% + 14px)`;
    tip.style.right = left > 60 ? `calc(${100 - left}% + 14px)` : '';
  });
  box.addEventListener('pointerleave', () => { tip.hidden = true; });
}

function ukeNr(iso) {
  const [y, m, dd] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, dd));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y0) / 86400000 + 1) / 7);
}

// ---------- intensitetsfordeling ----------

function fordelingPanel(d) {
  const { alle, sykkel } = d.fordeling;
  if (!alle.andeler) return '';
  const plan = app.plan?.fordeling;
  const rad = (navn, a, note = '') => `<div class="dist-row"><span class="nm">${esc(navn)}${note ? `<br><span class="sub">${esc(note)}</span>` : ''}</span>
    <div class="tid-bar" role="img" aria-label="${esc(navn)}: ${a.map((x) => Math.round(x * 100)).join(', ')} prosent"><span style="width:${a[0] * 100}%;background:var(--z2)"></span><span style="width:2px"></span><span style="width:${a[1] * 100}%;background:var(--z4)"></span><span style="width:2px"></span><span style="width:${a[2] * 100}%;background:var(--z6)"></span></div>
    <span class="num small">${a.map((x) => Math.round(x * 100)).join(' / ')} %</span></div>`;
  let kommentar = '';
  if (plan && sykkel.andeler) {
    const diff = sykkel.andeler.map((x, i) => x - plan.andeler[i]);
    const i = diff.reduce((b, v, k) => (Math.abs(v) > Math.abs(diff[b]) ? k : b), 0);
    const navn = ['rolig', 'mellom tersklene', 'over terskel'][i];
    if (Math.abs(diff[i]) >= 0.1) kommentar = `Sykkeltreningen har ${Math.round(Math.abs(diff[i]) * 100)} prosentpoeng ${diff[i] > 0 ? 'mer' : 'mindre'} tid ${navn} enn planen sikter på.${i === 1 && diff[i] > 0 ? ' Rolige økter som blir for harde, er den vanligste grunnen.' : ''}`;
    else kommentar = 'Sykkeltreningen ligger nær fordelingen planen sikter på.';
  }
  return `<section class="panel" aria-labelledby="dist-h">
    <div class="panel-head"><h2 class="h-sec" id="dist-h">Intensitet siste fire uker</h2>
      <div class="tid-legend"><span><i style="background:var(--z2)"></i>Rolig</span><span><i style="background:var(--z4)"></i>Tempo til terskel</span><span><i style="background:var(--z6)"></i>Over terskel</span></div></div>
    <div class="stack-sm">
      ${plan ? rad(`Planen: ${MODELL[plan.modell]?.navn || plan.navn}`, plan.andeler) : ''}
      ${sykkel.andeler ? rad('Sykkel', sykkel.andeler, `${sykkel.n} ${sykkel.n === 1 ? 'økt' : 'økter'}`) : ''}
      ${rad('All trening', alle.andeler, `${alle.n} ${alle.n === 1 ? 'økt' : 'økter'}`)}
    </div>
    ${kommentar ? `<p class="prose" style="margin-top:var(--s4)">${esc(kommentar)}</p>` : ''}
    <p class="small muted" style="margin-top:var(--s2)">Tid i sone fra watt der det finnes, ellers fra puls. Rolig er sone 1–2, tempo til terskel sone 3–4 og over terskel sone 5 og høyere.</p>
    ${citeList(['seiler2006', 'seiler2010'])}
  </section>`;
}

// ---------- helse ----------

const HELSE_REKKE = ['hrv', 'restingHR', 'sleepSecs', 'weight', 'vo2max', 'steps'];

function status(t) {
  if (t.key === 'hrv' && t.status) return t.status === 'lav' ? ['warn', 'warning', 'Under normalen'] : ['ok', 'check', t.status === 'hoy' ? 'Over normalen' : 'Normalt'];
  if (t.key === 'restingHR' && t.status) return t.status === 'hoy' ? ['warn', 'warning', 'Over normalen'] : ['ok', 'check', 'Normalt'];
  if (t.key === 'sleepSecs' && t.snitt7 != null) return t.snitt7 < 7 ? ['warn', 'warning', 'Under 7 timer'] : ['ok', 'check', 'Nok søvn'];
  return null;
}

function helseTile(t) {
  const des = t.des || 0;
  const visSnitt = ['hrv', 'restingHR', 'sleepSecs'].includes(t.key) && t.snitt7 != null;
  const v = visSnitt ? t.snitt7 : t.siste.v;
  const sub = visSnitt
    ? `7-dagers snitt${t.normal ? ` · normalt ${fmtNum(t.normal.lav, des)}–${fmtNum(t.normal.hoy, des)}` : ''}`
    : `Siste måling ${fmtDate(t.siste.dato)}`;
  const st = status(t);
  return `<div class="htile">
    <span class="label">${esc(t.navn)}</span>
    <span class="v num">${fmtNum(v, des)}<small>${esc(t.enhet)}</small></span>
    <span class="sub">${esc(sub)}</span>
    ${st ? `<span class="chip-st ${st[0]}">${icon(st[1], { size: 14, bold: true })}${esc(st[2])}</span>` : ''}
    ${t.serie.length > 2 ? spark(t) : ''}
  </div>`;
}

function spark(t) {
  const W = 300, H = 44;
  const pts = t.serie;
  const vals = pts.flatMap((p) => [p.v, p.snitt7]).concat(t.normal ? [t.normal.lav, t.normal.hoy] : []);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.12 || 1;
  lo -= pad; hi += pad;
  const t0 = Date.parse(pts[0].dato), t1 = Date.parse(pts[pts.length - 1].dato);
  const x = (p) => (t1 === t0 ? 0 : ((Date.parse(p.dato) - t0) / (t1 - t0)) * W);
  const y = (v) => H - ((v - lo) / (hi - lo)) * H;
  const line = (k) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p).toFixed(1)},${y(p[k]).toFixed(1)}`).join('');
  const band = t.normal ? `<rect x="0" y="${y(t.normal.hoy).toFixed(1)}" width="${W}" height="${(y(t.normal.lav) - y(t.normal.hoy)).toFixed(1)}" class="band"/>` : '';
  return `<div class="spark-wrap" data-spark="${t.key}"><svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(t.navn)} de siste ${daysBetween(pts[0].dato, pts[pts.length - 1].dato) + 1} dagene">${band}<path d="${line('v')}" class="sp-day" vector-effect="non-scaling-stroke"/><path d="${line('snitt7')}" class="sp-avg" vector-effect="non-scaling-stroke"/></svg><div class="ctip" hidden></div></div>`;
}

function wireSparks(root, d) {
  for (const box of root.querySelectorAll('[data-spark]')) {
    const t = d.helsemaal[box.dataset.spark];
    const tip = box.querySelector('.ctip');
    const pts = t.serie;
    const t0 = Date.parse(pts[0].dato), t1 = Date.parse(pts[pts.length - 1].dato);
    box.addEventListener('pointermove', (e) => {
      const r = box.getBoundingClientRect();
      const f = (e.clientX - r.left) / r.width;
      const target = t0 + f * (t1 - t0);
      const p = pts.reduce((b, q) => (Math.abs(Date.parse(q.dato) - target) < Math.abs(Date.parse(b.dato) - target) ? q : b), pts[0]);
      tip.innerHTML = `<b>${esc(fmtDate(p.dato))}</b><br><span class="num">${fmtNum(p.v, t.des)} ${esc(t.enhet)} · snitt ${fmtNum(p.snitt7, t.des)}</span>`;
      tip.hidden = false;
      tip.style.left = f > 0.5 ? '' : '0';
      tip.style.right = f > 0.5 ? '0' : '';
    });
    box.addEventListener('pointerleave', () => { tip.hidden = true; });
  }
}

function helsePanel(d) {
  const tiles = HELSE_REKKE.map((k) => d.helsemaal[k]).filter(Boolean);
  if (!tiles.length) return icu.tilkoblet ? `<section class="panel"><div class="panel-head"><h2 class="h-sec">Helse</h2></div><p class="prose small">Ingen helsedata fra Garmin ennå. Slå på at wellness skal hentes fra Garmin Connect i intervals.icu (Settings → Connections), og trykk «Hent nå».</p></section>` : '';
  return `<section class="panel" aria-labelledby="helse-h">
    <div class="panel-head"><h2 class="h-sec" id="helse-h">Helse</h2><span class="small muted">Fra Garmin</span></div>
    <div class="htiles">${tiles.map(helseTile).join('')}</div>
    <p class="small muted" style="margin-top:var(--s3)">Normalområdet er snittet ditt fra de 60 dagene før siste uke, pluss og minus et halvt standardavvik. For HRV regnes det på ln(rMSSD). Det tynne båndet i grafene er normalområdet nå.</p>
    ${citeList(['plews2013', 'buchheit2014', 'watson2015'])}
  </section>`;
}

// ---------- FTP-anslag ----------

function eftpPanel(d) {
  const e = d.eftp;
  if (!e) return '';
  const pct = Math.round(e.diff * 100);
  return `<section class="panel" aria-labelledby="eftp-h">
    <div class="panel-head"><h2 class="h-sec" id="eftp-h">FTP-anslag</h2></div>
    <p class="prose">intervals.icu anslår FTP-en din til <b class="num">${e.eftp} W</b> ut fra økta ${esc(fmtDate(e.dato))}. Tråkk bruker ${app.profile.ftp} W, ${pct > 0 ? `${pct} % lavere` : `${Math.abs(pct)} % høyere`}.</p>
    <div class="btn-row" style="margin-top:var(--s3)"><button class="btn sm" data-bruk-ftp="${e.eftp}">Bruk ${e.eftp} W</button></div>
    <p class="small muted" style="margin-top:var(--s3)">eFTP er regnet ut fra de beste innsatsene dine, ikke fra en test. En ramptest gir et sikrere tall.</p>
  </section>`;
}

// ---------- siste aktiviteter ----------

function aktivitetPanel(d) {
  const list = d.akts.slice(-10).reverse();
  return `<section class="panel" aria-labelledby="akt-h">
    <div class="panel-head"><h2 class="h-sec" id="akt-h">Siste aktiviteter</h2>${icu.tilkoblet ? '<span class="small muted">Tråkk og Garmin</span>' : ''}</div>
    <div class="list">${list.map((a) => {
      const href = a.rideId ? `#/okt/${a.rideId}` : a.icuId ? `https://intervals.icu/activities/${encodeURIComponent(a.icuId)}` : null;
      const ext = !a.rideId && href;
      const inner = `<span><span class="nm">${esc(a.navn)}</span><br><span class="sub">${esc(typeNavn(a.type))} · ${esc(fmtDate(a.dato))} · ${esc(a.kilde)}</span></span>
        <span class="num" style="text-align:right">${fmtDuration(a.sek)}<br><span class="sub">${a.last ? `Belastning ${fmtNum(a.last)}` : a.puls ? `Puls ${a.puls}` : ''}</span></span>`;
      return href ? `<a class="row" style="grid-template-columns:1fr auto;text-decoration:none" href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${inner}</a>` : `<div class="row" style="grid-template-columns:1fr auto;cursor:default">${inner}</div>`;
    }).join('')}</div>
  </section>`;
}

export { synkTekst };
