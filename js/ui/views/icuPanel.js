// Oppsett av Garmin via intervals.icu: brukes både på Form-siden og i innstillingene.
import { icon, esc } from '../dom.js';
import { toast, confirmDialog } from '../../app.js';
import { icu } from '../../garmin/icu.js';
import { glemAnalyse } from '../../garmin/data.js';
import { fmtDateTime } from '../../util.js';

export function icuOppsett() {
  return `<ol class="setup-steps">
      <li><b>Lag en gratis konto</b> på <a href="https://intervals.icu" target="_blank" rel="noopener">intervals.icu</a>.</li>
      <li><b>Koble til Garmin Connect</b> under Settings → Connections, og slå på at både aktiviteter og helsedata (wellness) skal hentes.</li>
      <li><b>Lag en API-nøkkel</b> under Settings → Developer Settings, og lim den inn her. Utøver-ID-en står på samme sted.</li>
    </ol>
    <form id="icu-form" class="stack" novalidate>
      <div class="inline-fields">
        <div class="field"><label for="icu-id">Utøver-ID <span class="muted">(valgfritt)</span></label><input class="input" id="icu-id" name="athlete" placeholder="i123456" autocomplete="off" spellcheck="false" style="width:160px"></div>
        <div class="field grow"><label for="icu-key">API-nøkkel</label><input class="input" id="icu-key" name="key" type="password" autocomplete="off" spellcheck="false"></div>
        <button class="btn primary" type="submit" id="icu-go">${icon('plugs-connected', { size: 18 })}Koble til</button>
      </div>
      <p class="err" id="icu-err" role="alert" hidden></p>
      <p class="small muted">Nøkkelen lagres bare i Chrome på denne Macen og sendes bare til intervals.icu. Data fra Garmin hentes hver gang du åpner appen, hvis det er over en time siden sist.</p>
    </form>`;
}

export function icuTilkoblet() {
  const c = icu.cfg;
  return `<p class="prose">Koblet til som <b>${esc(c.navn)}</b> <span class="muted">(${esc(c.athleteId)})</span>.${c.sistSynk ? ` Sist hentet ${esc(fmtDateTime(Date.parse(c.sistSynk)))}.` : ''}</p>
    ${c.strava ? `<p class="small" style="color:var(--warn)">${c.strava} ${c.strava === 1 ? 'aktivitet' : 'aktiviteter'} kom fra Strava, og Strava lar ikke intervals.icu dele dem videre. Koble Garmin Connect direkte i intervals.icu, så kommer de med.</p>` : ''}
    <div class="toggle"><label for="icu-send"><b>Send Tråkk-økter til intervals.icu</b><br><span class="small muted">Etter hver økt. Ta ikke opp den samme økta på klokka, ellers blir den dobbel der.</span></label><input type="checkbox" class="switch" id="icu-send" ${c.sendOkter ? 'checked' : ''}></div>
    <div class="btn-row" style="margin-top:var(--s4)">
      <button class="btn sm" id="icu-synk">${icon('arrow-clockwise', { size: 16 })}Hent nå</button>
      <button class="btn sm quiet" id="icu-alt">Hent alt på nytt</button>
      <button class="btn sm danger" id="icu-fra">Koble fra</button>
    </div>`;
}

/** Felles håndtering av skjema og knapper. onEndret() tegner siden på nytt. */
export function icuHendelser(root, onEndret) {
  root.addEventListener('submit', async (e) => {
    if (!e.target.matches?.('#icu-form')) return;
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = root.querySelector('#icu-go');
    const err = root.querySelector('#icu-err');
    err.hidden = true;
    btn.disabled = true;
    btn.lastChild.textContent = 'Kobler til …';
    try {
      await icu.kobleTil(fd.get('athlete'), fd.get('key'));
      btn.lastChild.textContent = 'Henter data …';
      const r = await icu.synk({ helt: true });
      glemAnalyse();
      window.dispatchEvent(new CustomEvent('icu-synk'));
      toast(`Koblet til som ${icu.cfg.navn}. Hentet ${r.aktiviteter} aktiviteter og ${r.helsedager} dager med helsedata.`, 'ok', 8000);
      onEndret();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      btn.disabled = false;
      btn.lastChild.textContent = 'Koble til';
    }
  });
  root.addEventListener('change', async (e) => {
    if (e.target.id !== 'icu-send') return;
    icu.cfg.sendOkter = e.target.checked;
    await icu.save();
  });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('#icu-synk, #icu-alt, #icu-fra');
    if (!b) return;
    if (b.id === 'icu-fra') {
      const ok = await confirmDialog({ title: 'Koble fra intervals.icu?', body: 'Nøkkelen og dataene fra Garmin slettes fra Tråkk. Ingenting slettes i intervals.icu eller Garmin Connect.', ok: 'Koble fra', danger: true });
      if (!ok) return;
      await icu.kobleFra();
      glemAnalyse();
      window.dispatchEvent(new CustomEvent('icu-synk'));
      toast('Koblet fra.');
      onEndret();
      return;
    }
    b.disabled = true;
    const tekst = b.lastChild.textContent;
    b.lastChild.textContent = 'Henter …';
    try {
      const r = await icu.synk({ helt: b.id === 'icu-alt' });
      glemAnalyse();
      window.dispatchEvent(new CustomEvent('icu-synk'));
      toast(`Hentet ${r.aktiviteter} aktiviteter og ${r.helsedager} dager med helsedata.`);
      onEndret();
    } catch (ex) {
      toast(ex.message, 'bad', 9000);
      b.disabled = false;
      b.lastChild.textContent = tekst;
    }
  });
}
