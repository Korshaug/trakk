// Enhetstester for kjernemodulene (kjøres med Node 22+): node --test tester/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = webcrypto;

const APP = new URL('../app/js/', import.meta.url);
const imp = (p) => import(new URL(p, APP));

const { generatePlan, sessionWorkout, weekStats } = await imp('plan/engine.js');
const { FAMILIES, buildWorkout, LIBRARY_ORDER } = await imp('plan/library.js');
const { initialLevels, applyFeedback } = await imp('plan/progress.js');
const { totalDuration, workoutLoad } = await imp('workout/model.js');
const { encodeActivity, normalizedPower, bestPower, summarize } = await imp('fit/fit.js');
const { parseIndoorBikeData, encodeTargetPower, encodeSimulation } = await imp('ble/ftms.js');
const { parseHeartRate } = await imp('ble/hr.js');
const { buildRampTest } = await imp('workout/ramp.js');
const { diagnose } = await imp('plan/stagnation.js');

const baseAnswers = {
  mal: 'langtur', malNavn: 'Styrkeprøven', malDato: '2027-06-19', timer: 7, dager: [1, 3, 5, 6], langDag: 5,
  maksOkt: 150, erfaring: 'noe', ftp: 250, ftpKjent: true, vekt: 78,
  annen: { type: 'Styrke', timer: 1, hardhet: 'moderat', dager: [0] }, liker: ['variasjon', 'bakke'], misliker: ['vo2_lange'], start: 'denne',
};

test('alle øktfamilier bygger gyldige økter på alle nivåer og lengder', () => {
  for (const id of LIBRARY_ORDER) {
    for (const L of [1, 3.5, 6, 10]) {
      for (const min of [45, 60, 90, 120]) {
        const w = buildWorkout(id, L, min);
        assert.ok(w.steps.length > 0, id);
        for (const s of w.steps) {
          assert.ok(s.dur > 0 && Number.isInteger(s.dur), `${id} L${L} ${min}: ugyldig varighet ${s.dur}`);
          if (s.type === 'steady' || s.type === 'ramp') assert.ok(s.p0 > 0.3 && s.p0 < 2.2, `${id}: effekt ${s.p0}`);
        }
        const dur = totalDuration(w) / 60;
        const fam = FAMILIES[id];
        const want = Math.max(fam.minMin || 30, min);
        assert.ok(dur <= want * 1.25 + 5, `${id} L${L} ${min} min ble ${dur.toFixed(1)} min`);
        assert.ok(dur >= Math.min(want, 40) * 0.6, `${id} L${L} ${min} min ble bare ${dur.toFixed(1)} min`);
      }
    }
  }
});

test('høyere nivå gir høyere belastning (sweetspot, terskel, 30/15)', () => {
  for (const id of ['sweetspot', 'terskel', 'korte_30_15', 'vo2_lange']) {
    const lo = workoutLoad(buildWorkout(id, 2, 75)).tss;
    const hi = workoutLoad(buildWorkout(id, 9, 75)).tss;
    assert.ok(hi > lo, `${id}: ${lo} -> ${hi}`);
  }
});

test('plan med måldato: faser, formtopp og målet i siste uke', () => {
  const plan = generatePlan(baseAnswers, { levels: initialLevels('noe'), today: '2026-12-08' });
  const types = plan.faser.map((f) => f.type);
  assert.deepEqual(types.at(-1), 'nedtrapping');
  assert.ok(types.includes('grunn') && types.includes('oppbygging') && types.includes('spesifikk'), types.join());
  const last = plan.uker.at(-1);
  assert.equal(last.type, 'konkurranse');
  assert.ok(last.okter.some((s) => s.type === 'mal' && s.dato === '2027-06-19'));
  assert.ok(last.okter.some((s) => s.familie === 'apnere'), 'åpnere før målet');
  // hver fjerde uke er lettere
  assert.ok(plan.uker.filter((w) => w.type === 'restitusjon').length >= 4);
  // ingen uke over timene som er satt av (+12 %)
  for (const w of plan.uker) assert.ok(w.planlagtMin <= 7 * 60 * 1.12 + 1, `uke ${w.nr}: ${w.planlagtMin} min`);
  // ingen to harde økter på rad
  for (const w of plan.uker) {
    const hard = w.okter.filter((s) => s.slot === 'S2' || s.slot === 'S3').map((s) => s.dag);
    for (let i = 1; i < hard.length; i++) assert.ok(hard[i] - hard[i - 1] > 1 || w.okter.length >= 6, `uke ${w.nr} har harde økter på rad: ${hard}`);
  }
  // misliker lange VO2-drag -> ingen vo2_lange
  assert.ok(!plan.uker.some((w) => w.okter.some((s) => s.familie === 'vo2_lange')), 'vo2_lange valgt selv om rytteren misliker det');
  assert.equal(plan.fordeling.modell, 'pyramide');
  // alle økter kan bygges
  for (const w of plan.uker) for (const s of w.okter) if (s.type === 'okt') assert.ok(sessionWorkout(s, initialLevels('noe')).steps.length);
  const st = weekStats(plan.uker[2], initialLevels('noe'), 250);
  assert.ok(st.tss > 100, 'TSS ' + st.tss);
});

test('fordeling velges etter timer: 4 t -> terskel, 11 t erfaren -> polarisert', () => {
  const p4 = generatePlan({ ...baseAnswers, timer: 4, dager: [1, 3, 6], malDato: null, mal: 'ftp' }, { levels: initialLevels(), today: '2026-12-08' });
  assert.equal(p4.fordeling.modell, 'terskel');
  const p11 = generatePlan({ ...baseAnswers, timer: 11, erfaring: 'erfaren', dager: [0, 1, 2, 3, 5, 6], malDato: null, mal: 'ftp' }, { levels: initialLevels('erfaren'), today: '2026-12-08' });
  assert.equal(p11.fordeling.modell, 'polarisert');
  const hardS2 = p11.uker[1].okter.filter((s) => s.slot === 'S2').length;
  const hardS3 = p11.uker[1].okter.filter((s) => s.slot === 'S3').length;
  assert.ok(hardS3 >= 2 && hardS2 === 0, `polarisert uke: S2=${hardS2} S3=${hardS3}`);
});

test('ukjent FTP gir ramptest i første uke; misliker ramptest gir færre tester', () => {
  const p = generatePlan({ ...baseAnswers, ftpKjent: false, start: 'neste' }, { levels: initialLevels(), today: '2026-12-08' });
  assert.ok(p.uker[0].okter.some((s) => s.type === 'test'));
  const nTest = p.uker.reduce((a, w) => a + w.okter.filter((s) => s.type === 'test').length, 0);
  const p2 = generatePlan({ ...baseAnswers, ftpKjent: false, start: 'neste', misliker: ['ramp'] }, { levels: initialLevels(), today: '2026-12-08' });
  const nTest2 = p2.uker.reduce((a, w) => a + w.okter.filter((s) => s.type === 'test').length, 0);
  assert.ok(nTest2 < nTest, `${nTest2} < ${nTest}`);
});

test('tilbakemelding flytter nivået riktig vei', () => {
  const lv = initialLevels('noe');
  const ride = { workout: { meta: { family: 'terskel', system: 'terskel', level: 3 } }, completion: 1, intensity: 1 };
  const up = applyFeedback(lv, ride, { opplevelse: 'lett' });
  assert.ok(up.after > up.before);
  const down = applyFeedback(lv, ride, { opplevelse: 'klarte_ikke' });
  assert.ok(down.after < down.before);
});

test('FTMS: Indoor Bike Data og kontrollkommandoer', () => {
  // flagg: fart (bit0=0), kadens (bit2), effekt (bit6), puls (bit9)
  const buf = new DataView(new ArrayBuffer(2 + 2 + 2 + 2 + 1));
  buf.setUint16(0, (1 << 2) | (1 << 6) | (1 << 9), true);
  buf.setUint16(2, 3250, true); // 32,5 km/t
  buf.setUint16(4, 180, true); // 90 rpm
  buf.setInt16(6, 287, true);
  buf.setUint8(8, 151);
  const d = parseIndoorBikeData(buf);
  assert.deepEqual(d, { speed: 32.5, cadence: 90, power: 287, hr: 151 });
  // «More data»-pakke uten fart
  const b2 = new DataView(new ArrayBuffer(4));
  b2.setUint16(0, 1 | (1 << 6), true); b2.setInt16(2, 199, true);
  assert.deepEqual(parseIndoorBikeData(b2), { power: 199 });
  assert.deepEqual([...encodeTargetPower(290)], [0x05, 290 & 0xff, 290 >> 8]);
  assert.deepEqual([...encodeSimulation({ grade: 2.5 })], [0x11, 0, 0, 250, 0, 40, 51]);
  const hr = new DataView(new Uint8Array([0x10, 145, 0x00, 0x04]).buffer);
  assert.deepEqual(parseHeartRate(hr), { hr: 145, contact: null, rr: [1000] });
});

test('FIT: fil dekodes av Garmin FIT SDK uten feil', async () => {
  const req = createRequire(process.env.TRAKK_DEPS ? process.env.TRAKK_DEPS + '/' : import.meta.url);
  const { Decoder, Stream } = req('@garmin/fitsdk');
  const start = Date.UTC(2026, 11, 8, 17, 0, 0);
  const samples = [];
  let dist = 0;
  for (let i = 0; i < 1800; i++) {
    if (i >= 600 && i < 660) continue; // pause
    const power = i % 300 < 150 ? 280 : 150;
    const speed = power > 200 ? 10.5 : 8.2;
    dist += speed;
    samples.push({ t: start + i * 1000, power, hr: 130 + (i % 20), cad: 90, speed, dist });
  }
  const ride = {
    startedAt: start, endedAt: start + 1800 * 1000, samples, ftp: 250,
    pauses: [{ start: start + 600 * 1000, end: start + 660 * 1000 }],
    laps: [{ start, end: start + 900 * 1000 }, { start: start + 900 * 1000, end: start + 1800 * 1000 }],
  };
  const st = summarize(samples, { start, end: ride.endedAt });
  const np = Math.round(normalizedPower(samples.map((s) => s.power)));
  const bytes = encodeActivity(ride, { ...st, np, tss: 50.5, if: np / 250 });
  const stream = Stream.fromByteArray(bytes);
  const decoder = new Decoder(stream);
  assert.ok(decoder.isFIT(), 'isFIT');
  assert.ok(decoder.checkIntegrity(), 'CRC/integritet');
  const { messages, errors } = decoder.read();
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(messages.recordMesgs.length, samples.length);
  assert.equal(messages.lapMesgs.length, 2);
  const s = messages.sessionMesgs[0];
  assert.equal(s.sport, 'cycling');
  assert.equal(s.subSport, 'indoorCycling');
  assert.equal(s.avgPower, st.avgPower);
  assert.equal(s.normalizedPower, np);
  assert.equal(Math.round(s.totalTimerTime), samples.length);
  assert.equal(messages.activityMesgs[0].numSessions, 1);
  assert.equal(messages.recordMesgs[0].heartRate, 130);
  assert.equal(messages.recordMesgs[0].timestamp.getTime(), start);
  const ev = messages.eventMesgs.map((e) => `${e.event}:${e.eventType}`);
  assert.deepEqual(ev, ['timer:start', 'timer:stopAll', 'timer:start', 'timer:stopAll']);
});

test('NP og beste effekt', () => {
  assert.equal(Math.round(normalizedPower(new Array(600).fill(200))), 200);
  const p = [...new Array(300).fill(100), ...new Array(60).fill(400), ...new Array(300).fill(100)];
  assert.equal(bestPower(p, 60), 400);
});

test('ramptest bygger trinn i watt', () => {
  const w = buildRampTest(250);
  const tests = w.steps.filter((s) => s.role === 'test');
  assert.ok(tests.length >= 25);
  assert.equal(tests[1].p0 - tests[0].p0, 15);
});

test('stagnasjon: søvn + stress + tunge bein gir restitusjon først', () => {
  const r = diagnose({ sovn: 'lite', stress: 'hoyt', bein: 'alltid', mat: 'ja', syk: 'nei', samme: 'kort', gjennomfort: 'alle', lyst: 'middels', hvilepuls: 'ja', annen: 'nei' }, []);
  assert.equal(r[0].id, 'restitusjon');
  const r2 = diagnose({ sovn: 'god', stress: 'lavt', bein: 'friske', mat: 'ja', syk: 'nei', samme: 'lenge', gjennomfort: 'alle', lyst: 'middels', hvilepuls: 'nei', annen: 'nei' }, [{ id: 'ftp_flat' }]);
  assert.equal(r2[0].id, 'samme_stimulus');
});

// ---------- Garmin-data via intervals.icu ----------
const G = await imp('garmin/analyse.js');
const { lagIcuData } = await import('./garmin-data.mjs');
const { detectSignals } = await imp('plan/stagnation.js');
const IDAG = '2026-12-08';

test('idretter: intervals.icu-typer får riktig kategori og norsk navn', () => {
  assert.equal(G.kategori('VirtualRide'), 'sykkel');
  assert.equal(G.kategori('Soccer'), 'fotball');
  assert.equal(G.kategori('TrailRun'), 'lop');
  assert.equal(G.kategori('Kayaking'), 'annet');
  assert.equal(G.typeNavn('Soccer'), 'Fotball');
  assert.equal(G.typeNavn('StandUpPaddling'), 'Stand Up Paddling');
});

test('sammenslåing: samme økt telles én gang, simulerte og Strava-stubber telles ikke', () => {
  const t0 = new Date(2026, 11, 7, 18, 0).getTime();
  const trakk = [
    { id: 'a1', startedAt: t0, workout: { name: 'Terskel' }, stats: { durationS: 3600, tss: 70, np: 240 }, ftp: 250 },
    { id: 'a2', startedAt: t0 - 86400000, simulert: true, stats: { durationS: 3600, tss: 60 } },
  ];
  const icuAkt = [
    { id: 'x1', type: 'VirtualRide', start_date_local: '2026-12-07T18:00:00', external_id: 'trakk-a1', moving_time: 3600, icu_training_load: 72 },
    { id: 'x2', type: 'VirtualRide', start_date_local: '2026-12-07T18:05:00', moving_time: 3500, icu_training_load: 69, source: 'GARMIN_CONNECT' },
    { id: 'x3', type: 'Soccer', start_date_local: '2026-12-08T18:00:00', moving_time: 5400, icu_training_load: 85, source: 'GARMIN_CONNECT' },
    { id: 'x4', start_date_local: '2026-12-06T07:00:00', source: 'STRAVA' },
  ];
  const all = G.slaSammen(trakk, icuAkt);
  assert.deepEqual(all.map((a) => a.id), ['t-a1', 'i-x3']);
  assert.equal(all[1].kat, 'fotball');
  assert.equal(all[1].dato, '2026-12-08');
  assert.equal(all[1].kilde, 'Garmin');
});

test('form: jevn belastning gir CTL ≈ belastningen og form ≈ 0; hvileuke gir positiv form', () => {
  const akts = [];
  for (let i = 300; i >= 0; i--) akts.push({ dato: addD(IDAG, -i), last: i < 7 ? 0 : 50 });
  const k = G.formKurve(akts, { fra: addD(IDAG, -30), til: IDAG });
  const dagFoer = k.find((p) => p.dato === addD(IDAG, -7));
  assert.ok(Math.abs(dagFoer.ctl - 50) < 1, `CTL ${dagFoer.ctl}`);
  assert.ok(Math.abs(dagFoer.tsb) < 1, `TSB ${dagFoer.tsb}`);
  assert.ok(k[k.length - 1].tsb > 15, `TSB etter hvileuke ${k[k.length - 1].tsb}`);
  assert.equal(k[0].dato, addD(IDAG, -30));
});

test('helse: lav HRV og høy hvilepuls siste uke gir status og råd om å ta det rolig', () => {
  const { well } = lagIcuData(IDAG, { scenario: 'rolig' });
  const hrv = G.trend(well, 'hrv', { idag: IDAG });
  const rhr = G.trend(well, 'restingHR', { idag: IDAG });
  const sovn = G.trend(well, 'sleepSecs', { idag: IDAG });
  assert.equal(hrv.status, 'lav');
  assert.equal(rhr.status, 'hoy');
  assert.ok(sovn.snitt7 < 7, `søvn ${sovn.snitt7}`);
  const d = G.dagsform({ hrv, hvilepuls: rhr, sovn, idag: IDAG });
  assert.equal(d.niva, 'rolig');
  assert.ok(d.kilder.includes('kiviniemi2007'));
  const klar = lagIcuData(IDAG, { scenario: 'klar' }).well;
  const d2 = G.dagsform({ hrv: G.trend(klar, 'hrv', { idag: IDAG }), hvilepuls: G.trend(klar, 'restingHR', { idag: IDAG }), sovn: G.trend(klar, 'sleepSecs', { idag: IDAG }), idag: IDAG });
  assert.equal(d2.niva, 'klar');
  assert.equal(G.dagsform({}), null);
  // for lite data: ingen status
  assert.equal(G.trend(well.slice(-10), 'hrv', { idag: IDAG }).status, null);
});

test('intensitet: effektsoner og pulssoner deles i tre soner', () => {
  assert.deepEqual(G.treSoner({ icu_zone_times: [{ id: 'Z1', secs: 10 }, { id: 'Z2', secs: 20 }, { id: 'Z3', secs: 5 }, { id: 'Z4', secs: 5 }, { id: 'Z5', secs: 3 }, { id: 'Z7', secs: 1 }, { id: 'SS', secs: 99 }] }), [30, 10, 4]);
  assert.deepEqual(G.treSoner({ icu_hr_zone_times: [100, 100, 50, 50, 20, 5, 5] }), [200, 100, 30]);
  assert.equal(G.treSoner({}), null);
  assert.deepEqual(G.treSonerFraWatt([{ power: 100 }, { power: 200 }, { power: 300 }, { power: 0 }], 250), [1, 1, 1]);
});

test('eFTP-forslag bare ved minst 3 % avvik og fersk økt', () => {
  const a = [{ kat: 'sykkel', dato: addD(IDAG, -2), eftp: 262 }];
  assert.equal(G.eftpForslag(a, 255, IDAG), null);
  assert.equal(G.eftpForslag(a, 250, IDAG).eftp, 262);
  assert.equal(G.eftpForslag([{ kat: 'sykkel', dato: addD(IDAG, -30), eftp: 300 }], 250, IDAG), null);
});

test('Garmin-tegn løfter restitusjon i stagnasjonshjelperen', () => {
  const { acts, well } = lagIcuData(IDAG, { scenario: 'rolig' });
  const akts = G.slaSammen([], acts);
  const kurve = G.formKurve(akts, { fra: addD(IDAG, -120), til: IDAG, helse: well });
  const sig = G.helseSignaler({ akts, kurve, hrv: G.trend(well, 'hrv', { idag: IDAG }), hvilepuls: G.trend(well, 'restingHR', { idag: IDAG }), sovn: G.trend(well, 'sleepSecs', { idag: IDAG }), idag: IDAG });
  assert.ok(sig.some((s) => s.id === 'hrv_lav') && sig.some((s) => s.id === 'hvilepuls_hoy'));
  const r = diagnose({ sovn: 'god', stress: 'lavt', bein: 'friske', mat: 'ja', syk: 'nei', samme: 'middels', gjennomfort: 'alle', lyst: 'middels', hvilepuls: 'vetikke', annen: 'nei' }, [...detectSignals({}), ...sig]);
  assert.equal(r[0].id, 'restitusjon');
  const uker = G.ukevolum(akts, { uker: 8, idag: IDAG });
  assert.equal(uker.length, 8);
  assert.ok(uker.some((u) => u.sek.fotball > 0));
});

function addD(s, n) { const [y, m, d] = s.split('-').map(Number); const x = new Date(y, m - 1, d); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }

// ---------- dynamisk plan ----------
const { tilpassPlan, angre, annenHard } = await imp('plan/adapt.js');
const { todaysSession } = await imp('plan/engine.js');

/** Plan med kjent første uke (man 7. des.): tir terskel, tor 30/15, lør langtur, søn rolig. */
function lagDynPlan() {
  const plan = generatePlan({ ...baseAnswers, mal: 'ftp', malDato: '', harDato: false, dager: [1, 3, 5, 6], timer: 6, misliker: [], annen: { timer: 0, hardhet: 'moderat', dager: [] } }, { today: '2026-12-07', levels: initialLevels('noe'), funScores: {} });
  const fam = (id) => ({ familie: id, tittel: FAMILIES[id].navn, hvorfor: FAMILIES[id].hvorfor, kilder: FAMILIES[id].kilder, valgt: [] });
  const w = plan.uker[0];
  w.start = '2026-12-07';
  w.type = 'belastning';
  w.okter = [
    { id: 'tir', dato: '2026-12-08', dag: 1, slot: 'S2', type: 'okt', minutter: 60, nivaaOffset: 0, status: 'planlagt', ...fam('terskel') },
    { id: 'tor', dato: '2026-12-10', dag: 3, slot: 'S3', type: 'okt', minutter: 60, nivaaOffset: 0, status: 'planlagt', ...fam('korte_30_15') },
    { id: 'lor', dato: '2026-12-12', dag: 5, slot: 'lang', type: 'okt', minutter: 120, nivaaOffset: 0, status: 'planlagt', ...fam('utholdenhet') },
    { id: 'son', dato: '2026-12-13', dag: 6, slot: 'S1', type: 'okt', minutter: 60, nivaaOffset: 0, status: 'planlagt', ...fam('utholdenhet') },
  ];
  return plan;
}
const okt = (plan, id) => plan.uker[0].okter.find((s) => s.id === id);
const lav = { niva: 'rolig', tittel: 'Ta det rolig i dag', grunner: [{ id: 'hrv', minus: true, tekst: 'HRV er lav.', kilder: ['plews2013'] }, { id: 'hp', minus: true, tekst: 'Hvilepulsen er høy.', kilder: ['buchheit2014'] }], kilder: ['plews2013', 'buchheit2014'] };

test('dynamisk plan: lav dagsform flytter den harde økta til en rolig dag, og kjøringen er gjentakbar', () => {
  const plan = lagDynPlan();
  const r = tilpassPlan(plan, { idag: '2026-12-08', dagsform: lav });
  assert.equal(okt(plan, 'tir').slot === 'S1' || okt(plan, 'tir').slot === 'R', true);
  assert.equal(okt(plan, 'tir').tilpasset.kind, 'roligere');
  assert.equal(okt(plan, 'son').familie, 'terskel');
  assert.equal(okt(plan, 'son').tilpasset.kind, 'flyttet');
  assert.equal(okt(plan, 'tor').familie, 'korte_30_15', 'torsdag står');
  assert.equal(r.endringer.length, 2);
  const en = JSON.stringify(plan.uker[0]);
  tilpassPlan(plan, { idag: '2026-12-08', dagsform: lav });
  assert.equal(JSON.stringify(plan.uker[0]), en, 'samme data gir samme plan');
  // Ny data samme dag (dagsformen er god likevel): alt går tilbake.
  tilpassPlan(plan, { idag: '2026-12-08', dagsform: null });
  assert.equal(okt(plan, 'tir').familie, 'terskel');
  assert.equal(okt(plan, 'son').familie, 'utholdenhet');
  assert.equal(okt(plan, 'tir').base, undefined);
});

test('dynamisk plan: flyttingen ligger fast neste dag, og angre låser økta', () => {
  const plan = lagDynPlan();
  tilpassPlan(plan, { idag: '2026-12-08', dagsform: lav });
  tilpassPlan(plan, { idag: '2026-12-09', dagsform: null });
  assert.equal(okt(plan, 'son').familie, 'terskel', 'søndag beholder terskeløkta');
  const p2 = lagDynPlan();
  tilpassPlan(p2, { idag: '2026-12-08', dagsform: lav });
  angre(p2, 'tir');
  assert.equal(okt(p2, 'tir').familie, 'terskel');
  assert.equal(okt(p2, 'son').familie, 'utholdenhet');
  const r = tilpassPlan(p2, { idag: '2026-12-08', dagsform: lav });
  assert.equal(okt(p2, 'tir').familie, 'terskel', 'låst økt røres ikke');
  assert.equal(r.endringer.length, 0);
});

test('dynamisk plan: forsiktig gir lettere drag; tapt hard økt flyttes; fotball i går flytter dagens', () => {
  const p1 = lagDynPlan();
  tilpassPlan(p1, { idag: '2026-12-08', dagsform: { ...lav, niva: 'forsiktig' } });
  assert.equal(okt(p1, 'tir').nivaaOffset, -0.5);
  assert.equal(okt(p1, 'tir').familie, 'terskel');

  const p2 = lagDynPlan();
  const r2 = tilpassPlan(p2, { idag: '2026-12-10' });
  assert.equal(okt(p2, 'tir').tilpasset.kind, 'flyttet_bort');
  assert.equal(okt(p2, 'son').familie, 'terskel');
  assert.ok(r2.endringer.some((e) => e.id === 'son' && /ble ikke kjørt/.test(e.tekst)));
  // Syklet han likevel tirsdag, flyttes ingenting.
  const p3 = lagDynPlan();
  tilpassPlan(p3, { idag: '2026-12-10', rides: [{ id: 'x', startedAt: Date.parse('2026-12-08T18:00'), stats: { durationS: 3600, if: 0.7 }, workout: { name: 'Fri' } }] });
  assert.equal(okt(p3, 'son').familie, 'utholdenhet');

  const fotball = { dato: '2026-12-07', kat: 'fotball', navn: 'Fotballtrening', sek: 5400, last: 95, soner: [2000, 2400, 1000], icuId: 'a1', rpe: null };
  assert.ok(annenHard(fotball));
  assert.ok(!annenHard(fotball, { a1: { rpe: 4 } }), 'egen vurdering slår belastningen');
  const p4 = lagDynPlan();
  const r4 = tilpassPlan(p4, { idag: '2026-12-08', akts: [fotball] });
  assert.equal(okt(p4, 'tir').tilpasset.kind, 'roligere');
  assert.equal(okt(p4, 'son').familie, 'terskel');
  assert.match(r4.endringer.find((e) => e.id === 'tir').tekst, /fotballtrening i går/);
});

test('dynamisk plan: tunge tilbakemeldinger, lav gøy-score og sykdom', () => {
  const ride = (dag, opplevelse, rpe) => ({ id: dag, startedAt: Date.parse(`2026-12-0${dag}T18:00`), stats: { durationS: 3600, if: 0.8 }, workout: { name: 'Sweetspot', meta: { family: 'sweetspot', system: 'sweetspot' } }, feedback: { opplevelse, rpe } });
  const p1 = lagDynPlan();
  tilpassPlan(p1, { idag: '2026-12-08', rides: [ride(5, 'svaert_hard', 9), ride(7, 'klarte_ikke', 10)] });
  assert.equal(okt(p1, 'tir').nivaaOffset, -0.5);
  assert.equal(okt(p1, 'tir').tilpasset.kind, 'lettere');

  const p2 = lagDynPlan();
  tilpassPlan(p2, { idag: '2026-12-08', funScores: { korte_30_15: 1.6 } });
  const tor = okt(p2, 'tor');
  assert.notEqual(tor.familie, 'korte_30_15');
  assert.equal(FAMILIES[tor.familie].system, 'vo2');
  assert.equal(tor.tilpasset.kind, 'ny_type');

  const p3 = lagDynPlan();
  p3.borte = [{ id: 'b1', fra: '2026-12-08', til: '2026-12-10', grunn: 'syk' }];
  tilpassPlan(p3, { idag: '2026-12-08' });
  assert.equal(okt(p3, 'tir').tilpasset.kind, 'borte');
  assert.equal(okt(p3, 'tor').tilpasset.kind, 'borte');
  assert.equal(okt(p3, 'son').familie, 'terskel', 'terskeløkta flyttes til første dag etter sykdommen som ikke er rett etter');
  assert.equal(okt(p3, 'lor').familie, 'utholdenhet', 'langturen står');
  assert.equal(todaysSession(p3, '2026-12-08'), null, 'ingen økt i dag når du er syk');
});

// ---------- effektkurve, FTP-funn, prognose og merker ----------
const kraft = await imp('kraft.js');
const { prognose, prognoseNokkel } = await imp('plan/prognose.js');
const merker = await imp('merker.js');

const effektSerie = (blokker) => blokker.flatMap(([sek, w]) => Array.from({ length: sek }, () => ({ power: w })));

test('effektkurve: beste snitt per varighet, rekorder og FTP-funn', () => {
  const a = { id: 'a', dato: '2026-11-20', t: 1, mmp: kraft.mmp(effektSerie([[600, 150], [1200, 240], [600, 150]])) };
  const b = { id: 'b', dato: '2026-12-01', t: 2, mmp: kraft.mmp(effektSerie([[300, 150], [480, 300], [600, 150]])) };
  assert.equal(a.mmp[1200], 240);
  assert.equal(b.mmp[480], 300);
  const best = kraft.effektkurve([a, b]);
  assert.equal(best[1200].w, 240);
  assert.equal(best[480].id, 'b');
  // 95 % av 240 = 228, 90 % av 300 = 270 → 270 vinner.
  const f = kraft.ftpFunn([a, b], 250, '2026-12-08');
  assert.equal(f.ftp, 270);
  assert.match(f.metode, /8 minutter/);
  assert.equal(kraft.ftpFunn([a, b], 265, '2026-12-08'), null, 'under 3 % over gir ingen forslag');
  assert.equal(kraft.ftpFunn([a, b], 250, '2027-02-01'), null, 'eldre enn 42 dager teller ikke');
  assert.deepEqual(kraft.rekorder(b, [a, b]).map((x) => x.d).includes(480), true);
  assert.deepEqual(kraft.rekorder(a, [a, b]), [], 'første økt gir ingen rekorder');
  // Kritisk effekt: perfekte punkter fra CP 260 W og W′ 18 kJ.
  const cpBest = Object.fromEntries([180, 300, 480, 600, 1200].map((d) => [d, { w: 260 + 18000 / d }]));
  const cp = kraft.kritiskEffekt(cpBest);
  assert.equal(cp.cp, 260);
  assert.equal(cp.wPrime, 18000);
  assert.equal(kraft.kritiskEffekt({ 180: { w: 300 } }), null);
});

test('prognose: planlagte økter og annen trening driver form framover', () => {
  const plan = lagDynPlan();
  plan.svar = { annen: { type: 'Fotball', timer: 3, hardhet: 'hard', dager: [1, 3] } };
  const kurve = [{ dato: '2026-12-08', last: 0, ctl: 50, atl: 50, tsb: 0 }];
  const levels = initialLevels('noe');
  const prog = prognose({ kurve, plan, levels, ftp: 250, akts: [], idag: '2026-12-08', dager: 14 });
  assert.equal(prog.length, 15);
  assert.ok(prog[0].atl > 50, 'dagens terskel + fotball øker tretthet i dag');
  const tir = prog[0];
  const ons = prog[1];
  assert.ok(ons.atl < tir.atl, 'onsdag uten økt: trettheten faller');
  const n = prognoseNokkel(prog, plan);
  assert.ok(n.lav.tsb < 0);
  assert.equal(n.sondag.dato, '2026-12-13');
  // Ingen plan eller gammel kurve: ingen prognose.
  assert.deepEqual(prognose({ kurve, plan: null, levels, ftp: 250, idag: '2026-12-08' }), []);
  assert.deepEqual(prognose({ kurve, plan, levels, ftp: 250, idag: '2026-12-09' }), []);
});

test('merker: tellere, rekke, XP og ukemål', () => {
  const t = (iso, h = 18) => Date.parse(`${iso}T${String(h).padStart(2, '0')}:00`);
  const ride = (id, iso, min, extra = {}) => ({ id, startedAt: t(iso), stats: { durationS: min * 60, kj: min * 12 }, workout: { meta: { family: 'terskel' } }, ...extra });
  const rides = [
    ride('r1', '2026-11-16', 200, { feedback: { opplevelse: 'passe' } }),
    ride('r2', '2026-11-23', 200),
    ride('r3', '2026-11-30', 100),
    ride('r4', '2026-12-01', 100, { workout: { meta: { family: 'ramptest' } } }),
    ride('sim', '2026-12-02', 600, { simulert: true }),
  ];
  const st = merker.status({ rides, ftpHistory: [{ t: 1, ftp: 200, kilde: 'manuell' }, { t: t('2026-12-01'), ftp: 230, kilde: 'rampetest' }], plan: null, eget: 180, idag: '2026-12-08' });
  const m = Object.fromEntries(st.merker.map((x) => [x.id, x]));
  assert.equal(m.forste.oppnadd.rideId, 'r1');
  assert.equal(m.langtur.oppnadd.rideId, 'r1', '200 min i én økt');
  assert.equal(m.kraftverk.oppnadd.rideId, 'r1', '2 400 kJ');
  assert.equal(m.testet.oppnadd.rideId, 'r4');
  assert.ok(m.sterkere.oppnadd, 'FTP opp etter ramptest');
  assert.equal(m.okter10.oppnadd, null);
  assert.equal(m.okter10.verdi, 4, 'simulerte økter teller ikke');
  // Uker: 16.11 (200), 23.11 (200), 30.11 (200) → tre uker på rad; denne uka (7.12) er tom, så rekka står på 3.
  assert.equal(st.rekke, 3);
  assert.equal(st.beste, 3);
  assert.equal(st.uke.min, 0);
  assert.equal(st.uke.maal, 180);
  assert.equal(merker.nyeMerker(st, 'r4').map((x) => x.id).includes('testet'), true);
  const xpUtenMerker = (200 + 200 + 100 + 100) * 10;
  assert.equal(st.xp, xpUtenMerker + st.merker.filter((x) => x.oppnadd).length * 100);
  assert.deepEqual(merker.trinn(0), { trinn: 1, inn: 0, behov: 1000, andel: 0 });
  assert.equal(merker.trinn(1000).trinn, 2);
  assert.equal(merker.trinn(2249).trinn, 2);
  assert.equal(merker.trinn(2250).trinn, 3);
  // Ukemålet følger planen når uka finnes der.
  const plan = lagDynPlan();
  assert.equal(merker.ukemaal(plan, '2026-12-07').min, 300);
  assert.equal(merker.ukemaal(plan, '2027-03-01', 240).min, 240);
});

// ---------- ruter: fysikk, profiler og spøkelse ----------
const fys = await imp('rute/fysikk.js');
const ruter = await imp('rute/ruter.js');

test('rutefysikk: jevn fart, akselerasjon og trilling', () => {
  const opt = { m: 83 };
  const flat = fys.jevnFart(200, 0, opt);
  assert.ok(flat > 9 && flat < 10.5, 'flatt 200 W: ' + (flat * 3.6).toFixed(1) + ' km/t');
  const bakke = fys.jevnFart(250, 6, opt);
  assert.ok(bakke * 3.6 > 12 && bakke * 3.6 < 16, '6 % 250 W: ' + (bakke * 3.6).toFixed(1));
  let v = 0;
  for (let i = 0; i < 1200; i++) v = fys.steg(v, 200, 0, 0.25, opt);
  assert.ok(Math.abs(v - flat) < 0.05, 'steg() ender på jevn fart');
  let tril = 0;
  for (let i = 0; i < 240; i++) tril = fys.steg(tril, 0, -5, 0.25, opt);
  assert.ok(tril * 3.6 > 30, 'trilling ned 5 %: ' + (tril * 3.6).toFixed(1));
});

test('ruter: profiler, stigninger og spøkelse', () => {
  const s = ruter.rute('stolsvegen');
  assert.equal(s.lengde, 12500);
  assert.ok(s.hm > 380 && s.hm < 420, 'hm ' + s.hm);
  const sb = s.stigninger[0];
  assert.ok(sb.snitt > 5.8 && sb.snitt < 6.6, 'snitt ' + sb.snitt);
  assert.ok(Math.abs(ruter.punktVed(s, 6000).grade - 6) < 1.2);
  assert.equal(ruter.nesteStigning(s, 0).id, 'stolsbakken');
  assert.equal(ruter.nesteStigning(s, 9000), null);
  assert.equal(ruter.rute('sju-kneiker').stigninger.length, 7);
  const serie = [0, 100, 250, 400];
  assert.equal(ruter.spokelse(serie, 15), 175);
  assert.equal(ruter.spokelseTid(serie, 175), 15);
  assert.equal(ruter.spokelseTid(serie, 500), null);
});

test('etter økta: fri tråkking, treff per drag, svar fra sykkelen og nedtelling', async () => {
  const { Player, ETTER_NEDTELLING } = await imp('workout/player.js');
  const { planlagtSoneTid, faktiskSoneTid } = await imp('ui/chart.js');
  const lagDev = (watt) => {
    const kall = [];
    return {
      kall,
      power: () => watt, cadenceNow: () => 90, heartRate: () => ({ hr: 140 }), speedNow: () => 30,
      setErg: (w) => kall.push(['erg', w]), setFree: (g) => kall.push(['fri', g]),
    };
  };
  const w = { id: 't', name: 'T', steps: [
    { type: 'steady', role: 'warmup', dur: 5, p0: 0.5 },
    { type: 'steady', role: 'work', dur: 10, p0: 1.0, label: 'Drag 1 av 2' },
    { type: 'steady', role: 'rest', dur: 5, p0: 0.5 },
    { type: 'steady', role: 'work', dur: 10, p0: 1.0, label: 'Drag 2 av 2' },
    { type: 'steady', role: 'cooldown', dur: 5, p0: 0.5 },
  ] };
  const kjør = (p, sek) => { for (let i = 0; i < sek; i++) { p.lastTick = performance.now() - 1000; p._tick(); } };

  // 200 W hele veien med FTP 200: dragene er på mål.
  const dev = lagDev(200);
  const p = new Player({ workout: w, ftp: 200, devices: dev, settings: { autoPause: false } });
  p.start(); p.stop();
  kjør(p, 36);
  assert.equal(p.state, 'kjører', 'økta lagres ikke med en gang');
  assert.ok(p.etter, 'fri tråkking etter siste steg');
  assert.deepEqual(dev.kall.at(-1), ['fri', 0], 'treneren slipper ERG');
  assert.ok(Math.abs(p.treff[1] - 1) < 0.01 && Math.abs(p.treff[3] - 1) < 0.01, 'begge dragene på mål: ' + JSON.stringify(p.treff));
  assert.ok(p.nedtelling > 0 && p.nedtelling <= ETTER_NEDTELLING);
  p.settFolelse('hard');
  p.sykleVidere();
  kjør(p, 60);
  assert.equal(p.state, 'kjører', 'uten nedtelling går opptaket til du lagrer');
  const før = p.samples.length;
  p.finish(false, 'fullfort');
  const snap = p.snapshot(true);
  assert.equal(snap.completion, 1);
  assert.equal(snap.hurtigFolelse, 'hard');
  assert.ok(snap.etterS >= 60, 'tid etter økta: ' + snap.etterS);
  assert.ok(før >= 95 && snap.samples.at(-1).target == null, 'målepunkter etter økta har ikke mål');
  assert.ok(snap.laps.at(-1).etter, 'egen runde for tida etter økta');

  // Nedtellingen lagrer av seg selv, og et drag under målet er ikke på mål.
  const dev2 = lagDev(170);
  const p2 = new Player({ workout: w, ftp: 200, devices: dev2, settings: { autoPause: false } });
  p2.start(); p2.stop();
  kjør(p2, 36 + ETTER_NEDTELLING);
  assert.equal(p2.state, 'ferdig');
  assert.ok(p2.treff[1] < 0.95, 'drag på 85 % er ikke på mål');

  // Tid i soner: planlagt fra stegene, faktisk fra målepunktene.
  const plan = planlagtSoneTid(w, 200);
  assert.equal(plan[0], 15, 'Z1: oppvarming, pause og nedtrapping');
  assert.equal(plan[3], 20, 'Z4: to drag på 10 s');
  const fakt = faktiskSoneTid({ ftp: 200, samples: snap.samples });
  assert.equal(fakt.reduce((a, b) => a + b, 0), snap.samples.length);
  assert.equal(fakt[3], snap.samples.length, '200 W med FTP 200 er sone 4');
});
