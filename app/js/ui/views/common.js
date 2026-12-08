// Gjenbrukbare biter på tvers av sidene.
import { icon, esc, citeList } from '../dom.js';
import { app } from '../../app.js';
import { devices } from '../../devices.js';
import { workoutLoad, totalDuration, dominantZone } from '../../workout/model.js';
import { fmtDuration, fmtNum } from '../../util.js';
import { SYSTEM_NAVN } from '../../plan/library.js';

export function workoutMeta(w) {
  const l = workoutLoad(w, app.profile.ftp);
  return { dur: totalDuration(w), tss: l.tss, if: l.if, kj: l.kj, zone: dominantZone(w, app.profile.ftp) };
}

export function metricsRow(w) {
  const m = workoutMeta(w);
  const lvl = w.meta?.level;
  return `<div class="meta">
    <div class="metric"><span class="label">Varighet</span><span class="v num">${fmtDuration(m.dur).replace(/(\d+)/g, '$1')}</span></div>
    <div class="metric"><span class="label">TSS</span><span class="v num">${m.tss}</span></div>
    <div class="metric"><span class="label">IF</span><span class="v num">${fmtNum(m.if, 2)}</span></div>
    ${lvl ? `<div class="metric"><span class="label">Nivå</span><span class="v num">${fmtNum(lvl, 1)}<small>${esc(SYSTEM_NAVN[w.meta.system] || '')}</small></span></div>` : ''}
  </div>`;
}

/** «Hvorfor denne økta» med grunner og kilder. */
export function whyBlock({ hvorfor, valgt = [], kilder = [] }) {
  if (!hvorfor && !valgt.length) return '';
  return `<div class="why">
    ${hvorfor ? `<p class="prose">${esc(hvorfor)}</p>` : ''}
    ${valgt.length ? `<ul class="valgt">${valgt.map((v) => `<li>${icon('check', { size: 16, bold: true })}<span>${esc(v)}</span></li>`).join('')}</ul>` : ''}
    ${citeList(kilder)}
  </div>`;
}

export function deviceRows() {
  const t = devices.trainerStatus;
  const hr = devices.heartRate();
  const tText = { frakoblet: 'Ikke tilkoblet', kobler: 'Kobler til …', tilkoblet: `${devices.trainerName} er tilkoblet`, gjenoppretter: 'Kobler til igjen …' }[t];
  const hrText = hr.hr ? `${hr.hr} slag/min ${hr.source === 'belte' ? 'fra pulsbeltet' : 'via treneren'}`
    : devices.strapStatus === 'kobler' ? 'Kobler til …'
      : devices.hrMissing() ? 'Ingen puls fra treneren. Koble pulsbeltet direkte.'
        : t === 'tilkoblet' ? 'Venter på puls via treneren …' : 'Kommer via treneren når den er tilkoblet';
  return `
    <div class="dev-row">${icon('bluetooth-connected', { size: 22 })}
      <div><div class="nm">Trener</div><div class="st ${t === 'tilkoblet' ? 'ok' : t === 'frakoblet' ? '' : 'warn'}">${esc(tText)}</div></div>
      ${t === 'tilkoblet' ? `<button class="btn sm quiet" data-dev="trainer-off">Koble fra</button>` : `<button class="btn sm" data-dev="trainer">Koble til</button>`}
    </div>
    <div class="dev-row">${icon('heartbeat', { size: 22 })}
      <div><div class="nm">Puls</div><div class="st ${hr.hr ? 'ok' : devices.hrMissing() ? 'warn' : ''}">${esc(hrText)}</div></div>
      ${devices.strap ? `<button class="btn sm quiet" data-dev="strap-off">Koble fra belte</button>` : `<button class="btn sm quiet" data-dev="strap">Pulsbelte</button>`}
    </div>`;
}

/** Felles klikkhåndtering for tilkoblingsknapper. */
export async function handleDeviceClick(e, after) {
  const b = e.target.closest('[data-dev]');
  if (!b) return false;
  const a = b.dataset.dev;
  try {
    if (a === 'trainer') await devices.connectTrainer({ acceptAll: e.altKey });
    else if (a === 'trainer-off') devices.disconnectTrainer();
    else if (a === 'strap') await devices.connectStrap();
    else if (a === 'strap-off') devices.disconnectStrap();
    else if (a === 'sim') await devices.useSimulator({ ftp: app.profile.ftp, timeScale: app.timeScale });
  } catch { /* vist i statuslinja */ }
  after?.();
  return true;
}
