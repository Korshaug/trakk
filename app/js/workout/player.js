// Kjører en strukturert økt: klokke, intervaller, ERG-mål, opptak og runder.
import { stepStarts, stepWattsAt, totalDuration, locate, TREFF_INNSVING } from './model.js';
import { uid } from '../util.js';
import { steg } from '../rute/fysikk.js';
import { punktVed } from '../rute/ruter.js';

/** Sekunder fra økta er ferdig til den lagres av seg selv, hvis du ikke velger å sykle videre. */
export const ETTER_NEDTELLING = 30;
/** Står du stille så lenge etter økta (med nedtellingen slått av), lagres økta. */
const ETTER_PAUSE_MAKS = 120;

// Klokke i en Worker, så Chrome ikke struper timeren når fanen ligger i bakgrunnen.
function makeTicker(fn, ms) {
  try {
    const src = `let id=null;onmessage=(e)=>{clearInterval(id);if(e.data>0)id=setInterval(()=>postMessage(0),e.data)}`;
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    w.onmessage = fn;
    w.postMessage(ms);
    return () => { w.postMessage(0); w.terminate(); };
  } catch {
    const id = setInterval(fn, ms);
    return () => clearInterval(id);
  }
}

export class Player extends EventTarget {
  /**
   * @param {object} o
   * @param {object} o.workout  økt fra model.js
   * @param {number} o.ftp
   * @param {object} o.devices  tilkoblingsmanageren
   * @param {object} [o.audio]  lydsignaler { tick(), go(), done() }
   * @param {object} [o.settings] { autoPause, powerAvg }
   * @param {number} [o.timeScale] bare for tester
   * @param {object} [o.ramp] ramptest-oppsett fra ramp.js
   * @param {object} [o.rute] fri tur på en rute: { def, masse, vanskelighet (0–1) }
   */
  constructor({ workout, ftp, devices, audio = null, settings = {}, timeScale = 1, ramp = null, rute = null }) {
    super();
    this.w = workout;
    this.ftp = ftp;
    this.dev = devices;
    this.audio = audio;
    this.settings = { autoPause: true, ...settings };
    this.timeScale = timeScale;
    this.ramp = ramp;
    this.starts = stepStarts(workout);
    this.total = totalDuration(workout);
    this.state = 'klar';
    this.pauseReason = null;
    this.pos = 0;
    this.active = 0;
    this.intensity = 1;
    this.stepIndex = 0;
    this.samples = [];
    this.pauses = [];
    this.laps = [];
    this.stepStats = workout.steps.map(() => ({ sumP: 0, sumT: 0, n: 0, tP: 0, tT: 0, tn: 0, skipped: false }));
    this.textIdx = 0;
    this.sampleAcc = 0;
    this.dist = 0;
    this.lastErg = null;
    this.idleS = 0;
    this.moveS = 0;
    this.beeped = -1;
    this.events = [];
    // Etter siste steg: fri tråkking til du lagrer (som Zwift etter en økt). Nedtellingen lagrer av seg selv.
    this.etter = false;
    this.etterS = 0;
    this.etterPauseS = 0;
    this.nedtelling = null;
    this.hurtigFolelse = null;
    this.treff = {}; // stegindeks → andel av målet for fullførte drag
    this.id = uid('okt-');
    // Rute i SIM-modus: fart og distanse regnes fra effekten, stigningen sendes til treneren.
    this.rute = rute;
    if (rute) {
      this.v = 0;
      this.rd = 0;
      const p0 = punktVed(rute.def, 0);
      this.ruteAlt = p0.alt;
      this.ruteGrade = p0.grade;
      this.hm = 0;
      this.sendtGrade = null;
      this.sendtT = -99;
      this.segStart = {};
      this.segTider = [];
      this.serie = [0];
    }
  }

  // Virtuell veggklokke (ms). Lik Date.now() når timeScale = 1.
  vnow() { return this.t0Epoch + (performance.now() - this.t0Perf) * this.timeScale; }

  start() {
    if (this.state !== 'klar') return;
    this.t0Perf = performance.now();
    this.t0Epoch = Date.now();
    this.startedAt = this.t0Epoch;
    // Målepunktene får tid fra en egen sekundklokke, så runder og målepunkter alltid stemmer overens.
    this.sampleClock = this.startedAt;
    this.lastTick = performance.now();
    this.lapStart = this.startedAt;
    this.state = 'kjører';
    this._enterStep(0, true);
    this.stop = makeTicker(() => this._tick(), 250);
    this.emit('state');
  }

  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  get step() { return this.w.steps[this.stepIndex]; }
  get tInStep() { return this.pos - this.starts[this.stepIndex]; }
  get stepRemaining() { return Math.max(0, this.starts[this.stepIndex + 1] - this.pos); }
  get totalRemaining() { return Math.max(0, this.total - this.pos); }
  get nextStep() { return this.w.steps[this.stepIndex + 1] || null; }

  targetWatts(index = this.stepIndex, tIn = this.tInStep) {
    const s = this.w.steps[index];
    return s ? stepWattsAt(s, tIn, this.ftp, this.intensity) : null;
  }

  _tick() {
    const t = performance.now();
    const dt = ((t - this.lastTick) / 1000) * this.timeScale;
    this.lastTick = t;
    if (this.state === 'ferdig') return;

    const p1 = this.dev.power(1);
    const cad = this.dev.cadenceNow();

    // Automatisk pause når du slutter å tråkke (ikke i ramptesten).
    if (this.settings.autoPause && !this.ramp) {
      // På ruta: trilling nedover bakken er ikke pause.
      const idle = (p1 == null || p1 < 15) && (cad == null || cad < 10) && !(this.rute && this.v > 1.5);
      if (this.state === 'kjører') {
        this.idleS = idle ? this.idleS + dt : 0;
        if (this.idleS >= 4 && this.active > 5) this.pause('auto');
      } else if (this.state === 'pause' && this.pauseReason === 'auto') {
        this.moveS = p1 != null && p1 > 40 ? this.moveS + dt : 0;
        if (this.moveS >= 1.5) this.resume();
      }
    }

    // Etter økta: nedtellingen går også om du har stoppet å tråkke.
    if (this.etter) {
      if (this.nedtelling != null) {
        this.nedtelling -= dt;
        if (this.nedtelling <= 0) { this.finish(false, 'fullfort'); return; }
      } else if (this.state === 'pause') {
        this.etterPauseS += dt;
        if (this.etterPauseS >= ETTER_PAUSE_MAKS) { this.finish(false, 'fullfort'); return; }
      }
    }

    if (this.state !== 'kjører') { this.emit('tick'); return; }

    if (this.etter) {
      this.etterS += dt;
      this.etterPauseS = 0;
    } else this.pos += dt;
    this.active += dt;

    if (this.rute) {
      this._ruteSteg(p1 || 0, dt);
      if (this.rd >= this.rute.def.lengde) { this._record(); this.finish(false, 'rute'); return; }
    }

    // Ramptest: avslutt når rytteren ikke klarer målet lenger.
    if (this.ramp && this.ramp.check(this, dt)) { this.finish(false, 'ramp'); return; }

    if (!this.etter && this.pos >= this.total) {
      this.pos = this.total;
      if (this.ramp || this.rute) { this.finish(false); return; }
      this._startEtter();
    }

    if (this.etter) {
      this._opptak(dt);
      this.emit('tick');
      return;
    }

    const loc = locate(this.w, this.pos, this.starts);
    if (loc.index !== this.stepIndex) this._enterStep(loc.index, false);

    // Ramper: oppdater ERG-målet jevnlig.
    const s = this.step;
    if (s.type === 'ramp') {
      const w = this.targetWatts();
      if (this.lastErg == null || Math.abs(w - this.lastErg) >= 2) { this.lastErg = w; this.dev.setErg(w); }
    }

    // Nedtelling de tre siste sekundene før et nytt mål.
    const rem = this.stepRemaining;
    const sec = Math.ceil(rem);
    if (sec <= 3 && sec >= 1 && sec !== this.beeped && this._nextDiffers()) {
      this.beeped = sec;
      this.audio?.tick();
    }

    // Tekstmeldinger fra .zwo-filen.
    const texts = this.w.texts || [];
    while (this.textIdx < texts.length && texts[this.textIdx].t <= this.pos) {
      const x = texts[this.textIdx++];
      if (this.pos - x.t < 5) this.emit('text', { msg: x.msg, dur: x.dur || 10 });
    }

    this._opptak(dt);
    this.emit('tick');
  }

  /** Opptak hvert sekund. */
  _opptak(dt) {
    this.sampleAcc += dt;
    while (this.sampleAcc >= 1) {
      this.sampleAcc -= 1;
      this._record();
    }
  }

  /** Siste steg er ferdig: slipp ERG, behold opptaket og start nedtellingen til lagring. */
  _startEtter() {
    this._closeLap();
    this._sjekkTreff(this.stepIndex);
    this.etter = true;
    this.nedtelling = ETTER_NEDTELLING;
    this.lastErg = null;
    this.dev.setFree(0);
    this.audio?.done();
    this.emit('etter');
  }

  /** Sykle videre etter økta: ingen nedtelling, du lagrer selv. */
  sykleVidere() {
    if (!this.etter || this.state === 'ferdig') return;
    this.nedtelling = null;
    this.emit('etter');
  }

  /** Svar på «Hvordan føltes økta?» fra sykkelen. Lagres med økta. */
  settFolelse(id) {
    if (!this.etter || this.state === 'ferdig') return;
    this.hurtigFolelse = id;
    this.emit('etter');
  }

  /** Andelen av målet for et drag som nettopp er ferdig (bare drag med ERG-mål). */
  _sjekkTreff(index) {
    const s = this.w.steps[index];
    const st = this.stepStats[index];
    if (!s || s.role !== 'work' || st.skipped) return;
    if (st.tn >= 3) this.treff[index] = st.tP / Math.max(1, st.tT);
    else if (st.n >= 3) this.treff[index] = st.sumP / Math.max(1, st.sumT);
    else return;
    this.emit('treff', { index, andel: this.treff[index] });
  }

  _ruteSteg(watt, dt) {
    const r = this.rute;
    const d0 = this.rd;
    // Små tidssteg, så fysikken er stabil også når klokka går fort (tester) eller fanen har ligget i bakgrunnen.
    const n = Math.max(1, Math.ceil(dt / 0.25));
    for (let i = 0; i < n; i++) {
      this.v = steg(this.v, watt, this.ruteGrade, dt / n, { m: r.masse });
      this.rd = Math.min(r.def.lengde, this.rd + this.v * (dt / n));
      const p = punktVed(r.def, this.rd);
      if (p.alt > this.ruteAlt) this.hm += p.alt - this.ruteAlt;
      this.ruteAlt = p.alt;
      this.ruteGrade = p.grade;
    }
    this._sendGrade(false);
    const v = Math.max(0.1, this.v);
    for (const sg of r.def.stigninger) {
      if (d0 < sg.fra && this.rd >= sg.fra) {
        this.segStart[sg.id] = this.active - (this.rd - sg.fra) / v;
        this.emit('segment', { kind: 'start', seg: sg });
      }
      if (this.segStart[sg.id] != null && d0 < sg.til && this.rd >= sg.til) {
        const tid = this.active - (this.rd - sg.til) / v - this.segStart[sg.id];
        delete this.segStart[sg.id];
        this.segTider.push({ id: sg.id, navn: sg.navn, tid: Math.round(tid) });
        this.emit('segment', { kind: 'slutt', seg: sg, tid: Math.round(tid) });
      }
    }
  }

  /** Stigningen til treneren, skalert med stigningsfølelsen. Sendes ved endring, og minst hvert 10. sekund. */
  _sendGrade(force) {
    const g = Math.round(this.ruteGrade * this.rute.vanskelighet * 10) / 10;
    const lenge = this.active - this.sendtT;
    if (force || this.sendtGrade == null || (Math.abs(g - this.sendtGrade) >= 0.3 && lenge >= 1) || lenge >= 10) {
      this.sendtGrade = g;
      this.sendtT = this.active;
      this.dev.setFree(g);
    }
  }

  /** Stigningsfølelse i trinn på 25 % (0–100 %). */
  adjustDifficulty(delta) {
    if (!this.rute) return;
    this.rute.vanskelighet = Math.min(1, Math.max(0, Math.round((this.rute.vanskelighet + delta) * 4) / 4));
    this.events.push({ t: this.vnow(), type: 'stigningsfolelse', value: this.rute.vanskelighet });
    if (this.state === 'kjører') this._sendGrade(true);
    this.emit('intensity');
  }

  _nextDiffers() {
    const n = this.nextStep;
    if (!n) return true;
    const a = this.targetWatts(this.stepIndex, this.step.dur);
    const b = this.targetWatts(this.stepIndex + 1, 0);
    if (a == null || b == null) return a !== b;
    return Math.abs(a - b) >= Math.max(10, a * 0.05);
  }

  _record() {
    const p = this.dev.power(1);
    const hr = this.dev.heartRate().hr;
    const cad = this.dev.cadenceNow();
    const kmh = this.dev.speedNow() || 0;
    const ms = this.rute ? this.v : kmh / 3.6;
    this.dist = this.rute ? this.rd : this.dist + ms;
    const tgt = this.rute || this.etter ? null : this.targetWatts();
    const sample = {
      t: this.sampleClock,
      power: p == null ? 0 : Math.round(p),
      hr: hr || 0,
      cad: cad == null ? 0 : Math.round(cad),
      speed: ms,
      dist: this.dist,
      target: tgt,
    };
    if (this.rute) {
      sample.alt = Math.round(this.ruteAlt * 10) / 10;
      sample.grade = Math.round(this.ruteGrade * 10) / 10;
    }
    this.sampleClock += 1000;
    if (this.rute && this.samples.length % 10 === 9) this.serie.push(Math.round(this.rd));
    this.samples.push(sample);
    const st = this.stepStats[this.stepIndex];
    if (tgt != null) {
      st.sumP += sample.power; st.sumT += tgt; st.n++;
      // Treffet måles uten de første sekundene: ERG-treneren bruker litt tid på å nå et nytt mål.
      if (this.tInStep >= Math.min(TREFF_INNSVING, this.step.dur * 0.2)) { st.tP += sample.power; st.tT += tgt; st.tn++; }
    }
    if (this.samples.length % 30 === 0) this.emit('checkpoint');
  }

  _closeLap() {
    const end = this.sampleClock;
    if (end - this.lapStart >= 1000) this.laps.push({ start: this.lapStart, end, step: this.stepIndex, ...(this.etter ? { etter: true } : {}) });
    this.lapStart = end;
  }

  _enterStep(index, first) {
    if (!first) { this._closeLap(); if (index > this.stepIndex) this._sjekkTreff(this.stepIndex); }
    this.stepIndex = index;
    this.beeped = -1;
    const s = this.step;
    if (this.rute) {
      this.lastErg = null;
      this._sendGrade(true);
    } else if (s.type === 'free' || s.type === 'max') {
      this.lastErg = null;
      this.dev.setFree(0);
    } else {
      const w = this.targetWatts(index, 0);
      this.lastErg = w;
      this.dev.setErg(w);
    }
    if (!first) this.audio?.go();
    this.emit('step', { index, first });
  }

  pause(reason = 'manuell') {
    if (this.state !== 'kjører') return;
    this.state = 'pause';
    this.pauseReason = reason;
    this.idleS = 0; this.moveS = 0;
    this.pauses.push({ start: this.vnow(), end: null, reason });
    if (this.rute) this.v = 0;
    // Lett motstand mens du står i ro, så det ikke er tungt å starte igjen.
    this.dev.setFree(0);
    this.emit('state');
  }

  resume() {
    if (this.state !== 'pause') return;
    const p = this.pauses[this.pauses.length - 1];
    if (p && p.end == null) p.end = this.vnow();
    this.sampleClock = Math.max(this.sampleClock, Math.ceil(this.vnow() / 1000) * 1000);
    this.lapStart = Math.max(this.lapStart, this.sampleClock);
    this.state = 'kjører';
    this.pauseReason = null;
    this.idleS = 0; this.moveS = 0;
    this.lastTick = performance.now();
    if (this.etter) this.dev.setFree(0);
    else this._enterStep(this.stepIndex, true);
    this.emit('state');
  }

  togglePause() { if (this.state === 'kjører') this.pause('manuell'); else if (this.state === 'pause') this.resume(); }

  next() {
    if (this.state === 'ferdig' || this.rute || this.etter) return;
    if (this.stepIndex >= this.w.steps.length - 1) { this.finish(true); return; }
    this.stepStats[this.stepIndex].skipped = this.stepRemaining > 5;
    this.events.push({ t: this.vnow(), type: 'neste', from: this.stepIndex });
    this.pos = this.starts[this.stepIndex + 1];
    this._skipTexts();
    this._enterStep(this.stepIndex + 1, false);
  }

  prev() {
    if (this.state === 'ferdig' || this.rute || this.etter) return;
    const target = this.tInStep > 3 || this.stepIndex === 0 ? this.stepIndex : this.stepIndex - 1;
    this.events.push({ t: this.vnow(), type: 'forrige', from: this.stepIndex });
    this.pos = this.starts[target];
    this._skipTexts();
    this._enterStep(target, false);
  }

  _skipTexts() {
    const texts = this.w.texts || [];
    this.textIdx = texts.findIndex((x) => x.t >= this.pos);
    if (this.textIdx < 0) this.textIdx = texts.length;
  }

  adjustIntensity(deltaPct) {
    if (this.etter) return;
    this.intensity = Math.min(1.5, Math.max(0.5, Math.round((this.intensity + deltaPct / 100) * 100) / 100));
    this.events.push({ t: this.vnow(), type: 'intensitet', value: this.intensity });
    const s = this.step;
    if (s.type !== 'free' && s.type !== 'max') { const w = this.targetWatts(); this.lastErg = w; this.dev.setErg(w); }
    this.emit('intensity');
  }

  finish(early = false, reason = null) {
    if (this.state === 'ferdig') return;
    if (this.state === 'pause') { const p = this.pauses[this.pauses.length - 1]; if (p && p.end == null) p.end = this.vnow(); }
    this._closeLap();
    this.state = 'ferdig';
    this.endedAt = Math.max(this.vnow(), this.sampleClock);
    this.stop?.();
    this.dev.setFree(0);
    if (!this.etter) this.audio?.done();
    this.emit('state');
    this.emit('finished', { ride: this.snapshot(true), early, reason });
  }

  /** Alt som trengs for lagring, FIT og gjenoppretting. */
  snapshot(final = false) {
    const steps = this.w.steps;
    const workSteps = steps.map((s, i) => ({ i, s, st: this.stepStats[i] })).filter((x) => x.s.role === 'work' && x.st.n > 0);
    // Samme regel som treffmerkene: uten de første sekundene av hvert drag.
    const andel = (st) => (st.tn >= 3 ? st.tP / Math.max(1, st.tT) : st.sumP / Math.max(1, st.sumT));
    const compliance = workSteps.length
      ? workSteps.reduce((a, x) => a + Math.min(1.2, andel(x.st)), 0) / workSteps.length
      : null;
    return {
      id: this.id,
      final,
      startedAt: this.startedAt,
      endedAt: final ? this.endedAt : this.vnow(),
      workout: { id: this.w.id, name: this.w.name, steps: this.w.steps, meta: this.w.meta || {}, source: this.w.source },
      ftp: this.ftp,
      intensity: this.intensity,
      samples: this.samples,
      pauses: this.pauses,
      laps: this.laps,
      events: this.events,
      position: this.pos,
      total: this.total,
      completion: this.etter ? 1 : this.total ? Math.min(1, this.pos / this.total) : 1,
      etterS: Math.round(this.etterS),
      treff: { ...this.treff },
      hurtigFolelse: this.hurtigFolelse,
      skippedSteps: this.stepStats.filter((x) => x.skipped).length,
      compliance: this.rute ? null : compliance,
      rute: this.rute ? {
        id: this.rute.def.id, navn: this.rute.def.navn, lengde: this.rute.def.lengde,
        dist: Math.round(this.rd), hm: Math.round(this.hm), tid: Math.round(this.active),
        fullfort: this.rd >= this.rute.def.lengde - 1, segmenter: this.segTider,
        serie: [...this.serie, Math.round(this.rd)], vanskelighet: this.rute.vanskelighet,
      } : null,
    };
  }
}
