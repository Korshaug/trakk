// Kobler den dynamiske planen (adapt.js) til appen: henter dagsform, aktiviteter og tilbakemeldinger,
// kjører tilpasningen og lagrer planen hvis noe endret seg. Sidene lytter på «plan-endret».
import { app } from '../app.js';
import { kv } from '../store.js';
import { hentAnalyse } from '../garmin/data.js';
import { tilpassPlan } from './adapt.js';
import { isoDate } from '../util.js';

let siste = [];
let sistKjort = 0;
let kjorer = null;

/** Følelsen du har gitt Garmin-aktiviteter i Tråkk: { icuId: { rpe, t } }. */
export async function hentFolelse() { return (await kv.get('folelse')) || {}; }
export async function lagreFolelse(icuId, rpe) {
  const f = await hentFolelse();
  f[icuId] = { rpe, t: Date.now() };
  await kv.set('folelse', f);
}

/** Kjør tilpasningen. Returnerer listen over endringer i planen akkurat nå. */
export function oppdaterPlan() {
  if (kjorer) return kjorer;
  kjorer = (async () => {
    try {
      if (!app.plan) { siste = []; return siste; }
      const idag = isoDate();
      const [d, folelse] = await Promise.all([hentAnalyse(idag), hentFolelse()]);
      const na = d.kurve?.length ? d.kurve[d.kurve.length - 1] : null;
      const for_ = JSON.stringify(app.plan);
      const { endringer } = tilpassPlan(app.plan, {
        idag,
        rides: app.rides,
        akts: d.akts.filter((a) => a.kilde !== 'Tråkk'),
        folelse,
        dagsform: d.harGarmin && d.dagsform ? d.dagsform : null,
        tsb: na && na.dato === idag ? na.tsb : null,
        funScores: app.funScores,
      });
      siste = endringer;
      sistKjort = Date.now();
      if (JSON.stringify(app.plan) !== for_) {
        for (const w of app.plan.uker) w.planlagtMin = w.okter.reduce((x, s) => x + (s.minutter || 0), 0);
        await app.savePlan();
        window.dispatchEvent(new CustomEvent('plan-endret', { detail: endringer }));
      }
      return endringer;
    } finally { kjorer = null; }
  })();
  return kjorer;
}

export const sisteEndringer = () => siste;
export const sistOppdatert = () => sistKjort;
