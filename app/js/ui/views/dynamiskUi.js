// Visning av den dynamiske planen: hva som er endret og hvorfor, fravær og angre.
import { icon, esc, citeList } from '../dom.js';
import { app, toast } from '../../app.js';
import { FRAVAER, angre, laasOpp } from '../../plan/adapt.js';
import { oppdaterPlan, sisteEndringer } from '../../plan/dynamisk.js';
import { DAGER, fmtDate, fmtDuration, isoDate, addDays, uid } from '../../util.js';

export const KIND = {
  flyttet: { ikon: 'arrow-right', navn: 'Flyttet hit' },
  flyttet_bort: { ikon: 'arrow-right', navn: 'Flyttet' },
  roligere: { ikon: 'heart', navn: 'Roligere' },
  lettere: { ikon: 'gauge', navn: 'Lettere' },
  hardere: { ikon: 'trend-up', navn: 'Tøffere' },
  kortere: { ikon: 'clock', navn: 'Kortere' },
  ny_type: { ikon: 'smiley', navn: 'Ny økttype' },
  borte: { ikon: 'calendar-blank', navn: 'Borte' },
};

function dagTekst(dato, idag) {
  if (dato === idag) return 'I dag';
  if (dato === addDays(idag, 1)) return 'I morgen';
  if (dato === addDays(idag, -1)) return 'I går';
  return `${DAGER[(new Date(dato + 'T12:00').getDay() + 6) % 7]} ${fmtDate(dato)}`;
}

function endringLinje(e, idag) {
  const k = KIND[e.kind] || KIND.lettere;
  let hva;
  if (e.kind === 'flyttet_bort') hva = `${esc(e.fra.navn)} → ${esc(dagTekst(e.tilDato, idag).toLowerCase())}`;
  else if (e.kind === 'borte') hva = `${esc(e.fra.navn)} utgår`;
  else if (e.fra.navn !== e.til.navn) hva = `${esc(e.fra.navn)} → ${esc(e.til.navn)}`;
  else if (e.fra.minutter !== e.til.minutter) hva = `${esc(e.til.navn)}, ${fmtDuration(e.fra.minutter * 60)} → ${fmtDuration(e.til.minutter * 60)}`;
  else hva = esc(e.til.navn);
  const kanAngre = e.kind !== 'borte';
  return `<li class="dyn-row k-${e.kind}">
    <span class="dyn-dag">${esc(dagTekst(e.dato, idag))}</span>
    <span class="dyn-ico" aria-hidden="true">${icon(k.ikon, { size: 18, bold: true })}</span>
    <div class="dyn-txt"><b>${hva}</b> <span class="tag sm">${esc(k.navn)}</span><p class="small">${esc(e.tekst)}</p>${e.kilder.length ? citeList(e.kilder) : ''}</div>
    ${kanAngre ? `<button class="linkish small" data-angre="${e.id}">Angre</button>` : '<span></span>'}
  </li>`;
}

/** Panelet øverst i planen: endringene de neste to ukene, fravær og forklaring. */
export function dynPanel(plan) {
  const idag = isoDate();
  const alle = sisteEndringer();
  const naer = alle.filter((e) => e.dato >= addDays(idag, -3) && e.dato <= addDays(idag, 13));
  const senere = alle.length - naer.length;
  const borte = (plan.borte || []).filter((b) => b.til >= idag).sort((x, y) => (x.fra < y.fra ? -1 : 1));
  const laaste = plan.uker.flatMap((w) => w.okter).filter((s) => s.laast && s.dato >= idag);
  return `<section class="panel dyn" aria-labelledby="dyn-h">
    <div class="panel-head"><h2 class="h-sec" id="dyn-h">Planen tilpasser seg</h2>
      <button class="btn sm quiet" id="borte-ny">${icon('calendar-blank', { size: 16 })}Borte noen dager?</button></div>
    <p class="prose small">Planen følger med på dagsformen fra Garmin, hvordan øktene kjentes, annen trening, dager du er borte og hva du synes er gøy. Den flytter, letter eller bytter de neste øktene selv, og sier hvorfor.</p>
    ${naer.length ? `<ul class="dyn-list">${naer.map((e) => endringLinje(e, idag)).join('')}</ul>` : `<p class="dyn-tom">${icon('check-circle', { size: 18 })}Ingen endringer nå. Planen går som den er lagt.</p>`}
    ${senere > 0 ? `<p class="small muted">${senere} ${senere === 1 ? 'økt' : 'økter'} senere i planen er byttet til økttyper du liker bedre.</p>` : ''}
    ${borte.length ? `<div class="dyn-borte"><span class="label">Borte</span>${borte.map((b) => `<span class="dyn-chip">${esc(FRAVAER.find((f) => f.id === b.grunn)?.navn || 'Borte')} · ${esc(fmtDate(b.fra))}${b.til !== b.fra ? `–${esc(fmtDate(b.til))}` : ''}<button class="linkish small" data-borte-slett="${b.id}" aria-label="Fjern fraværet">Fjern</button></span>`).join('')}</div>` : ''}
    ${laaste.length ? `<p class="small muted">${laaste.length} ${laaste.length === 1 ? 'økt er låst' : 'økter er låst'} fordi du angret en endring. Den dynamiske planen rører dem ikke.</p>` : ''}
  </section>`;
}

/** Linje i dagens økt / øktrader: hvorfor økta er endret. */
export function tilpassetNotis(s) {
  if (!s?.tilpasset) return '';
  const k = KIND[s.tilpasset.kind] || KIND.lettere;
  const tekst = s.tilpasset.grunner.map((g) => g.tekst).join(' ');
  const kilder = [...new Set(s.tilpasset.grunner.flatMap((g) => g.kilder || []))];
  return `<div class="dyn-notis k-${s.tilpasset.kind}">${icon(k.ikon, { size: 18, bold: true })}<div><b>${esc(k.navn)}</b> <span>${esc(tekst)}</span>${kilder.length ? citeList(kilder) : ''}</div></div>`;
}

function fravaerDialog() {
  const dlg = document.getElementById('dlg');
  const idag = isoDate();
  dlg.innerHTML = `<form method="dialog" id="borte-form">
    <div class="dlg-body stack">
      <h2 class="h-sec">Borte noen dager</h2>
      <p class="prose small">Øktene de dagene utgår. Den harde økta flyttes til en rolig dag senere i uka hvis det går. Etter sykdom eller skade blir de to første dagene rolige.</p>
      <div class="inline-fields">
        <div class="field"><label for="b-fra">Fra</label><input class="input" type="date" id="b-fra" name="fra" value="${idag}" min="${addDays(idag, -7)}" required></div>
        <div class="field"><label for="b-til">Til og med</label><input class="input" type="date" id="b-til" name="til" value="${idag}" min="${addDays(idag, -7)}" required></div>
      </div>
      <fieldset class="fb-group"><legend>Hvorfor</legend>
        <div class="choices">${FRAVAER.map((f, i) => `<label class="choice"><input type="radio" name="grunn" value="${f.id}" ${i === 0 ? 'checked' : ''}><span>${esc(f.navn)}</span></label>`).join('')}</div>
      </fieldset>
      <p class="err" role="alert"></p>
    </div>
    <div class="dlg-foot"><button class="btn quiet sm" value="nei" formnovalidate>Avbryt</button><button class="btn sm primary" value="ja" id="b-lagre">Lagre</button></div>
  </form>`;
  dlg.showModal();
  return new Promise((resolve) => {
    const f = dlg.querySelector('#borte-form');
    f.addEventListener('submit', (e) => {
      if (e.submitter?.value !== 'ja') return;
      const fra = f.fra.value, til = f.til.value;
      if (!fra || !til || til < fra) { e.preventDefault(); f.querySelector('.err').textContent = 'Til-datoen må være samme dag eller senere enn fra-datoen.'; return; }
      resolve({ id: uid('b-'), fra, til, grunn: f.grunn.value });
    });
    dlg.addEventListener('close', () => resolve(null), { once: true });
  });
}

/** Klikk i planen som gjelder den dynamiske delen. Returnerer true hvis klikket ble håndtert. */
export async function dynKlikk(e, rerender) {
  const a = e.target.closest('[data-angre]');
  if (a) {
    angre(app.plan, a.dataset.angre);
    await app.savePlan();
    await oppdaterPlan();
    toast('Endringen er angret. Økta er låst, så planen endrer den ikke igjen.');
    rerender();
    return true;
  }
  const lo = e.target.closest('[data-laas-opp]');
  if (lo) {
    laasOpp(app.plan, lo.dataset.laasOpp);
    await app.savePlan();
    await oppdaterPlan();
    rerender();
    return true;
  }
  if (e.target.closest('#borte-ny')) {
    const b = await fravaerDialog();
    if (!b) return true;
    app.plan.borte = [...(app.plan.borte || []), b];
    await app.savePlan();
    await oppdaterPlan();
    toast('Fraværet er lagt inn, og planen er tilpasset.');
    rerender();
    return true;
  }
  const bs = e.target.closest('[data-borte-slett]');
  if (bs) {
    app.plan.borte = (app.plan.borte || []).filter((b) => b.id !== bs.dataset.borteSlett);
    await app.savePlan();
    await oppdaterPlan();
    rerender();
    return true;
  }
  return false;
}
