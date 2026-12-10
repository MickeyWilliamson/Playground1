/**
 * Primal Color — Lightweight Procedural Web Audio Synthesizer
 * Zero external audio assets; clean tactile feedback with rate-limiting.
 */

export class SynthAudio {
  constructor() {
    this.ctx = null;
    this.volume = 0.45;
    this.muted = false;
    this.lastClashSoundAt = 0;
  }

  _ensureContext() {
    if (this.muted || this.volume <= 0.001) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val) || 0));
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  _tone(freq, duration, type = 'sine', gainScale = 0.25, delay = 0, freqEnd = null) {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    const peak = Math.max(0.0001, this.volume * gainScale);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSelectTick(chainCount = 1) {
    const base = 360 + Math.min(chainCount - 1, 5) * 65;
    this._tone(base, 0.075, 'triangle', 0.16, 0, base * 1.12);
  }

  playLaunch(chainLength = 1) {
    const base = 260 + Math.min(chainLength - 1, 4) * 55;
    this._tone(base, 0.13, 'triangle', 0.22, 0, base * 1.45);
  }

  playClash(shielded = false) {
    const nowMs = performance.now();
    if (nowMs - this.lastClashSoundAt < 52) return; // Rate-limit busy brawls
    this.lastClashSoundAt = nowMs;

    if (shielded) {
      this._tone(740, 0.09, 'sine', 0.14, 0, 960);
    } else {
      const pitch = 210 + Math.random() * 140;
      this._tone(pitch, 0.045, 'sine', 0.08, 0, pitch * 0.65);
    }
  }

  playCapture(isPlayer) {
    const notes = isPlayer ? [440, 554.37, 659.25] : [330, 392, 493.88];
    notes.forEach((n, idx) => {
      this._tone(n, 0.22, 'triangle', isPlayer ? 0.22 : 0.13, idx * 0.055);
    });
  }

  playVictory() {
    // Bright major-9th chord arpeggio
    const chord = [261.63, 329.63, 392.0, 493.88, 587.33];
    chord.forEach((n, idx) => {
      this._tone(n, 0.55, 'triangle', 0.24, idx * 0.07);
    });
  }

  playDefeat() {
    const notes = [329.63, 293.66, 246.94, 196.0];
    notes.forEach((n, idx) => {
      this._tone(n, 0.36, 'sawtooth', 0.12, idx * 0.09);
    });
  }

  ingestEvents(events, playerFaction) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'launch' && ev.faction === playerFaction) {
        this.playLaunch(ev.chainLength);
      } else if (ev.type === 'clash') {
        this.playClash(ev.shielded);
      } else if (ev.type === 'capture') {
        this.playCapture(ev.newOwner === playerFaction);
      } else if (ev.type === 'game_over') {
        if (ev.status === 'victory') this.playVictory();
        else this.playDefeat();
      }
    }
  }
}
