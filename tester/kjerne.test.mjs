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
