/**
 * AQUARIA — Application Entry Point
 * Wires the Aquarium simulation engine to the restrained DOM controls and
 * handles throttled telemetry updates without touching the DOM per frame.
 */

import './style.css';
import { Aquarium } from './engine/Aquarium.js';
import { FishSystem } from './systems/FishSystem.js';
import { JellyfishSystem } from './systems/JellyfishSystem.js';
import { FeedingSystem } from './systems/FeedingSystem.js';
import { SelectionSystem } from './systems/SelectionSystem.js';
import { AudioSystem } from './systems/AudioSystem.js';
import { PhotographySystem } from './systems/PhotographySystem.js';
import { FishProfile } from './ui/FishProfile.js';
import {
  DEFAULT_PREFERENCES,
  clearPreferences,
  loadPreferences,
  savePreferences,
} from './utils/Preferences.js';

const PAUSE_ICON = `
  <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="6" y="4" width="4" height="16" rx="1" />
    <rect x="14" y="4" width="4" height="16" rx="1" />
  </svg>
`;

const PLAY_ICON = `
  <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polygon points="7 4 19 12 7 20 7 4" />
  </svg>
`;

const SOUND_OFF_ICON = `
  <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
  <line x1="22" x2="16" y1="9" y2="15" />
  <line x1="16" x2="22" y1="9" y2="15" />
`;

const SOUND_ON_ICON = `
  <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
  <path d="M16 9a5 5 0 0 1 0 6" />
  <path d="M19.364 18.364a9 9 0 0 0 0-12.728" />
`;

function bootstrap() {
  const appShell = document.getElementById('app');
  const stage = document.getElementById('aquarium-stage');
  const canvas = document.getElementById('aquarium-canvas');

  if (!appShell || !stage || !(canvas instanceof HTMLCanvasElement)) {
    return;
  }

  const loaded = loadPreferences();
  const initialPrefs = loaded.prefs;

  const statZone = document.getElementById('stat-zone');
  const statFps = document.getElementById('stat-fps');
  const liveStatus = document.getElementById('live-status');
  const liveLabel = document.getElementById('live-label');

  const lightingButtons = Array.from(document.querySelectorAll('[data-lighting]'));
  const intensitySlider = document.getElementById('lighting-intensity');
  const intensityValue = document.getElementById('lighting-intensity-value');
  const raysBtn = document.getElementById('btn-rays');
  const currentBtn = document.getElementById('btn-current');
  const currentLabel = document.getElementById('current-label');
  const soundBtn = document.getElementById('btn-sound');
  const soundSvg = document.getElementById('icon-sound-svg');
  const settingsBtn = document.getElementById('btn-settings');
  const pauseBtn = document.getElementById('btn-pause');
  const fullscreenBtn = document.getElementById('btn-fullscreen');
  const hudBtn = document.getElementById('btn-hud');
  const hudRestoreBtn = document.getElementById('btn-hud-restore');

  // Settings panel elements.
  const settingsPanel = document.getElementById('settings-panel');
  const settingsClose = document.getElementById('settings-close');
  const settingsAudioStatus = document.getElementById('settings-audio-status');
  const settingsAudioLabel = document.getElementById('settings-audio-label');
  const settingsSoundToggle = document.getElementById('settings-sound-toggle');
  const settingsSoundMute = document.getElementById('settings-sound-mute');
  const settingsVolume = document.getElementById('settings-volume');
  const settingsVolumeValue = document.getElementById('settings-volume-value');
  const settingsLightingButtons = Array.from(document.querySelectorAll('[data-settings-lighting]'));
  const settingsIntensity = document.getElementById('settings-intensity');
  const settingsIntensityValue = document.getElementById('settings-intensity-value');
  const settingsDriftButtons = Array.from(document.querySelectorAll('[data-settings-drift]'));
  const settingsRaysBtn = document.getElementById('settings-rays');
  const settingsResetBtn = document.getElementById('settings-reset');

  // Stage 6: Photography Mode elements.
  const photoBtn = document.getElementById('btn-photo');
  const photoBar = document.getElementById('photo-bar');
  const photoCaptureBtn = document.getElementById('btn-photo-capture');
  const photoExitBtn = document.getElementById('btn-photo-exit');
  const photoFlash = document.getElementById('photo-flash');
  const photoStatus = document.getElementById('photo-status');

  let hudHidden = false;
  let settingsOpen = false;
  let photoModeActive = false;
  let suppressSelectionOutline = false;
  let photoStatusTimer = null;
  let readyForPersistence = false;

  const persistCurrentPreferences = () => {
    if (!readyForPersistence) return;
    const aqState = aquarium.getState();
    const audioState = audioSystem.getState();
    savePreferences({
      lightingPreset: aqState.lighting,
      lightingIntensity: aqState.lightingIntensity,
      raysEnabled: aqState.raysEnabled,
      driftMode: aqState.currentMode?.id || 'gentle',
      soundEnabled: audioState.enabled,
      soundMuted: audioState.muted,
      soundVolume: audioState.volume,
    });
  };

  const syncAudioUi = (audioState) => {
    const activeAudible = audioState.enabled && !audioState.muted;

    if (soundBtn) {
      soundBtn.classList.toggle('is-playing', audioState.isPlaying);
      soundBtn.classList.toggle('is-ready', activeAudible && !audioState.isPlaying);
      soundBtn.setAttribute('aria-pressed', String(activeAudible));
      soundBtn.setAttribute(
        'aria-label',
        activeAudible ? 'Mute ambient sound' : 'Enable ambient sound'
      );
      soundBtn.setAttribute('title', `Ambient sound: ${audioState.label}`);
    }

    if (soundSvg) {
      soundSvg.innerHTML = activeAudible ? SOUND_ON_ICON : SOUND_OFF_ICON;
    }

    if (settingsAudioStatus) {
      settingsAudioStatus.classList.toggle('is-playing', audioState.isPlaying);
    }

    if (settingsAudioLabel) {
      settingsAudioLabel.textContent = audioState.label;
    }

    if (settingsSoundToggle) {
      settingsSoundToggle.textContent = audioState.enabled ? 'Pause Sound' : 'Play Sound';
      settingsSoundToggle.setAttribute('aria-pressed', String(audioState.enabled));
    }

    if (settingsSoundMute) {
      settingsSoundMute.textContent = audioState.muted ? 'Unmute' : 'Mute';
      settingsSoundMute.setAttribute('aria-pressed', String(audioState.muted));
    }

    const volPct = Math.round(audioState.volume * 100);
    if (settingsVolume instanceof HTMLInputElement && Math.abs(Number(settingsVolume.value) - audioState.volume) > 0.005) {
      settingsVolume.value = String(audioState.volume);
    }
    if (settingsVolumeValue) {
      settingsVolumeValue.textContent = `${volPct}%`;
    }
  };

  const syncUi = (state) => {
    if (statZone) {
      statZone.textContent = state.zoneLabel;
    }

    if (liveStatus && liveLabel) {
      liveStatus.classList.toggle('is-paused', state.paused);
      liveLabel.textContent = state.paused ? 'PAUSED' : 'LIVE';
    }

    for (const btn of lightingButtons) {
      const active = btn.getAttribute('data-lighting') === state.lighting;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    for (const btn of settingsLightingButtons) {
      const active = btn.getAttribute('data-settings-lighting') === state.lighting;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    if (typeof state.lightingIntensity === 'number') {
      const pct = Math.round(state.lightingIntensity * 100);
      if (intensitySlider instanceof HTMLInputElement && Number(intensitySlider.value) !== state.lightingIntensity) {
        intensitySlider.value = String(state.lightingIntensity);
      }
      if (intensityValue) {
        intensityValue.textContent = `${pct}%`;
      }
      if (settingsIntensity instanceof HTMLInputElement && Number(settingsIntensity.value) !== state.lightingIntensity) {
        settingsIntensity.value = String(state.lightingIntensity);
      }
      if (settingsIntensityValue) {
        settingsIntensityValue.textContent = `${pct}%`;
      }
    }

    if (raysBtn) {
      raysBtn.setAttribute('aria-pressed', String(state.raysEnabled));
    }
    if (settingsRaysBtn) {
      settingsRaysBtn.textContent = state.raysEnabled ? 'On' : 'Off';
      settingsRaysBtn.setAttribute('aria-pressed', String(state.raysEnabled));
    }

    if (currentLabel && state.currentMode) {
      currentLabel.textContent = state.currentMode.label;
    }

    for (const btn of settingsDriftButtons) {
      const active = btn.getAttribute('data-settings-drift') === state.currentMode?.id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    if (pauseBtn) {
      pauseBtn.setAttribute('aria-pressed', String(state.paused));
      pauseBtn.setAttribute('aria-label', state.paused ? 'Resume simulation' : 'Pause simulation');
      pauseBtn.setAttribute('title', state.paused ? 'Resume simulation (Space)' : 'Pause simulation (Space)');
      pauseBtn.innerHTML = state.paused ? PLAY_ICON : PAUSE_ICON;
    }
  };

  const setSettingsOpen = (open) => {
    settingsOpen = Boolean(open);
    if (settingsPanel) {
      settingsPanel.classList.toggle('is-open', settingsOpen);
      settingsPanel.setAttribute('aria-hidden', String(!settingsOpen));
    }
    if (settingsBtn) {
      settingsBtn.setAttribute('aria-expanded', String(settingsOpen));
    }
    if (settingsOpen) {
      selectionSystem.clear();
    }
  };

  const setHudHidden = (hidden) => {
    hudHidden = hidden;
    appShell.classList.toggle('is-hud-hidden', hudHidden);
    if (hudHidden && settingsOpen) {
      setSettingsOpen(false);
    }
    if (hudBtn) {
      hudBtn.setAttribute('aria-pressed', String(hudHidden));
    }
    if (hudRestoreBtn) {
      hudRestoreBtn.hidden = !hudHidden;
    }
  };

  const clearPhotoStatus = () => {
    if (photoStatusTimer !== null) {
      window.clearTimeout(photoStatusTimer);
      photoStatusTimer = null;
    }
    if (photoStatus) {
      photoStatus.hidden = true;
      photoStatus.textContent = '';
      photoStatus.classList.remove('is-error');
    }
  };

  const showPhotoStatus = (message, isError = false) => {
    if (!photoStatus) return;
    if (photoStatusTimer !== null) {
      window.clearTimeout(photoStatusTimer);
      photoStatusTimer = null;
    }
    photoStatus.textContent = message;
    photoStatus.classList.toggle('is-error', isError);
    photoStatus.hidden = false;
    photoStatusTimer = window.setTimeout(() => {
      photoStatusTimer = null;
      if (photoStatus) {
        photoStatus.hidden = true;
        photoStatus.classList.remove('is-error');
      }
    }, isError ? 4200 : 3200);
  };

  const triggerShutterFlash = () => {
    if (!photoFlash) return;
    photoFlash.classList.remove('is-flashing');
    // Force reflow so rapid repeated captures re-trigger the CSS pulse.
    void photoFlash.offsetWidth;
    photoFlash.classList.add('is-flashing');
  };

  const setPhotoMode = (active) => {
    const next = Boolean(active);
    if (next === photoModeActive) return;
    photoModeActive = next;
    appShell.classList.toggle('is-photo-mode', photoModeActive);

    if (photoModeActive && settingsOpen) {
      setSettingsOpen(false);
    }

    if (photoBtn) {
      photoBtn.setAttribute('aria-pressed', String(photoModeActive));
    }
    if (photoBar) {
      photoBar.hidden = !photoModeActive;
    }
    if (photoModeActive) {
      canvas.style.cursor = 'default';
    } else {
      clearPhotoStatus();
      photoFlash?.classList.remove('is-flashing');
    }

    if (aquarium.getState().paused) {
      aquarium._renderFrame();
    }
  };

  const triggerPhotoCapture = async () => {
    if (photoCaptureBtn instanceof HTMLButtonElement) {
      photoCaptureBtn.disabled = true;
    }

    try {
      const result = await photographySystem.capture(canvas, {
        renderCleanFrame: () => {
          suppressSelectionOutline = true;
          try {
            aquarium._renderFrame();
          } finally {
            suppressSelectionOutline = false;
          }
        },
      });

      if (result.ok) {
        triggerShutterFlash();
        showPhotoStatus(`Saved ${result.width} \u00d7 ${result.height} PNG`);
      } else {
        showPhotoStatus(`Capture failed: ${result.error}`, true);
      }
      return result;
    } finally {
      if (photoCaptureBtn instanceof HTMLButtonElement) {
        photoCaptureBtn.disabled = false;
      }
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await appShell.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Gracefully ignore if browser/iframe restricts fullscreen requests.
    }
  };

  // Stage 5: Initialize AudioSystem strictly from preferences (no AudioContext created yet).
  const audioSystem = new AudioSystem({
    enabled: initialPrefs.soundEnabled,
    muted: initialPrefs.soundMuted,
    volume: initialPrefs.soundVolume,
    onChange: (audioState) => {
      syncAudioUi(audioState);
    },
  });

  const aquarium = new Aquarium(canvas, stage, {
    initialPreferences: initialPrefs,
    onStats: ({ fps }) => {
      if (statFps) {
        statFps.textContent = `${fps} fps`;
      }
    },
    onStateChange: syncUi,
    onPauseChange: (paused) => {
      audioSystem.setSimulationPaused(paused);
    },
    onVisibilityChange: (hidden) => {
      audioSystem.setTabHidden(hidden);
    },
  });

  // Stage 2, 3 & 6: Register aquatic life, feeding, selection, and capture systems.
  const jellyfishSystem = new JellyfishSystem(aquarium);
  const fishSystem = new FishSystem(aquarium);
  const feedingSystem = new FeedingSystem(fishSystem);
  const photographySystem = new PhotographySystem();

  const fishProfile = new FishProfile(appShell, () => {
    selectionSystem.clear();
  });

  const selectionSystem = new SelectionSystem(fishSystem, (fish) => {
    if (fish && settingsOpen) {
      setSettingsOpen(false);
    }
    fishProfile.update(fish);
    if (aquarium.getState().paused) {
      aquarium._renderFrame();
    }
  });

  aquarium.registerSystem('backEntities', {
    update: (dt, aq) => jellyfishSystem.update(dt, aq),
    render: (ctx, elapsed, aq) => jellyfishSystem.renderLayer(ctx, 'back', elapsed, aq),
  });
  aquarium.registerSystem('backEntities', {
    update: (dt, aq) => fishSystem.update(dt, aq),
    render: (ctx, elapsed, aq) =>
      fishSystem.renderLayer(
        ctx,
        'back',
        elapsed,
        aq,
        photoModeActive || suppressSelectionOutline ? null : selectionSystem.selectedFish
      ),
  });
  aquarium.registerSystem('primaryEntities', {
    render: (ctx, elapsed, aq) => jellyfishSystem.renderLayer(ctx, 'primary', elapsed, aq),
  });
  aquarium.registerSystem('primaryEntities', {
    render: (ctx, elapsed, aq) =>
      fishSystem.renderLayer(
        ctx,
        'primary',
        elapsed,
        aq,
        photoModeActive || suppressSelectionOutline ? null : selectionSystem.selectedFish
      ),
  });
  aquarium.registerSystem('foregroundEffects', {
    update: (dt, aq) => feedingSystem.update(dt, aq),
    render: (ctx, elapsed, aq) => feedingSystem.render(ctx, elapsed, aq),
  });

  // Expose systems on window.__AQUARIA__ for debugging & QA inspection.
  aquarium.systems = {
    fish: fishSystem,
    jellyfish: jellyfishSystem,
    feeding: feedingSystem,
    selection: selectionSystem,
    profile: fishProfile,
    audio: audioSystem,
    photography: photographySystem,
  };
  aquarium.preferencesStatus = loaded.status;

  // Prevent pointer events inside overlays from falling through to the canvas.
  settingsPanel?.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
  });
  photoBar?.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
  });

  // Unified pointer interaction priority:
  // 1. UI controls / settings / profile panel take priority
  // 2. If settings is open, tapping empty water closes settings cleanly
  // 3. Clicking/tapping a fish selects it (or deselects if already selected)
  // 4. Clicking/tapping empty aquarium water releases food
  const getCanvasPoint = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (photoModeActive) return;

    if (settingsOpen) {
      setSettingsOpen(false);
    }

    const { x, y } = getCanvasPoint(event);
    const tier = aquarium.performance.qualityTier;
    const result = selectionSystem.handlePointer(x, y, tier);

    if (result === 'empty') {
      feedingSystem.dropFood(
        x,
        y,
        aquarium.renderer.width,
        aquarium.renderer.height,
        (px) => aquarium.environment.getSeabedY(px)
      );
      if (aquarium.getState().paused) {
        aquarium._renderFrame();
      }
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    if (photoModeActive) {
      canvas.style.cursor = 'default';
      return;
    }
    const { x, y } = getCanvasPoint(event);
    const hit = selectionSystem.hitTest(x, y, aquarium.performance.qualityTier);
    canvas.style.cursor = hit ? 'pointer' : 'default';
  });

  // Wire main control bar.
  for (const btn of lightingButtons) {
    btn.addEventListener('click', () => {
      const preset = btn.getAttribute('data-lighting');
      if (preset) {
        aquarium.setLightingPreset(preset);
        persistCurrentPreferences();
      }
    });
  }

  intensitySlider?.addEventListener('input', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      aquarium.setLightingIntensity(parseFloat(target.value));
      persistCurrentPreferences();
    }
  });

  raysBtn?.addEventListener('click', () => {
    aquarium.toggleLightRays();
    persistCurrentPreferences();
  });

  currentBtn?.addEventListener('click', () => {
    aquarium.cycleCurrent();
    persistCurrentPreferences();
  });

  soundBtn?.addEventListener('click', () => {
    const st = audioSystem.getState();
    if (!st.enabled || st.muted || st.awaitingGesture) {
      audioSystem.setEnabled(true, true);
      audioSystem.setMuted(false, true);
    } else {
      audioSystem.setMuted(true, true);
    }
    persistCurrentPreferences();
  });

  settingsBtn?.addEventListener('click', () => {
    setSettingsOpen(!settingsOpen);
  });

  settingsClose?.addEventListener('click', () => {
    setSettingsOpen(false);
  });

  // Wire settings panel controls.
  settingsSoundToggle?.addEventListener('click', () => {
    audioSystem.toggleEnabled();
    persistCurrentPreferences();
  });

  settingsSoundMute?.addEventListener('click', () => {
    audioSystem.toggleMute();
    persistCurrentPreferences();
  });

  settingsVolume?.addEventListener('input', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      audioSystem.setVolume(parseFloat(target.value));
      persistCurrentPreferences();
    }
  });

  for (const btn of settingsLightingButtons) {
    btn.addEventListener('click', () => {
      const preset = btn.getAttribute('data-settings-lighting');
      if (preset) {
        aquarium.setLightingPreset(preset);
        persistCurrentPreferences();
      }
    });
  }

  settingsIntensity?.addEventListener('input', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      aquarium.setLightingIntensity(parseFloat(target.value));
      persistCurrentPreferences();
    }
  });

  for (const btn of settingsDriftButtons) {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-settings-drift');
      if (mode) {
        aquarium.setCurrentMode(mode);
        persistCurrentPreferences();
      }
    });
  }

  settingsRaysBtn?.addEventListener('click', () => {
    aquarium.toggleLightRays();
    persistCurrentPreferences();
  });

  settingsResetBtn?.addEventListener('click', () => {
    clearPreferences();
    aquarium.setLightingPreset(DEFAULT_PREFERENCES.lightingPreset);
    aquarium.setLightingIntensity(DEFAULT_PREFERENCES.lightingIntensity);
    if (aquarium.lighting.raysEnabled !== DEFAULT_PREFERENCES.raysEnabled) {
      aquarium.toggleLightRays();
    }
    aquarium.setCurrentMode(DEFAULT_PREFERENCES.driftMode);
    audioSystem.setVolume(DEFAULT_PREFERENCES.soundVolume);
    audioSystem.setMuted(DEFAULT_PREFERENCES.soundMuted, false);
    audioSystem.setEnabled(DEFAULT_PREFERENCES.soundEnabled, false);
    savePreferences(DEFAULT_PREFERENCES);
  });

  photoBtn?.addEventListener('click', () => {
    setPhotoMode(!photoModeActive);
  });

  photoExitBtn?.addEventListener('click', () => {
    setPhotoMode(false);
  });

  photoCaptureBtn?.addEventListener('click', () => {
    void triggerPhotoCapture();
  });

  pauseBtn?.addEventListener('click', () => {
    aquarium.togglePause();
  });

  fullscreenBtn?.addEventListener('click', toggleFullscreen);

  hudBtn?.addEventListener('click', () => {
    setHudHidden(!hudHidden);
  });

  hudRestoreBtn?.addEventListener('click', () => {
    setHudHidden(false);
  });

  document.addEventListener('fullscreenchange', () => {
    if (fullscreenBtn) {
      fullscreenBtn.setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
    }
  });

  // Subtle keyboard shortcuts (Space: pause, F: fullscreen, H: toggle HUD, Escape: exit photo / close overlays).
  window.addEventListener('keydown', (event) => {
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (event.code === 'Space') {
      event.preventDefault();
      aquarium.togglePause();
    } else if (event.key === 'Escape') {
      if (photoModeActive) {
        setPhotoMode(false);
      } else if (settingsOpen) {
        setSettingsOpen(false);
      } else {
        selectionSystem.clear();
      }
    } else if (event.key === 'f' || event.key === 'F') {
      toggleFullscreen();
    } else if (event.key === 'h' || event.key === 'H') {
      setHudHidden(!hudHidden);
    }
  });

  // Expose read-only handle on window for integration inspection.
  window.__AQUARIA__ = aquarium;

  syncUi(aquarium.getState());
  syncAudioUi(audioSystem.getState());
  readyForPersistence = true;
  aquarium.start();

  window.addEventListener('beforeunload', () => {
    clearPhotoStatus();
    audioSystem.dispose();
    fishProfile.dispose();
    aquarium.dispose();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
