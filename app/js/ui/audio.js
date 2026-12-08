// Korte lydsignaler laget med Web Audio (ingen lydfiler).
let ctx = null;
let enabled = true;

export function setSound(on) { enabled = on; }

/** Må kalles fra et klikk første gang (nettleserens regel for lyd). */
export function unlockAudio() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch { ctx = null; }
}

function beep(freq, dur, { gain = 0.18, type = 'sine', when = 0 } = {}) {
  if (!enabled || !ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const audio = {
  tick() { beep(880, 0.12); },
  go() { beep(1320, 0.28, { gain: 0.22 }); },
  done() { beep(660, 0.18); beep(880, 0.18, { when: 0.18 }); beep(1320, 0.4, { when: 0.36, gain: 0.22 }); },
  levelUp() { beep(784, 0.14); beep(1046, 0.14, { when: 0.12 }); beep(1568, 0.3, { when: 0.24 }); },
};
