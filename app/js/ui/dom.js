// Små DOM-hjelpere.
import { icon } from './icons.js';
import { SOURCES } from '../plan/sources.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Lag elementer fra en HTML-streng (første element). */
export function frag(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content;
}

export { icon };

/** Kildehenvisninger som knapper; klikk viser hele referansen. */
export function citeList(ids = []) {
  const uniq = [...new Set(ids)].filter((id) => SOURCES[id]);
  if (!uniq.length) return '';
  return `<div class="cites"><span class="cite">Kilder:</span>${uniq
    .map((id) => `<button type="button" class="cite-btn" data-cite="${id}">${esc(SOURCES[id].kort)}</button>`)
    .join('')}</div>`;
}

/** Felles håndtering av klikk på kilder (én dialog for hele appen). */
export function initCites(dialog) {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cite]');
    if (!b) return;
    const s = SOURCES[b.dataset.cite];
    if (!s) return;
    dialog.innerHTML = `
      <form method="dialog">
        <div class="dlg-body">
          <span class="label">${esc(s.type)}</span>
          <h2 class="h-sec">${esc(s.kort)}</h2>
          <p class="prose">${esc(s.funn)}</p>
          <p class="small muted">${esc(s.full)}</p>
          ${s.url ? `<p class="small"><a href="${esc(s.url)}" target="_blank" rel="noopener">Åpne kilden ${icon('arrow-right', { size: 14 }).replace('class="ico ', 'style="display:inline;vertical-align:-2px" class="ico ')}</a></p>` : ''}
        </div>
        <div class="dlg-foot"><button class="btn sm" value="ok">Lukk</button></div>
      </form>`;
    dialog.showModal();
  });
}
