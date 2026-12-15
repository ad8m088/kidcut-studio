// Web Audio API synthesizer for built-in creator beats, Sound FX, and custom music tracks

import { mediaRegistry } from './state.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.videoGain = null;
    this.destNode = null;
    this.videoSources = new WeakMap();
    this.lastBeatStep = -1;
    this.customSource = null;
    this.triggeredSfx = new Set();
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.destNode = this.ctx.createMediaStreamDestination();

      // Music & Sound FX bus
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.65;
      this.masterGain.connect(this.ctx.destination);
      this.masterGain.connect(this.destNode);

      // Imported Video Voice / Sound bus (routed to BOTH preview speakers and export stream!)
      this.videoGain = this.ctx.createGain();
      this.videoGain.gain.value = 1.0;
      this.videoGain.connect(this.ctx.destination);
      this.videoGain.connect(this.destNode);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  connectVideoElement(videoEl) {
    if (!videoEl) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.videoGain) return;
    if (this.videoSources.has(videoEl)) return;
    try {
      const srcNode = ctx.createMediaElementSource(videoEl);
      srcNode.connect(this.videoGain);
      this.videoSources.set(videoEl, srcNode);
    } catch {
      // Element already connected or unsupported
    }
  }

  getAudioStream() {
    this.ensureContext();
    return this.destNode ? this.destNode.stream : null;
  }

  setVolume(musicVol, muted, videoVol = null) {
    if (!this.ctx) return;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : Math.max(0, Math.min(1, musicVol)),
        this.ctx.currentTime,
        0.02
      );
    }
    if (this.videoGain && videoVol !== null) {
      this.videoGain.gain.setTargetAtTime(
        muted ? 0 : Math.max(0, Math.min(1.5, videoVol)),
        this.ctx.currentTime,
        0.02
      );
    }
  }

  setVideoVolume(videoVol, muted) {
    if (!this.videoGain || !this.ctx) return;
    this.videoGain.gain.setTargetAtTime(
      muted ? 0 : Math.max(0, Math.min(1.5, videoVol)),
      this.ctx.currentTime,
      0.02
    );
  }

  resetPlaybackTracking() {
    this.lastBeatStep = -1;
    this.triggeredSfx.clear();
    this.stopCustomAudio();
  }

  startCustomAudio(state, offsetTime) {
    this.stopCustomAudio();
    if (!state.customAudioId || state.muted) return;
    const buffer = mediaRegistry.get(state.customAudioId);
    if (!buffer) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0.85;
    src.connect(gain);
    gain.connect(this.masterGain);
    const startAt = offsetTime % Math.max(0.1, buffer.duration);
    src.start(0, startAt);
    this.customSource = src;
  }

  stopCustomAudio() {
    if (this.customSource) {
      try {
        this.customSource.stop();
      } catch {
        // already stopped
      }
      this.customSource = null;
    }
  }

  async decodeAudioFile(file) {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    const arr = await file.arrayBuffer();
    return await ctx.decodeAudioData(arr);
  }

  // Called each animation frame while playing
  tick(state, time) {
    this.setVolume(state.musicVolume ?? 0.65, state.muted, state.videoVolume ?? 1.0);
    if (state.muted) return;

    // 1. Trigger scheduled timeline SFX
    for (const ev of state.sfxEvents) {
      if (time >= ev.time && time - ev.time < 0.12 && !this.triggeredSfx.has(ev.id)) {
        this.triggeredSfx.add(ev.id);
        this.playSfx(ev.type);
      }
    }

    // 2. Built-in procedural beat sequencer
    if (state.beatMode && state.beatMode !== 'off') {
      const bpm = state.bpm || 120;
      const stepDur = 60 / bpm / 2; // 8th notes
      const step = Math.floor(time / stepDur);
      if (step !== this.lastBeatStep) {
        this.lastBeatStep = step;
        this.triggerBeatStep(state.beatMode, step);
      }
    }
  }

  triggerBeatStep(mode, step) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const barStep = step % 8;

    // Kick drum
    if (barStep === 0 || barStep === 4 || (mode === 'hype' && barStep === 6)) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(mode === 'chill' ? 110 : 150, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
      gain.gain.setValueAtTime(0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    // Crisp hi-hat / snare
    if (barStep === 2 || barStep === 6 || (mode === 'arcade' && barStep % 2 === 1)) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(barStep === 2 || barStep === 6 ? 1900 : 4200, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.06);
    }

    // Melodic synth note
    const scales = {
      hype: [261.6, 311.1, 349.2, 392.0, 466.2, 523.3],
      arcade: [329.6, 392.0, 440.0, 523.3, 659.3, 523.3],
      chill: [220.0, 261.6, 293.7, 329.6, 392.0, 329.6],
    };
    const notes = scales[mode] || scales.hype;
    if (mode !== 'chill' || barStep % 2 === 0) {
      const freq = notes[step % notes.length];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = mode === 'arcade' ? 'square' : mode === 'chill' ? 'sine' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(mode === 'chill' ? 0.09 : 0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.17);
    }
  }

  playSfx(type) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (type === 'ding') {
      // Bright YouTube Subscribe notification bell ding
      [1046.5, 1567.98].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.05);
        gain.gain.setValueAtTime(0.28, now + i * 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55 + i * 0.05);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now + i * 0.05);
        osc.stop(now + 0.62);
      });
    } else if (type === 'boom') {
      // Deep gaming bass drop boom
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.45);
      gain.gain.setValueAtTime(0.65, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.55);
    } else if (type === 'whoosh') {
      // Fast sweep transition
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(1200, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.3);
      gain.gain.setValueAtTime(0.02, now);
      gain.gain.linearRampToValueAtTime(0.25, now + 0.13);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.34);
    } else if (type === 'horn') {
      // Fun creator hype horn
      [392, 493.88, 587.33].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.44);
      });
    }
  }
}
