/**
 * AQUARIA — Stage 5: Procedural Ambient Underwater Audio System
 * Generates a subtle, warm, non-repetitive deep-ocean soundscape entirely via
 * the Web Audio API:
 *   1. Layered low-frequency sub-harmonic hum with gentle slow filter breathing
 *   2. Filtered brown-noise water bed mimicking distant pelagic currents
 *   3. Occasional softly filtered bubble blips & resonant deep-water swells
 *
 * Designed for low CPU load, lazy context creation on explicit user gesture,
 * zero duplicate AudioContexts or sources, and graceful autoplay/suspend handling.
 */

function clamp01(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0.45;
  return Math.round(Math.max(0, Math.min(1, num)) * 100) / 100;
}

export class AudioSystem {
  /**
   * @param {{ enabled?: boolean, muted?: boolean, volume?: number, onChange?: (state: object) => void }} [options]
   */
  constructor(options = {}) {
    this.enabled = Boolean(options.enabled ?? false);
    this.muted = Boolean(options.muted ?? true);
    this.volume = clamp01(options.volume ?? 0.45);
    this.onChange = options.onChange || null;

    // External lifecycle flags (simulation pause & background tab).
    this._simPaused = false;
    this._tabHidden = false;
    this._disposed = false;

    // Lazily created single Web Audio context & graph nodes.
    /** @type {AudioContext | null} */
    this._ctx = null;
    this._masterGain = null;
    this._textureBus = null;
    this._sourcesBuilt = false;
    this._continuousSources = [];
    this._contextCount = 0;

    // Non-repetitive occasional environmental texture scheduler.
    this._textureTimer = null;
    this._activeTextures = 0;

    // True when user previously enabled sound before reload, awaiting gesture unlock.
    this._awaitingGesture = this.enabled && !this.muted;
  }

  /**
   * Ensure a single AudioContext and procedural graph exist (never duplicates).
   * Must only be called from an explicit user interaction when enabling playback.
   */
  _ensureGraph() {
    if (this._disposed) return false;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this._ctx || this._ctx.state === 'closed') {
      try {
        this._ctx = new AudioCtx({ latencyHint: 'playback' });
        this._contextCount += 1;
        this._sourcesBuilt = false;
        this._continuousSources = [];
      } catch {
        return false;
      }
    }

    if (this._sourcesBuilt) return true;

    const ctx = this._ctx;

    // Master output gain (starts silent to prevent any pop on creation).
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0, ctx.currentTime);
    masterGain.connect(ctx.destination);
    this._masterGain = masterGain;

    // Gentle master low-pass warmth cap keeping everything softly submerged.
    const warmthFilter = ctx.createBiquadFilter();
    warmthFilter.type = 'lowpass';
    warmthFilter.frequency.setValueAtTime(920, ctx.currentTime);
    warmthFilter.Q.setValueAtTime(0.6, ctx.currentTime);
    warmthFilter.connect(masterGain);

    // -------------------------------------------------------------------------
    // Layer 1: Soft low-frequency underwater hum (detuned pair + warm fifth)
    // -------------------------------------------------------------------------
    const droneBus = ctx.createGain();
    droneBus.gain.setValueAtTime(0.11, ctx.currentTime);

    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.setValueAtTime(145, ctx.currentTime);
    droneFilter.Q.setValueAtTime(1.1, ctx.currentTime);

    // Very slow filter breathing LFO (~22 s cycle).
    const droneLfo = ctx.createOscillator();
    const droneLfoGain = ctx.createGain();
    droneLfo.type = 'sine';
    droneLfo.frequency.setValueAtTime(0.045, ctx.currentTime);
    droneLfoGain.gain.setValueAtTime(34, ctx.currentTime);
    droneLfo.connect(droneLfoGain);
    droneLfoGain.connect(droneFilter.frequency);

    const subA = ctx.createOscillator();
    subA.type = 'sine';
    subA.frequency.setValueAtTime(54, ctx.currentTime);
    const subAGain = ctx.createGain();
    subAGain.gain.setValueAtTime(0.55, ctx.currentTime);

    const subB = ctx.createOscillator();
    subB.type = 'sine';
    subB.frequency.setValueAtTime(54.7, ctx.currentTime);
    const subBGain = ctx.createGain();
    subBGain.gain.setValueAtTime(0.45, ctx.currentTime);

    const fifth = ctx.createOscillator();
    fifth.type = 'triangle';
    fifth.frequency.setValueAtTime(81, ctx.currentTime);
    const fifthGain = ctx.createGain();
    fifthGain.gain.setValueAtTime(0.18, ctx.currentTime);

    subA.connect(subAGain);
    subAGain.connect(droneFilter);
    subB.connect(subBGain);
    subBGain.connect(droneFilter);
    fifth.connect(fifthGain);
    fifthGain.connect(droneFilter);

    droneFilter.connect(droneBus);
    droneBus.connect(warmthFilter);

    // -------------------------------------------------------------------------
    // Layer 2: Filtered procedural brown-noise current wash
    // -------------------------------------------------------------------------
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 6;
    const noiseBuffer = ctx.createBuffer(1, length, sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.024 * white) / 1.024;
      data[i] = lastOut * 2.8;
    }
    // Short crossfade at loop seam to prevent any audible click.
    const fadeLen = Math.min(2048, Math.floor(length * 0.04));
    for (let i = 0; i < fadeLen; i++) {
      const t = i / fadeLen;
      data[i] = data[i] * t + data[length - fadeLen + i] * (1 - t);
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    const currentFilter = ctx.createBiquadFilter();
    currentFilter.type = 'lowpass';
    currentFilter.frequency.setValueAtTime(240, ctx.currentTime);
    currentFilter.Q.setValueAtTime(0.85, ctx.currentTime);

    const currentLfo = ctx.createOscillator();
    const currentLfoGain = ctx.createGain();
    currentLfo.type = 'sine';
    currentLfo.frequency.setValueAtTime(0.068, ctx.currentTime);
    currentLfoGain.gain.setValueAtTime(75, ctx.currentTime);
    currentLfo.connect(currentLfoGain);
    currentLfoGain.connect(currentFilter.frequency);

    const currentGain = ctx.createGain();
    currentGain.gain.setValueAtTime(0.24, ctx.currentTime);

    noiseSrc.connect(currentFilter);
    currentFilter.connect(currentGain);
    currentGain.connect(warmthFilter);

    // Subtle secondary mid-band shimmer for airy deep-water motion.
    const shimmerFilter = ctx.createBiquadFilter();
    shimmerFilter.type = 'bandpass';
    shimmerFilter.frequency.setValueAtTime(420, ctx.currentTime);
    shimmerFilter.Q.setValueAtTime(1.4, ctx.currentTime);

    const shimmerLfo = ctx.createOscillator();
    const shimmerLfoGain = ctx.createGain();
    shimmerLfo.type = 'sine';
    shimmerLfo.frequency.setValueAtTime(0.032, ctx.currentTime);
    shimmerLfoGain.gain.setValueAtTime(120, ctx.currentTime);
    shimmerLfo.connect(shimmerLfoGain);
    shimmerLfoGain.connect(shimmerFilter.frequency);

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.045, ctx.currentTime);

    noiseSrc.connect(shimmerFilter);
    shimmerFilter.connect(shimmerGain);
    shimmerGain.connect(warmthFilter);

    // Dedicated bus for occasional transient textures (bubbles & distant swells).
    const textureBus = ctx.createGain();
    textureBus.gain.setValueAtTime(0.65, ctx.currentTime);
    textureBus.connect(warmthFilter);
    this._textureBus = textureBus;

    // Start all continuous sources exactly once.
    const sources = [subA, subB, fifth, noiseSrc, droneLfo, currentLfo, shimmerLfo];
    const now = ctx.currentTime;
    for (let i = 0; i < sources.length; i++) {
      sources[i].start(now);
    }

    this._continuousSources = sources;
    this._sourcesBuilt = true;
    return true;
  }

  _shouldBeAudible() {
    return !this._disposed && this.enabled && !this.muted && !this._simPaused && !this._tabHidden;
  }

  _applyGainAndState(allowCreate = false) {
    if (this._disposed) return;

    const wantAudible = this._shouldBeAudible();
    if (wantAudible && allowCreate) {
      if (!this._ensureGraph()) {
        this._emitChange();
        return;
      }
      this._awaitingGesture = false;
    }

    if (!this._ctx || !this._masterGain) {
      if (!wantAudible) {
        this._stopTextureScheduler();
      }
      this._emitChange();
      return;
    }

    const ctx = this._ctx;
    const now = ctx.currentTime;

    if (wantAudible) {
      if (ctx.state === 'suspended') {
        ctx
          .resume()
          .then(() => {
            if (this._shouldBeAudible() && this._ctx === ctx) {
              this._awaitingGesture = false;
              this._masterGain.gain.setTargetAtTime(this.volume, ctx.currentTime, 0.08);
              this._startTextureScheduler();
            }
            this._emitChange();
          })
          .catch(() => {
            this._awaitingGesture = true;
            this._emitChange();
          });
      } else {
        this._awaitingGesture = false;
        this._masterGain.gain.setTargetAtTime(this.volume, now, 0.08);
        this._startTextureScheduler();
      }
    } else {
      // Smoothly ramp to silence, stop texture scheduler, and suspend context to save CPU.
      this._stopTextureScheduler();
      this._masterGain.gain.setTargetAtTime(0, now, 0.05);
      if (ctx.state === 'running' && (!this.enabled || this.muted || this._simPaused || this._tabHidden)) {
        // Delay suspend slightly after ramp so audio fades without a hard click.
        const targetCtx = ctx;
        window.setTimeout(() => {
          if (
            !this._disposed &&
            this._ctx === targetCtx &&
            !this._shouldBeAudible() &&
            targetCtx.state === 'running'
          ) {
            targetCtx.suspend().catch(() => {});
          }
          this._emitChange();
        }, 120);
      }
    }

    this._emitChange();
  }

  _startTextureScheduler() {
    if (this._textureTimer !== null || !this._shouldBeAudible() || !this._ctx) return;

    const scheduleNext = () => {
      if (!this._shouldBeAudible() || !this._ctx || this._ctx.state !== 'running') {
        this._textureTimer = null;
        return;
      }
      // Natural non-repetitive gap: 5 to 12.5 seconds between distant textures.
      const delayMs = 5000 + Math.random() * 7500;
      this._textureTimer = window.setTimeout(() => {
        this._textureTimer = null;
        if (this._shouldBeAudible() && this._ctx && this._ctx.state === 'running') {
          this._spawnAmbientTexture();
          scheduleNext();
        }
      }, delayMs);
    };

    scheduleNext();
  }

  _stopTextureScheduler() {
    if (this._textureTimer !== null) {
      window.clearTimeout(this._textureTimer);
      this._textureTimer = null;
    }
  }

  _spawnAmbientTexture() {
    const ctx = this._ctx;
    if (!ctx || !this._textureBus || ctx.state !== 'running') return;

    if (Math.random() < 0.65) {
      // Soft muffled distant bubble blip cluster (1–2 gentle droplets).
      const count = Math.random() < 0.45 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const start = ctx.currentTime + i * (0.14 + Math.random() * 0.16);
        const dur = 0.16 + Math.random() * 0.14;
        const startFreq = 220 + Math.random() * 140;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(startFreq, start);
        osc.frequency.exponentialRampToValueAtTime(startFreq * 1.9, start + dur);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(680, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.045 + Math.random() * 0.025, start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this._textureBus);

        this._activeTextures += 1;
        osc.onended = () => {
          this._activeTextures = Math.max(0, this._activeTextures - 1);
          osc.disconnect();
          filter.disconnect();
          gain.disconnect();
        };

        osc.start(start);
        osc.stop(start + dur + 0.02);
      }
    } else {
      // Soft distant harmonic abyssal swell (~3.6 s gentle resonance).
      const start = ctx.currentTime;
      const dur = 3.2 + Math.random() * 1.4;
      const baseFreq = 118 + Math.random() * 54;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.24, start + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.88, start + dur);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.032, start + dur * 0.4);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this._textureBus);

      this._activeTextures += 1;
      osc.onended = () => {
        this._activeTextures = Math.max(0, this._activeTextures - 1);
        osc.disconnect();
        filter.disconnect();
        gain.disconnect();
      };

      osc.start(start);
      osc.stop(start + dur + 0.05);
    }
  }

  /**
   * Explicitly enable or disable ambient sound (Play/Pause control).
   * Enabling from a user gesture also unmutes if currently muted so the user
   * immediately hears soft ocean ambience.
   */
  setEnabled(enabled, fromUserGesture = true) {
    this.enabled = Boolean(enabled);
    if (this.enabled && fromUserGesture && this.muted) {
      this.muted = false;
    }
    this._applyGainAndState(fromUserGesture && this.enabled);
  }

  toggleEnabled() {
    this.setEnabled(!this.enabled, true);
    return this.enabled;
  }

  /**
   * Mute or unmute ambient output without tearing down the audio graph.
   */
  setMuted(muted, fromUserGesture = true) {
    this.muted = Boolean(muted);
    if (!this.muted && !this.enabled && fromUserGesture) {
      this.enabled = true;
    }
    this._applyGainAndState(fromUserGesture && !this.muted);
  }

  toggleMute() {
    this.setMuted(!this.muted, true);
    return this.muted;
  }

  /**
   * Adjust master ambient volume (0.0–1.0). Smoothly ramps gain if active.
   */
  setVolume(value) {
    this.volume = clamp01(value);
    if (this._ctx && this._masterGain && this._shouldBeAudible() && this._ctx.state === 'running') {
      this._masterGain.gain.setTargetAtTime(this.volume, this._ctx.currentTime, 0.05);
    }
    this._emitChange();
    return this.volume;
  }

  /**
   * Synchronize audio playback with simulation pause state (Space button).
   */
  setSimulationPaused(paused) {
    this._simPaused = Boolean(paused);
    this._applyGainAndState(false);
  }

  /**
   * Synchronize audio playback with browser tab visibility.
   */
  setTabHidden(hidden) {
    this._tabHidden = Boolean(hidden);
    this._applyGainAndState(false);
  }

  /**
   * Return human-readable status label + detailed diagnostic flags for UI & QA.
   */
  getState() {
    let label = 'Off';
    if (!this.enabled) {
      label = 'Off';
    } else if (this.muted) {
      label = 'Muted';
    } else if (this._simPaused) {
      label = 'Paused';
    } else if (this._tabHidden) {
      label = 'Idle';
    } else if (this._awaitingGesture || !this._ctx || this._ctx.state === 'suspended') {
      label = 'Ready';
    } else if (this._ctx.state === 'running') {
      label = 'Playing';
    }

    return {
      enabled: this.enabled,
      muted: this.muted,
      volume: this.volume,
      label,
      isPlaying: this._shouldBeAudible() && this._ctx?.state === 'running',
      awaitingGesture: this._awaitingGesture,
      contextCreated: Boolean(this._ctx),
      contextCount: this._contextCount,
      contextState: this._ctx ? this._ctx.state : 'idle',
      continuousSourceCount: this._continuousSources.length,
      activeTextureCount: this._activeTextures,
      textureTimerActive: this._textureTimer !== null,
    };
  }

  _emitChange() {
    if (this.onChange) {
      this.onChange(this.getState());
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._stopTextureScheduler();

    for (let i = 0; i < this._continuousSources.length; i++) {
      try {
        this._continuousSources[i].stop();
      } catch {
        // Already stopped.
      }
      try {
        this._continuousSources[i].disconnect();
      } catch {
        // Already disconnected.
      }
    }
    this._continuousSources = [];
    this._sourcesBuilt = false;

    if (this._ctx && this._ctx.state !== 'closed') {
      this._ctx.close().catch(() => {});
    }
    this._ctx = null;
    this._masterGain = null;
    this._textureBus = null;
  }
}
