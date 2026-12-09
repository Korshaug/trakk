// Ruter for fri tur i SIM-modus. Stedene er oppdiktet; profilene er laget for trening, ikke hentet fra kart.
import { jevnFart } from './fysikk.js';

const RAA = [
  {
    id: 'fjordvegen', navn: 'Fjordvegen',
    tekst: 'Flatt langs fjorden med én kort bakke midtveis. Passer for rolige turer og jevnt tempo.',
    punkter: [[0, 4], [2.5, 7], [4.5, 5], [6.9, 9], [7.8, 52], [8.4, 55], [9.6, 14], [12, 7], [15, 11], [18, 5]],
    stigninger: [{ id: 'nesbakken', navn: 'Nesbakken', fra: 6.9, til: 7.8 }],
  },
  {
    id: 'stolsvegen', navn: 'Stølsvegen',
    tekst: 'Seks kilometer jevn stigning opp til stølen. Et godt sted for terskeldrag eller en test av formen.',
    punkter: [[0, 30], [2.5, 42], [3, 48], [4.5, 140], [6, 230], [7.5, 330], [8.8, 410], [9.2, 418], [11, 430], [12.5, 436]],
    stigninger: [{ id: 'stolsbakken', navn: 'Stølsbakken', fra: 3, til: 8.8 }],
  },
  {
    id: 'sju-kneiker', navn: 'Sju kneiker',
    tekst: 'Sju korte, bratte bakker etter hverandre. Gir naturlige drag over terskel og pauser ned bakkene.',
    punkter: [[0, 20], [1.5, 22], [2.2, 60], [2.8, 58], [3.6, 34], [4.6, 36], [5.4, 82], [6, 78], [6.8, 50], [7.4, 52], [7.9, 84], [8.6, 60], [9.6, 46], [10, 48], [11, 110], [11.5, 106], [12.6, 62], [13.2, 60], [13.8, 98], [14.6, 70], [15.6, 58], [16.2, 60], [17.2, 120], [17.8, 116], [18.8, 74], [19.3, 72], [19.9, 112], [21, 30]],
    stigninger: [
      { id: 'kneik-1', navn: 'Kneik 1', fra: 1.5, til: 2.2 }, { id: 'kneik-2', navn: 'Kneik 2', fra: 4.6, til: 5.4 },
      { id: 'kneik-3', navn: 'Kneik 3', fra: 7.4, til: 7.9 }, { id: 'kneik-4', navn: 'Kneik 4', fra: 10, til: 11 },
      { id: 'kneik-5', navn: 'Kneik 5', fra: 13.2, til: 13.8 }, { id: 'kneik-6', navn: 'Kneik 6', fra: 16.2, til: 17.2 },
      { id: 'kneik-7', navn: 'Kneik 7', fra: 19.3, til: 19.9 },
    ],
  },
  {
    id: 'kystrunden', navn: 'Kystrunden',
    tekst: 'Lang runde langs kysten med to ordentlige stigninger. For langturer der du vil ha litt av alt.',
    punkter: [[0, 8], [4, 12], [8, 10], [9, 14], [11.6, 140], [12.4, 136], [15, 40], [19, 18], [23, 22], [25, 30], [28.2, 250], [29, 244], [32.5, 80], [36, 20], [40, 8]],
    stigninger: [{ id: 'varden', navn: 'Varden', fra: 9, til: 11.6 }, { id: 'skaret', navn: 'Skaret', fra: 25, til: 28.2 }],
  },
];

const STEG = 10; // meter mellom punktene i profilen

/** Lineær profil hver 10. meter, glattet over ±100 m to ganger så overgangene blir myke. */
function lagProfil(punkter) {
  const lengde = punkter[punkter.length - 1][0] * 1000;
  const n = Math.round(lengde / STEG) + 1;
  let alt = new Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const d = (i * STEG) / 1000;
    while (k < punkter.length - 2 && d > punkter[k + 1][0]) k++;
    const [d0, a0] = punkter[k];
    const [d1, a1] = punkter[k + 1];
    alt[i] = a0 + ((a1 - a0) * (d - d0)) / (d1 - d0);
  }
  for (let pass = 0; pass < 2; pass++) {
    const ut = new Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let j = Math.max(0, i - 10); j <= Math.min(n - 1, i + 10); j++) { s += alt[j]; c++; }
      ut[i] = s / c;
    }
    alt = ut;
  }
  const grade = alt.map((_, i) => {
    const a = alt[Math.max(0, i - 1)];
    const b = alt[Math.min(n - 1, i + 1)];
    return ((b - a) / (STEG * (Math.min(n - 1, i + 1) - Math.max(0, i - 1)))) * 100;
  });
  return { lengde, alt, grade };
}

function bygg(r) {
  const p = lagProfil(r.punkter);
  let hm = 0;
  for (let i = 1; i < p.alt.length; i++) if (p.alt[i] > p.alt[i - 1]) hm += p.alt[i] - p.alt[i - 1];
  const stigninger = r.stigninger.map((s) => {
    const fra = s.fra * 1000;
    const til = s.til * 1000;
    const i0 = Math.round(fra / STEG);
    const i1 = Math.round(til / STEG);
    const hoyde = p.alt[i1] - p.alt[i0];
    let maks = 0;
    for (let i = i0; i <= i1; i++) maks = Math.max(maks, p.grade[i]);
    return { id: s.id, navn: s.navn, fra, til, lengde: til - fra, hoyde, snitt: (hoyde / (til - fra)) * 100, maks };
  });
  return { id: r.id, navn: r.navn, tekst: r.tekst, lengde: p.lengde, hm: Math.round(hm), alt: p.alt, grade: p.grade, stigninger, minAlt: Math.min(...p.alt), maksAlt: Math.max(...p.alt) };
}

export const RUTER = RAA.map(bygg);
export const rute = (id) => RUTER.find((r) => r.id === id) || null;

/** Høyde og stigning der du er (meter langs ruta). */
export function punktVed(r, d) {
  const x = Math.max(0, Math.min(r.lengde, d)) / STEG;
  const i = Math.min(r.alt.length - 2, Math.floor(x));
  const f = x - i;
  return { alt: r.alt[i] + (r.alt[i + 1] - r.alt[i]) * f, grade: r.grade[i] + (r.grade[i + 1] - r.grade[i]) * f };
}

/** Den neste stigningen foran deg, eller den du er i. */
export function nesteStigning(r, d) {
  return r.stigninger.find((s) => d < s.til) || null;
}

/** Anslått tid (s) for ruta ved en jevn effekt, steg på 50 m. */
export function anslattTid(r, watt, masse) {
  let t = 0;
  for (let d = 0; d < r.lengde; d += 50) t += 50 / Math.max(1, jevnFart(watt, punktVed(r, d + 25).grade, { m: masse }));
  return t;
}

/** Spøkelsets distanse ved aktiv tid t, fra en serie med distanse hvert 10. sekund. */
export function spokelse(serie, t) {
  if (!serie?.length) return null;
  const x = t / 10;
  const i = Math.floor(x);
  if (i >= serie.length - 1) return serie[serie.length - 1];
  return serie[i] + (serie[i + 1] - serie[i]) * (x - i);
}

/** Tiden spøkelset brukte på å nå distansen d (s), eller null. */
export function spokelseTid(serie, d) {
  if (!serie?.length || d > serie[serie.length - 1]) return null;
  let i = 0;
  while (i < serie.length - 1 && serie[i + 1] < d) i++;
  const a = serie[i], b = serie[i + 1] ?? a;
  return (i + (b > a ? (d - a) / (b - a) : 0)) * 10;
}
