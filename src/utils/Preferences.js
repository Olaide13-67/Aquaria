/**
 * AQUARIA — Versioned Aquarium Preferences Store
 * Persists user preferences safely in localStorage with strict schema
 * validation, legacy Stage 4 migration, and graceful storage failure handling.
 */

export const PREFERENCES_STORAGE_KEY = 'aquaria.preferences.v1';
const LEGACY_LIGHTING_KEY = 'aquaria.lighting';
export const PREFERENCES_VERSION = 1;

const VALID_LIGHTING = new Set(['deep', 'twilight', 'biolume']);
const VALID_DRIFT = new Set(['calm', 'gentle', 'surge']);

export const DEFAULT_PREFERENCES = Object.freeze({
  version: PREFERENCES_VERSION,
  lightingPreset: 'deep',
  lightingIntensity: 1.0,
  raysEnabled: true,
  driftMode: 'gentle',
  soundEnabled: false,
  soundMuted: true,
  soundVolume: 0.45,
});

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.max(min, Math.min(max, num)) * 100) / 100;
}

/**
 * Validate and normalize an arbitrary preferences object against the schema.
 * Never throws; invalid fields fall back individually to safe defaults.
 */
export function sanitizePreferences(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_PREFERENCES };
  }

  return {
    version: PREFERENCES_VERSION,
    lightingPreset:
      typeof raw.lightingPreset === 'string' && VALID_LIGHTING.has(raw.lightingPreset)
        ? raw.lightingPreset
        : DEFAULT_PREFERENCES.lightingPreset,
    lightingIntensity: clampNumber(raw.lightingIntensity, 0.35, 1.65, DEFAULT_PREFERENCES.lightingIntensity),
    raysEnabled: typeof raw.raysEnabled === 'boolean' ? raw.raysEnabled : DEFAULT_PREFERENCES.raysEnabled,
    driftMode:
      typeof raw.driftMode === 'string' && VALID_DRIFT.has(raw.driftMode)
        ? raw.driftMode
        : DEFAULT_PREFERENCES.driftMode,
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : DEFAULT_PREFERENCES.soundEnabled,
    soundMuted: typeof raw.soundMuted === 'boolean' ? raw.soundMuted : DEFAULT_PREFERENCES.soundMuted,
    soundVolume: clampNumber(raw.soundVolume, 0, 1, DEFAULT_PREFERENCES.soundVolume),
  };
}

/**
 * Load saved preferences without overwriting valid data with defaults.
 * Safely handles missing, corrupted, invalid, or restricted localStorage.
 *
 * @returns {{ prefs: typeof DEFAULT_PREFERENCES, status: 'loaded'|'default'|'migrated'|'version-mismatch'|'corrupted'|'unavailable' }}
 */
export function loadPreferences() {
  let storage;
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { prefs: { ...DEFAULT_PREFERENCES }, status: 'unavailable' };
    }
    storage = window.localStorage;
  } catch {
    return { prefs: { ...DEFAULT_PREFERENCES }, status: 'unavailable' };
  }

  let rawText = null;
  try {
    rawText = storage.getItem(PREFERENCES_STORAGE_KEY);
  } catch {
    return { prefs: { ...DEFAULT_PREFERENCES }, status: 'unavailable' };
  }

  if (rawText !== null) {
    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { prefs: { ...DEFAULT_PREFERENCES }, status: 'corrupted' };
      }
      // Recover valid fields even if version differs or individual fields are invalid.
      const sanitized = sanitizePreferences(parsed);
      return {
        prefs: sanitized,
        status: parsed.version === PREFERENCES_VERSION ? 'loaded' : 'version-mismatch',
      };
    } catch {
      return { prefs: { ...DEFAULT_PREFERENCES }, status: 'corrupted' };
    }
  }

  // One-time read-only migration from Stage 4's lighting-only key (if present).
  try {
    const legacyRaw = storage.getItem(LEGACY_LIGHTING_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (legacy && typeof legacy === 'object') {
        const migrated = sanitizePreferences({
          lightingPreset: legacy.presetId,
          lightingIntensity: legacy.intensity,
        });
        return { prefs: migrated, status: 'migrated' };
      }
    }
  } catch {
    // Ignore invalid legacy data and fall through to clean defaults.
  }

  return { prefs: { ...DEFAULT_PREFERENCES }, status: 'default' };
}

/**
 * Persist validated preferences safely. Returns false if storage is unavailable
 * or rejects writes (e.g., quota exceeded or private browsing restriction).
 */
export function savePreferences(prefs) {
  const sanitized = sanitizePreferences(prefs);
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}

/**
 * Remove stored preferences safely.
 */
export function clearPreferences() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    window.localStorage.removeItem(PREFERENCES_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
