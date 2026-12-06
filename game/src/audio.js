// Synthesised sound, no audio files: a tiny WebAudio helper. Everything is a
// short oscillator blip, started on the first user gesture (browsers block
// audio before one). Mute toggles the master gain.
export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, dur, type, slideTo) {
    if (muted || !ensure()) return;
    try {
      if (ctx.state === 'suspended') void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      gain.gain.setValueAtTime(0.9, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    } catch {
      // Audio is decoration: never let it break the game.
    }
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
    scan() {
      tone(880, 0.35, 'sine', 1320);
    },
    pickup() {
      tone(660, 0.12, 'triangle');
      setTimeout(() => tone(990, 0.18, 'triangle'), 90);
    },
    dock() {
      tone(392, 0.15, 'triangle');
      setTimeout(() => tone(523, 0.2, 'triangle'), 120);
    },
    hit() {
      tone(160, 0.25, 'sawtooth', 60);
    },
    complete() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle'), i * 140));
    },
    over() {
      [330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'sawtooth'), i * 180));
    },
  };
}
