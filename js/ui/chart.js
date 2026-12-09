// Øktprofil og grafer som SVG, farget etter effektsone.
import { zoneOf, stepFracAt, totalDuration, ZONES } from '../workout/model.js';

export const zoneVar = (z) => `var(--z${z})`;

/** Profil: ett rektangel (eller trapes for ramper) per steg, farget etter sone. */
export function profileSvg(w, { ftp = 250, width = 1000, height = 160, maxFrac = null, showFtp = true, cls = 'profile', label = null } = {}) {
  const total = totalDuration(w) || 1;
  let top = 0;
  for (const s of w.steps) {
    const a = stepFracAt(s, 0, ftp) ?? (s.type === 'max' ? 1.5 : 0.6);
    const b = stepFracAt(s, s.dur, ftp) ?? a;
    top = Math.max(top, a, b);
  }
  const ymax = maxFrac || Math.max(1.25, top * 1.08);
  const y = (f) => height - (f / ymax) * height;
  let x = 0;
  const parts = [];
  for (const s of w.steps) {
    const x0 = (x / total) * width;
    const x1 = ((x + s.dur) / total) * width;
    x += s.dur;
    if (s.type === 'free' || s.type === 'max') {
      const f = s.type === 'max' ? Math.min(ymax, 1.6) : 0.6;
      parts.push(`<rect x="${x0.toFixed(1)}" y="${y(f).toFixed(1)}" width="${Math.max(0.6, x1 - x0).toFixed(1)}" height="${(height - y(f)).toFixed(1)}" fill="${s.type === 'max' ? zoneVar(7) : zoneVar(1)}" opacity="0.55"/>`);
      continue;
    }
    const a = stepFracAt(s, 0, ftp);
    const b = stepFracAt(s, s.dur, ftp);
    const z = zoneOf((a + b) / 2);
    if (s.type === 'ramp' && Math.abs(a - b) > 0.01) {
      parts.push(`<polygon points="${x0.toFixed(1)},${height} ${x0.toFixed(1)},${y(a).toFixed(1)} ${x1.toFixed(1)},${y(b).toFixed(1)} ${x1.toFixed(1)},${height}" fill="${zoneVar(z)}"/>`);
    } else {
      parts.push(`<rect x="${x0.toFixed(1)}" y="${y(a).toFixed(1)}" width="${Math.max(0.6, x1 - x0 - 0.4).toFixed(1)}" height="${(height - y(a)).toFixed(1)}" fill="${zoneVar(z)}"/>`);
    }
  }
  const ftpLine = showFtp ? `<line class="ftp-line" x1="0" x2="${width}" y1="${y(1).toFixed(1)}" y2="${y(1).toFixed(1)}"/>` : '';
  const aria = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg class="${cls}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" ${aria}>${parts.join('')}${ftpLine}</svg>`;
}

/** Graf etter økta: mål (sonefarget profil), faktisk effekt og puls. */
export function rideChartSvg(ride, { width = 1000, height = 220 } = {}) {
  const s = ride.samples;
  if (!s.length) return '';
  const n = s.length;
  const maxP = Math.max(ride.ftp * 1.3, ...s.map((x) => x.power || 0), ...s.map((x) => x.target || 0)) * 1.05;
  const y = (p) => height - (p / maxP) * height;
  const dx = width / Math.max(1, n - 1);
  // Mål som sonefargede søyler (slå sammen like naboer)
  const bars = [];
  let i = 0;
  while (i < n) {
    const t = s[i].target;
    let j = i;
    while (j + 1 < n && s[j + 1].target === t) j++;
    if (t != null) {
      const z = zoneOf(t / ride.ftp);
      bars.push(`<rect x="${(i * dx).toFixed(1)}" y="${y(t).toFixed(1)}" width="${Math.max(0.5, (j - i + 1) * dx).toFixed(1)}" height="${(height - y(t)).toFixed(1)}" fill="${zoneVar(z)}" opacity="0.32"/>`);
    }
    i = j + 1;
  }
  // Effekt (3 s glatting) og puls
  const step = Math.max(1, Math.floor(n / 1400));
  const pw = [];
  const hr = [];
  const maxHr = Math.max(190, ...s.map((x) => x.hr || 0));
  for (let k = 0; k < n; k += step) {
    const a = Math.max(0, k - 1);
    const b = Math.min(n - 1, k + 1);
    const p = (s[a].power + s[k].power + s[b].power) / 3;
    pw.push(`${(k * dx).toFixed(1)},${y(p).toFixed(1)}`);
    if (s[k].hr > 0) hr.push(`${(k * dx).toFixed(1)},${(height - (s[k].hr / maxHr) * height).toFixed(1)}`);
  }
  return `<svg class="profile" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Effekt og puls gjennom økta">
    ${bars.join('')}
    <line class="ftp-line" x1="0" x2="${width}" y1="${y(ride.ftp).toFixed(1)}" y2="${y(ride.ftp).toFixed(1)}"/>
    ${hr.length ? `<polyline points="${hr.join(' ')}" fill="none" stroke="var(--ink-3)" stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>` : ''}
    <polyline points="${pw.join(' ')}" fill="none" stroke="var(--ink)" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
  </svg>`;
}

/** Planlagt tid i hver sone (sekunder, Z1–Z7) for en økt. Frie steg telles ikke; maks-steg er Z7. */
export function planlagtSoneTid(w, ftp) {
  const sek = [0, 0, 0, 0, 0, 0, 0];
  for (const s of w.steps) {
    if (s.type === 'free') continue;
    if (s.type === 'max') { sek[6] += s.dur; continue; }
    if (s.type !== 'ramp') { sek[zoneOf(stepFracAt(s, 0, ftp)) - 1] += s.dur; continue; }
    for (let t = 0; t < s.dur; t++) sek[zoneOf(stepFracAt(s, t + 0.5, ftp)) - 1] += 1;
  }
  return sek;
}

/** Faktisk tid i hver sone (sekunder, Z1–Z7) fra målepunktene i en økt. */
export function faktiskSoneTid(ride) {
  const sek = [0, 0, 0, 0, 0, 0, 0];
  for (const x of ride.samples || []) sek[zoneOf((x.power || 0) / ride.ftp) - 1] += 1;
  return sek;
}

const kortTid = (s) => (s < 60 ? `${s} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} t ${Math.round((s % 3600) / 60)} min`);

/** Fordeling av tid i soner: én flat stolpe delt i sonefarger, med andel og tid per sone under. */
export function soneFordeling(sek) {
  const sum = sek.reduce((a, b) => a + b, 0);
  if (!sum) return '';
  const rader = ZONES.map((z, i) => ({ z, s: sek[i], pct: Math.round((sek[i] / sum) * 100) })).filter((r) => r.s > 0);
  const aria = rader.map((r) => `sone ${r.z.n} ${r.z.navn.toLowerCase()} ${r.pct} prosent`).join(', ');
  return `<div class="sonefordeling">
    <div class="sf-bar" role="img" aria-label="Tid i soner: ${aria}">${rader.map((r) => `<i style="flex-grow:${r.s};background:var(--z${r.z.n})"></i>`).join('')}</div>
    <ul class="sf-leg">${rader.map((r) => `<li><i style="background:var(--z${r.z.n})" aria-hidden="true"></i><span>Z${r.z.n} ${r.z.navn}</span><b class="num">${r.pct} %</b><span class="num muted">${kortTid(r.s)}</span></li>`).join('')}</ul>
  </div>`;
}
