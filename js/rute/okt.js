// Ruta som økt, og rekordene (beste tid på ruta og på hver stigning) med spøkelset.
import { makeWorkout } from '../workout/model.js';
import { kv } from '../store.js';

const MAKS_TID = 6 * 3600;

/** En «økt» med ett fritt steg. Ruta avslutter når du er i mål, ikke klokka. */
export function ruteWorkout(def) {
  return makeWorkout({
    id: 'rute-' + def.id,
    name: def.navn,
    description: def.tekst,
    steps: [{ type: 'free', dur: MAKS_TID, role: 'work', label: def.navn }],
    meta: { family: 'rute', rute: def.id },
  });
}

export async function hentRekorder() { return (await kv.get('ruterekorder')) || {}; }

/**
 * Sammenlign økta med rekordene og lagre nye. Setter rute.pr på økta:
 * { rute: { ny, forrige }, segmenter: { id: { ny, forrige } } }.
 */
export async function lagreRekorder(rec) {
  const r = rec.rute;
  if (!r) return;
  const alle = await hentRekorder();
  const x = alle[r.id] || { beste: null, segmenter: {} };
  const pr = { rute: null, segmenter: {} };
  if (r.fullfort) {
    const forrige = x.beste?.tid ?? null;
    const ny = forrige == null || r.tid < forrige;
    pr.rute = { ny, forrige };
    if (ny && !rec.simulert) x.beste = { tid: r.tid, dato: rec.startedAt, rideId: rec.id, serie: r.serie };
  }
  for (const sg of r.segmenter || []) {
    const forrige = x.segmenter[sg.id]?.tid ?? null;
    const ny = forrige == null || sg.tid < forrige;
    pr.segmenter[sg.id] = { ny, forrige };
    if (ny && !rec.simulert) x.segmenter[sg.id] = { tid: sg.tid, dato: rec.startedAt, rideId: rec.id };
  }
  r.pr = pr;
  if (!rec.simulert) { alle[r.id] = x; await kv.set('ruterekorder', alle); }
}
