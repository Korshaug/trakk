// Effektkurve, FTP-funn og nivåer per energisystem (Form-siden).
import { icon, esc, citeList } from '../dom.js';
import { app } from '../../app.js';
import { effektkurve, kritiskEffekt, VARIGHETER, VARIGHET_NAVN } from '../../kraft.js';
import { SYSTEMS } from '../../plan/progress.js';
import { SYSTEM_NAVN } from '../../plan/library.js';
import { fmtDate, fmtNum, addDays } from '../../util.js';

const W = 1000;
const H = 200;
const LX0 = Math.log(5);
const LX1 = Math.log(3600);
const xOf = (d) => ((Math.log(d) - LX0) / (LX1 - LX0)) * W;
const AKSE = [5, 30, 60, 300, 1200, 3600];
const FLIS = [5, 60, 300, 1200];

function perioder(d) {
  return {
    na: effektkurve(d.kraft, { fra: addDays(d.idag, -89), til: d.idag }),
    for: effektkurve(d.kraft, { fra: addDays(d.idag, -179), til: addDays(d.idag, -90) }),
  };
}

const wkg = (w) => (app.profile.vekt && w ? `${fmtNum(w / app.profile.vekt, 1)} W/kg` : '');

export function kraftPanel(d) {
  const { na, for: foer } = perioder(d);
  const harNa = Object.keys(na).length > 0;
  const harFor = Object.keys(foer).length > 0;
  const cp = kritiskEffekt(na);
  return `<section class="panel" aria-labelledby="kraft-h">
    <div class="panel-head"><h2 class="h-sec" id="kraft-h">Effektkurve</h2><span class="small muted">Øktene i Tråkk</span></div>
    <div class="stats" style="--cols:4">${FLIS.map((s) => `<div class="stat"><span class="label">${VARIGHET_NAVN[s]}</span><span class="v num">${na[s] ? `${na[s].w}<small> W</small>` : '–'}</span><span class="small muted num">${na[s] ? esc(wkg(na[s].w) || fmtDate(na[s].dato)) : 'Ingen data'}</span></div>`).join('')}</div>
    ${harNa ? `<div class="fchart kraft" id="kraft-chart" style="height:${H}px">${kurveSvg(na, harFor ? foer : null, cp)}</div>
    <div class="tid-legend small" style="margin-top:var(--s6)"><span><i class="sw ln"></i>Siste 90 dager</span>${harFor ? '<span><i class="sw ln dash"></i>90 dagene før</span>' : ''}${cp ? '<span><i class="sw ln dot"></i>Kritisk effekt</span>' : ''}</div>` : '<p class="prose small muted" style="margin-top:var(--s4)">Ingen økter med watt de siste 90 dagene.</p>'}
    ${cp ? `<p class="prose small" style="margin-top:var(--s4)">Kritisk effekt er <b class="num">${cp.cp} W</b> og W′ <b class="num">${fmtNum(cp.wPrime / 1000, 1)} kJ</b>, regnet fra de beste innsatsene på 3–20 minutter. Over kritisk effekt tømmes reserven (W′), under den kan du holde lenge.</p>` : ''}
    <p class="prose small" style="margin-top:var(--s4)">Den beste snitteffekten din for hver varighet. I ERG følger treneren målet, så kurven viser bare ekte toppverdier der du har kjørt fritt: i ramptesten, på maks-drag og på rutene.</p>
    ${citeList(['coggan', 'monod1965', 'jones2010'])}
  </section>`;
}

function kurveSvg(na, foer, cp) {
  const topp = Math.max(...Object.values(na).map((x) => x.w), ...(foer ? Object.values(foer).map((x) => x.w) : [0]));
  const step = topp > 800 ? 200 : 100;
  const max = Math.max(step, Math.ceil((topp * 1.08) / step) * step);
  const y = (w) => H - (w / max) * H;
  const linje = (best, cls) => {
    const pts = VARIGHETER.filter((v) => best[v]).map((v) => `${xOf(v).toFixed(1)},${y(best[v].w).toFixed(1)}`);
    return pts.length > 1 ? `<polyline points="${pts.join(' ')}" class="${cls}" vector-effect="non-scaling-stroke"/>` : '';
  };
  const ticks = [];
  for (let v = step; v < max; v += step) ticks.push(v);
  const grid = ticks.map((t) => `<line class="grid" x1="0" x2="${W}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" vector-effect="non-scaling-stroke"/>`).join('');
  const ylab = ticks.map((t) => `<span class="yl num" style="top:${((y(t) / H) * 100).toFixed(2)}%">${t}</span>`).join('');
  const xlab = AKSE.map((a, i) => `<span class="xl${i === 0 ? ' forst' : i === AKSE.length - 1 ? ' sist' : ''}" style="left:${(xOf(a) / 10).toFixed(2)}%">${VARIGHET_NAVN[a]}</span>`).join('');
  const cpLinje = cp ? `<line class="ln-cp" x1="${xOf(180).toFixed(1)}" x2="${W}" y1="${y(cp.cp).toFixed(1)}" y2="${y(cp.cp).toFixed(1)}" vector-effect="non-scaling-stroke"/>` : '';
  const aria = `Effektkurve siste 90 dager: ${FLIS.filter((s) => na[s]).map((s) => `${VARIGHET_NAVN[s]} ${na[s].w} watt`).join(', ')}.`;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(aria)}">${grid}${cpLinje}${foer ? linje(foer, 'ln-atl') : ''}${linje(na, 'ln-ctl')}</svg>${ylab}${xlab}
    <div class="xh" hidden></div><div class="dot" data-k="na" hidden></div>${foer ? '<div class="dot hollow" data-k="for" hidden></div>' : ''}<div class="ctip" hidden></div>`;
}

export function wireKraft(root, d) {
  const box = root.querySelector('#kraft-chart');
  if (!box) return;
  const { na, for: foer } = perioder(d);
  const tip = box.querySelector('.ctip');
  const varigheter = VARIGHETER.filter((v) => na[v] || foer[v]);
  const topp = Math.max(...Object.values(na).map((x) => x.w), ...Object.values(foer).map((x) => x.w), 0);
  const step = topp > 800 ? 200 : 100;
  const ymax = Math.max(step, Math.ceil((topp * 1.08) / step) * step);
  const navn = (id) => d.kraft.find((r) => r.id === id)?.navn || '';
  box.addEventListener('pointermove', (e) => {
    const r = box.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * W;
    const v = varigheter.reduce((b, x) => (Math.abs(xOf(x) - f) < Math.abs(xOf(b) - f) ? x : b), varigheter[0]);
    const left = (xOf(v) / W) * 100;
    const xh = box.querySelector('.xh');
    xh.hidden = false;
    xh.style.left = left + '%';
    for (const dot of box.querySelectorAll('.dot')) {
      const b = dot.dataset.k === 'na' ? na[v] : foer[v];
      dot.hidden = !b;
      if (b) { dot.style.left = left + '%'; dot.style.top = (100 - (b.w / ymax) * 100) + '%'; }
    }
    tip.innerHTML = `<b>${VARIGHET_NAVN[v]}</b><br>${na[v] ? `<span class="num">${na[v].w} W</span>${app.profile.vekt ? ` <span class="muted num">· ${esc(wkg(na[v].w))}</span>` : ''}<br><span class="small muted">${esc(navn(na[v].id))}, ${esc(fmtDate(na[v].dato))}</span>` : '<span class="muted">Ingen data siste 90 dager</span>'}${foer[v] ? `<br><span class="small muted num">Før: ${foer[v].w} W</span>` : ''}`;
    tip.hidden = false;
    tip.style.left = left > 60 ? '' : `calc(${left}% + 14px)`;
    tip.style.right = left > 60 ? `calc(${100 - left}% + 14px)` : '';
  });
  box.addEventListener('pointerleave', () => {
    for (const el of box.querySelectorAll('.xh, .dot')) el.hidden = true;
    tip.hidden = true;
  });
}

export function ftpFunnPanel(d) {
  const f = d.ftpFunn;
  if (!f) return '';
  const r = d.kraft.find((x) => x.id === f.grunnlag.id);
  return `<section class="panel ftp-funn" aria-labelledby="funn-h">
    <div class="panel-head"><h2 class="h-sec" id="funn-h">${icon('trend-up', { size: 18, bold: true })}Ny FTP funnet</h2></div>
    <p class="prose">Beste ${VARIGHET_NAVN[f.varighet]} er <b class="num">${f.grunnlag.w} W</b>${r ? ` («${esc(r.navn)}», ${esc(fmtDate(f.grunnlag.dato))})` : ''}. Med ${esc(f.metode)} tilsvarer det en FTP på <b class="num">${f.ftp} W</b>, ${Math.round(f.diff * 100)} % over de ${app.profile.ftp} W Tråkk bruker nå.</p>
    <div class="btn-row" style="margin-top:var(--s3)"><button class="btn sm primary" data-bruk-ftp="${f.ftp}" data-kilde="funn">Bruk ${f.ftp} W</button><a class="btn sm quiet" href="#/hjem">Ta en ramptest i stedet</a></div>
    <p class="small muted" style="margin-top:var(--s3)">Anslaget forutsetter at du tok i alt du hadde. Tråkk foreslår bare høyere FTP på denne måten: en ERG-økt følger målet og kan ikke vise at FTP-en er for høy.</p>
    ${citeList(['coggan'])}
  </section>`;
}

const SYS_SONE = { utholdenhet: 2, tempo: 3, sweetspot: 3, terskel: 4, vo2: 5, anaerob: 6, sprint: 7 };

export function nivaaPanel() {
  const hist = app.levelHistory;
  const grense = Date.now() - 28 * 86400000;
  const gammel = [...hist].reverse().find((h) => h.t <= grense) || hist[0] || null;
  return `<section class="panel" aria-labelledby="niva-h">
    <div class="panel-head"><h2 class="h-sec" id="niva-h">Nivåer</h2><span class="small muted">1–10 per energisystem</span></div>
    <div class="niva-list">${SYSTEMS.map((s) => {
      const v = app.levels[s] ?? 3;
      const d = gammel ? v - (gammel.levels[s] ?? v) : 0;
      return `<div class="niva-row"><span class="nm">${esc(SYSTEM_NAVN[s] || s)}</span>
        <span class="niva-bar" aria-hidden="true"><i style="width:${(v / 10) * 100}%;--c:var(--z${SYS_SONE[s]})"></i></span>
        <b class="num">${fmtNum(v, 1)}</b><span class="small num ${d > 0.05 ? 'opp' : d < -0.05 ? 'ned' : 'muted'}">${Math.abs(d) < 0.05 ? '±0' : (d > 0 ? '+' : '−') + fmtNum(Math.abs(d), 1)}</span></div>`;
    }).join('')}</div>
    <p class="small muted" style="margin-top:var(--s4)">Endring siste fire uker. Nivået går opp når økter føles håndterbare og ned når de blir for tunge. Planen bruker nivåene til å velge hvor harde øktene blir.</p>
  </section>`;
}
