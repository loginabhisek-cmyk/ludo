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

function playTone(freq, duration, type = 'sine', gain = 0.08, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const vol = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  vol.gain.setValueAtTime(0.0001, now);
  vol.gain.exponentialRampToValueAtTime(gain, now + 0.015);
  vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(vol);
  vol.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const sfx = {
  roll() {
    playTone(280, 0.06, 'triangle', 0.07, 0);
    playTone(360, 0.06, 'triangle', 0.07, 0.05);
    playTone(460, 0.08, 'triangle', 0.08, 0.1);
  },
  step() {
    playTone(520, 0.07, 'sine', 0.07, 0);
  },
  capture() {
    playTone(440, 0.09, 'sawtooth', 0.06, 0);
    playTone(660, 0.14, 'triangle', 0.08, 0.07);
  },
  home() {
    playTone(523.25, 0.1, 'sine', 0.08, 0);
    playTone(659.25, 0.1, 'sine', 0.08, 0.09);
    playTone(783.99, 0.16, 'sine', 0.09, 0.18);
  },
  win() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      playTone(f, 0.22, 'triangle', 0.09, idx * 0.1);
    });
  },
};
