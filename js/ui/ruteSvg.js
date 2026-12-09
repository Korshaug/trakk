// Høydeprofil for en rute: flate under kurven, stigningene markert.
import { esc } from './dom.js';

/** SVG-streng. Returnerer også skalaene, så økt-skjermen kan plassere rytteren og spøkelset. */
export function hoydeSvg(def, { width = 1000, height = 120, cls = 'hoyde', label = true, pad = 0.12 } = {}) {
  const span = Math.max(30, def.maksAlt - def.minAlt);
  const lo = def.minAlt - span * pad;
  const hi = def.maksAlt + span * pad;
  const x = (d) => (d / def.lengde) * width;
  const y = (a) => height - ((a - lo) / (hi - lo)) * height;
  const n = def.alt.length;
  const steg = Math.max(1, Math.floor(n / 500));
  const pts = [];
  for (let i = 0; i < n; i += steg) pts.push(`${x(i * 10).toFixed(1)},${y(def.alt[i]).toFixed(1)}`);
  pts.push(`${width},${y(def.alt[n - 1]).toFixed(1)}`);
  const area = `M0,${height} L${pts.join(' L')} L${width},${height}Z`;
  const linje = `M${pts.join(' L')}`;
  const sg = def.stigninger.map((s) => `<rect class="h-sg" x="${x(s.fra).toFixed(1)}" y="0" width="${(x(s.til) - x(s.fra)).toFixed(1)}" height="${height}"/>`).join('');
  const aria = `Høydeprofil for ${def.navn}: ${(def.lengde / 1000).toFixed(1).replace('.', ',')} km og ${def.hm} høydemeter${def.stigninger.length ? `, stigninger: ${def.stigninger.map((s) => s.navn).join(', ')}` : ''}.`;
  const svg = `<svg class="${cls}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"${label ? ` role="img" aria-label="${esc(aria)}"` : ' aria-hidden="true"'}>${sg}<path class="h-area" d="${area}"/><path class="h-ln" d="${linje}" vector-effect="non-scaling-stroke"/></svg>`;
  return { svg, x, y, area, width, height };
}

export const km = (m, dec = 1) => (m / 1000).toFixed(dec).replace('.', ',');
