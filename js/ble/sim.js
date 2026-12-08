// Simulert trener og puls – for å prøve appen uten utstyr (og for automatiske tester).
// Samme hendelser som FtmsTrainer: 'data' og 'hr'.

export class SimTrainer extends EventTarget {
  constructor({ ftp = 250, maxMinutePower = null, timeScale = 1 } = {}) {
    super();
    this.kind = 'sim';
    this.connected = false;
    this.hasTrainerHr = true;
    this.ftp = ftp;
    // Rytteren «gir seg» i ramptesten når målet passerer denne grensen.
    this.limit = maxMinutePower || Math.round(ftp / 0.75);
    this.timeScale = timeScale;
    this.mode = { kind: 'sim', grade: 0 };
    this.power = 0;
    this.cadence = 0;
    this.hr = 62;
    this.overLimitS = 0;
    this.pedaling = true;
    this.timer = null;
  }

  get name() { return 'Simulert trener'; }

  async connect() {
    this.connected = true;
    const dt = 0.25;
    this.timer = setInterval(() => this._tick(dt * this.timeScale), 250);
  }

  _tick(dt) {
    let target;
    if (this.mode.kind === 'erg') target = this.mode.watts;
    else target = this.pedaling ? this.ftp * 0.62 + this.mode.grade * 15 : 0;
    if (this.mode.kind === 'erg' && target > this.limit) this.overLimitS += dt; else this.overLimitS = Math.max(0, this.overLimitS - dt);
    const failing = this.overLimitS > 20;
    if (!this.pedaling || failing) target = failing ? target * 0.55 : 0;

    const k = 1 - Math.exp(-dt / 1.6);
    this.power += (target - this.power) * k;
    const noise = (Math.random() - 0.5) * Math.min(18, 4 + this.power * 0.03);
    const cadTarget = !this.pedaling ? 0 : failing ? 42 : 86 + (this.power > this.ftp * 1.1 ? 6 : 0);
    this.cadence += (cadTarget - this.cadence) * (1 - Math.exp(-dt / 1.2));
    const hrTarget = 62 + Math.min(130, (this.power / this.ftp) * 105);
    this.hr += (hrTarget - this.hr) * (1 - Math.exp(-dt / 28));

    const p = Math.max(0, Math.round(this.power + noise));
    const speed = speedFromPower(p); // km/t
    this.dispatchEvent(new CustomEvent('data', { detail: { power: p, cadence: Math.round(this.cadence), speed } }));
    this.dispatchEvent(new CustomEvent('hr', { detail: { hr: Math.round(this.hr), rr: [] } }));
  }

  async setTargetPower(w) { this.mode = { kind: 'erg', watts: Math.round(w) }; }
  async setSimulation(grade = 0) { this.mode = { kind: 'sim', grade }; }
  async reconnect() { if (!this.connected) await this.connect(); }
  disconnect() { clearInterval(this.timer); this.connected = false; }
}

/** Fart på flat vei fra effekt (km/t), enkel fysikkmodell: 80 kg system, CdA 0.32. */
export function speedFromPower(watts, { mass = 80, cda = 0.32, crr = 0.004, rho = 1.2 } = {}) {
  if (watts <= 0) return 0;
  // Løs P = v * (crr*m*g + 0.5*rho*cda*v^2) med Newton.
  let v = 8;
  const a = 0.5 * rho * cda;
  const b = crr * mass * 9.81;
  for (let i = 0; i < 20; i++) {
    const f = a * v ** 3 + b * v - watts;
    const df = 3 * a * v * v + b;
    v -= f / df;
    if (v < 0.1) v = 0.1;
  }
  return v * 3.6;
}
