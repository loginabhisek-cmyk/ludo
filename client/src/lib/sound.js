let audioCtx = null;
let muted = false;

try {
  muted = localStorage.getItem('ludo_arena_muted') === '1';
} catch {
  muted = false;
}

export function isSoundMuted() {
  return muted;
}

export function setSoundMuted(next) {
  muted = Boolean(next);
  try {
    localStorage.setItem('ludo_arena_muted', muted ? '1' : '0');
  } catch {
    // Ignore
  }
  return muted;
}

function getCtx() {
  if (muted || typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq, duration, type = 'sine', gain = 0.08, delay = 0, endFreq = null) {
  const ctx = getCtx();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const vol = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
  }
  vol.gain.setValueAtTime(0.0001, start);
  vol.gain.exponentialRampToValueAtTime(gain, start + 0.012);
  vol.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(vol);
  vol.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function clickBurst(delay = 0, centerFreq = 900, gain = 0.06) {
  const ctx = getCtx();
  if (!ctx) return;
  const size = Math.floor(ctx.sampleRate * 0.028);
  const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (size * 0.35));
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = centerFreq;
  filter.Q.value = 1.8;

  const vol = ctx.createGain();
  vol.gain.value = gain;

  src.connect(filter);
  filter.connect(vol);
  vol.connect(ctx.destination);
  src.start(ctx.currentTime + delay);
}

export const sfx = {
  uiClick() {
    tone(640, 0.04, 'sine', 0.04, 0, 520);
  },
  roll() {
    [0, 0.05, 0.105, 0.16, 0.22].forEach((d, i) => {
      clickBurst(d, 720 + i * 160, 0.09);
      tone(220 + i * 35, 0.04, 'triangle', 0.045, d);
    });
  },
  hop(stepIndex = 0) {
    const base = 420 + Math.min(stepIndex, 6) * 32;
    tone(base, 0.065, 'sine', 0.085, 0, base * 1.22);
    clickBurst(0, 1100, 0.03);
  },
  deploy() {
    tone(392, 0.09, 'triangle', 0.08, 0, 523.25);
    tone(659.25, 0.13, 'sine', 0.09, 0.06);
  },
  step() {
    tone(500, 0.065, 'sine', 0.075, 0);
  },
  capture() {
    tone(190, 0.14, 'sawtooth', 0.09, 0, 75);
    tone(780, 0.24, 'triangle', 0.08, 0.04, 240);
  },
  home() {
    tone(523.25, 0.12, 'sine', 0.09, 0);
    tone(659.25, 0.12, 'sine', 0.09, 0.07);
    tone(783.99, 0.16, 'sine', 0.09, 0.14);
    tone(1046.5, 0.24, 'triangle', 0.09, 0.21);
  },
  turnPing() {
    tone(587.33, 0.09, 'sine', 0.055, 0);
    tone(880, 0.14, 'sine', 0.055, 0.08);
  },
  forfeit() {
    tone(320, 0.14, 'sawtooth', 0.05, 0, 210);
    tone(240, 0.18, 'sawtooth', 0.05, 0.12, 150);
  },
  win() {
    [
      [523.25, 0],
      [659.25, 0.09],
      [783.99, 0.18],
      [1046.5, 0.28],
      [783.99, 0.42],
      [1046.5, 0.52],
    ].forEach(([f, d]) => tone(f, 0.24, 'triangle', 0.095, d));
  },
};
