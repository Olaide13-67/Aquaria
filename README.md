# AQUARIA

**A Living World Beneath the Surface**

AQUARIA is a procedural, interactive deep-ocean digital aquarium built with HTML5 Canvas 2D, vanilla JavaScript (ES modules), CSS3, the Web Audio API, and Vite. Everything on screen—water gradients, volumetric light shafts, reef ridges, swaying flora, corals, bubbles, marine snow, six fish species, three jellyfish variants, and ambient sound—is generated procedurally in the browser without external media assets.

---

## Key Features

- **Procedural Deep-Ocean Environment**: Layered midnight-blue water column, surface meniscus ripples, volumetric light rays, seabed caustics, rock ridges, reef arches, sea fans, branching/tube/brain corals, and drift-responsive kelp.
- **Lighting & Environmental Controls**:
  - Three lighting presets: **Deep**, **Twilight**, and **Biolume**.
  - Continuous lighting intensity slider (`35%–165%`).
  - Toggleable volumetric light rays.
  - Three current drift modes: **Calm**, **Gentle**, and **Surge**.
  - Depth-layered multi-size bubble clusters, ray-illuminated marine snow, and bioluminescent plankton motes.
- **Living Ecosystem**:
  - **Six distinct fish species** with independent swimming speeds, turning curves, bobbing, depth bands, and separation behavior: *Sapphire Chromis*, *Gilded Tang*, *Lantern Cardinal*, *Twilight Angelfish*, *Abyssal Manta*, and *Ember Anthias*.
  - **Three translucent jellyfish variants** (*moon-cyan*, *abyss-violet*, and *rose-pelagic*) pulsing gently across background and primary layers.
- **Interactive Feeding & Fish Profiles**:
  - Click or tap empty water to release food crumbs with surface/drop ripples.
  - Nearby fish organically detect, pursue, and consume crumbs exclusively (single winner per crumb).
  - Click or tap any fish to highlight it and open its glass **Fish Profile** panel showing its generated name, species, size, base speed, depth layer, description, and traits.
- **Procedural Ambient Audio**:
  - Synthesized entirely via the **Web Audio API** (detuned low-frequency hum, crossfaded brown-noise ocean current bed, faint mid-band shimmer, and sparse non-repetitive bubble/swell textures).
  - Defaults to **off and muted** until an explicit user gesture, respecting browser autoplay restrictions.
  - Includes quick toggle, Play/Pause, Mute/Unmute, volume slider (`0–100%`), clear status readout, and automatic suspension on pause or background tabs.
- **Persistent Preferences & Settings Panel**:
  - Versioned, schema-validated `localStorage` persistence (`aquaria.preferences.v1`) storing lighting preset, lighting intensity, light rays, drift mode, sound enabled/muted state, and volume.
  - Safe handling of missing, corrupted, version-mismatched, or restricted storage without overwriting existing data on startup.
- **Photography Mode**:
  - Hides all interface chrome, overlays, and selection outlines while keeping the simulation alive.
  - Captures the live aquarium Canvas directly as a clean, watermark-free PNG (`aquaria-capture-YYYY-MM-DD-HH-MM-SS.png`) matching the canvas backing dimensions.
  - Uses `canvas.toBlob('image/png')` with a graceful `canvas.toDataURL('image/png')` fallback and prompt Object URL cleanup.
- **Responsive & Accessible Design**:
  - Adapts across desktop, tablet, and compact mobile viewports (`360px+`) with touch-friendly controls, visible keyboard focus rings, ARIA labels/state attributes, and `prefers-reduced-motion` support.
  - Adaptive quality tiers (`high`, `balanced`, `low`) and safe DPR capping to protect modest hardware.

---

## Screenshots

Add screenshots to a `docs/screenshots/` folder (or capture them directly using Photography Mode) and link them here:

| View | Recommended Path | Description |
| :--- | :--- | :--- |
| Desktop Aquarium | `docs/screenshots/desktop-aquarium.png` | Full `1280×720` installation view with glass control dock |
| Settings Drawer | `docs/screenshots/settings-panel.png` | Ambient audio and environment controls panel |
| Photography Mode | `docs/screenshots/photography-mode.png` | Minimal framing bar with clean PNG export feedback |
| Clean PNG Export | `docs/screenshots/aquaria-capture.png` | Direct Canvas 2D PNG output with no UI chrome |
| Mobile View | `docs/screenshots/mobile-aquarium.png` | Portrait `390×844` layout and responsive controls |

*(Screenshot files are not bundled in the repository yet. You can generate clean captures anytime via the built-in Photography Mode button.)*

---

## Technology Stack

- **Rendering**: HTML5 Canvas 2D (no WebGL / Three.js)
- **Language**: Vanilla JavaScript (ES modules) with TypeScript type-checking (`allowJs`, `tsc --noEmit`)
- **Styling**: Pure CSS3 (custom glassmorphism theme, responsive breakpoints, `prefers-reduced-motion`)
- **Audio**: Web Audio API (procedural synthesis, zero external audio assets)
- **Persistence**: Browser `localStorage`
- **Bundler / Dev Server**: Vite

> **Note on template packages**: Because this project was initialized from a Vite template, `package.json` includes unused template dependencies (such as React, Express, Tailwind CSS, Lucide, and `@google/genai`). None of them are imported by `src/`, and Vite excludes them from the production bundle.

---

## Getting Started

### Prerequisites

- **Node.js** 20+ (or compatible LTS version)
- **npm** (or another Node package manager)

### Installation & Local Development

```bash
# Install dependencies
npm install

# Start the Vite development server (port 3000)
npm run dev
```

Open `http://localhost:3000` in your browser.

### Build & Validation

```bash
# Type-check JavaScript modules
npm run lint

# Create production bundle in dist/
npm run build

# Preview the production build locally
npm run preview
```

---

## Controls & Keyboard Shortcuts

### On-Screen Controls

- **Lighting**: Switch between `Deep`, `Twilight`, and `Biolume`, and fine-tune brightness (`35%–165%`).
- **Rays**: Toggle volumetric surface light shafts.
- **Drift**: Cycle water current strength (`Calm`, `Gentle`, `Surge`).
- **Sound**: Quick mute/enable toggle with status dot (`Playing`, `Ready`, or silent).
- **Settings**: Open the compact drawer for ambient audio playback/mute/volume, environment controls, and **Reset defaults**.
- **Photography Mode (Camera Icon)**: Hide all UI chrome and selection outlines to frame and download a clean PNG (`Capture` / `Exit`).
- **Pause / Resume**: Freeze or continue the simulation.
- **Fullscreen**: Request or exit browser fullscreen mode.
- **Hide Interface**: Toggle the HUD off for unobstructed viewing (`Show controls` restores it).

### Pointer & Touch Interactions

- **Click / Tap empty water**: Release food crumbs (disabled while inside Photography Mode).
- **Click / Tap a fish**: Select it and open its Fish Profile panel; click again or close to deselect.
- **Overlay panels** (Settings, Fish Profile, Photography bar) isolate pointer events so interacting with controls never drops food accidentally.

### Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `Space` | Pause / resume simulation (also suspends/resumes active audio) |
| `F` | Toggle fullscreen mode |
| `H` | Hide / show HUD controls (independent of Photography Mode) |
| `Escape` | Exit Photography Mode → close Settings → clear selected Fish Profile |

---

## Architecture Overview

AQUARIA runs on a **single central `requestAnimationFrame` loop** orchestrated by `src/engine/Aquarium.js`. DOM updates are throttled (FPS readout updates every `500 ms`) and decoupled from per-frame rendering.

### Canvas 2D Layer Pipeline

Each frame renders cleanly in depth order:

1. Cached offscreen water-column backdrop + dynamic lighting intensity wash
2. Volumetric surface light shafts
3. Cached static geological ridges, reef arch, seabed, kelp, corals, and flora (`Environment`)
4. Background layer entities (distant jellyfish and background fish, including the *Abyssal Manta*)
5. Shimmering seabed caustic light ribbons
6. Bioluminescent coral aura blooms
7. Primary layer entities (foreground jellyfish and primary fish schools)
8. Suspended marine snow, plankton motes, and depth-layered bubble clusters
9. Foreground feeding ripples and food particles
10. Rippled water surface meniscus
11. Subtle framing vignette

Expensive static scenery layers are rasterized into cached offscreen canvases via `Renderer.acquireLayer()` and only rebuilt on resize or lighting preset change.

### Procedural Audio (`src/systems/AudioSystem.js`)

- Lazily creates **one** `AudioContext` (`latencyHint: 'playback'`) only after explicit user interaction.
- Builds **7 continuous nodes** exactly once: two detuned sub-harmonic sine oscillators (`54 Hz`, `54.7 Hz`), a triangle fifth (`81 Hz`), a looped crossfaded 6-second brown-noise buffer, and three slow LFOs (`0.045 Hz`, `0.068 Hz`, `0.032 Hz`).
- Schedules sparse, auto-disconnecting bubble blips and harmonic swells every `5–12.5 s` while audible.
- Smoothly ramps gain and suspends the `AudioContext` when muted, disabled, paused (`Space`), or when the browser tab becomes hidden.

### Preferences (`src/utils/Preferences.js`)

- Stored under `aquaria.preferences.v1` (`version: 1`) with per-field validation and numeric clamping (`lightingIntensity: 0.35–1.65`, `soundVolume: 0–1`).
- Never overwrites existing or corrupted data on initialization.
- Distinguishes statuses: `'loaded'`, `'default'`, `'migrated'` (one-time read-only migration from legacy `aquaria.lighting`), `'version-mismatch'`, `'corrupted'`, and `'unavailable'`.
- If audio was saved as enabled and unmuted before reload, AQUARIA restores that state as `Ready` without creating an `AudioContext` until the next user gesture.

### Photography Mode (`src/systems/PhotographySystem.js`)

1. Synchronously paints a fresh frame with selection outlines suppressed.
2. Exports the live Canvas backing store (`canvas.width × canvas.height`) via `canvas.toBlob('image/png')`.
3. Falls back cleanly to `canvas.toDataURL('image/png')` if `toBlob` is unavailable or returns `null`.
4. Triggers a download named `aquaria-capture-YYYY-MM-DD-HH-MM-SS.png` and revokes any Blob Object URL after `1000 ms`.
5. Displays success or error feedback without retaining image buffers in memory.

---

## Performance & Compatibility Notes

- **Target Hardware**: Designed to run comfortably on modest devices (such as older dual-core laptops and mid-range phones) by caching static scenery offscreen, pooling food/ripples/particles, clamping frame deltas (`max 0.05 s`), and capping canvas backing resolution:
  - Desktop (`>= 768 px` wide): DPR capped at `1.5`
  - Compact/mobile (`< 768 px` wide): DPR capped at `2.0`
  - Hard ceiling: `2,400,000` backing pixels
- **Adaptive Quality**: Automatically scales particle budgets across `high`, `balanced`, and `low` tiers when sustained FPS drops below `36 fps` or when `prefers-reduced-motion: reduce` is active.
- **Tab Visibility**: Completely halts the `requestAnimationFrame` loop and suspends audio when the tab is hidden.
- **Verification Scope**: Automated browser QA was performed in **headless Chromium** (software rendering) across `1280×720`, `390×844`, and `360×640` viewports. Physical-device testing on real laptops (e.g., Intel i5-6300U) and real Android/iOS phones—including hardware GPU frame rates, real speaker audio balance, mobile Safari autoplay/download UX, and fullscreen permissions—has **not** been performed in this environment and is recommended prior to public release.

---

## Netlify Deployment

The repository includes a ready-to-use `netlify.toml`:

```toml
[build]
  command = "npm run build"
  publish = "dist"

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
```

To deploy manually:

1. Push the repository to GitHub (or connect your Git provider in Netlify).
2. In Netlify, create a new site from the repository.
3. Confirm the build command (`npm run build`) and publish directory (`dist`).
4. Deploy. All assets are bundled by Vite with root-relative paths; no environment variables or backend services are required.

*(Note: Because AQUARIA is a single-page application without multi-route navigation, the `[[redirects]]` rule in `netlify.toml` is optional and harmless.)*

---

## Project Structure

```text
.
├── index.html                    # Entry HTML, metadata, HUD, Settings & Photography UI
├── netlify.toml                  # Netlify build & publish configuration
├── package.json                  # Project scripts & Vite tooling
├── tsconfig.json                 # Type-checking configuration (allowJs + noEmit)
├── vite.config.ts                # Vite configuration
└── src/
    ├── main.js                   # App bootstrap, event wiring, shortcuts & UI sync
    ├── style.css                 # Deep Ocean glass UI, responsive & reduced-motion styles
    ├── engine/
    │   ├── Aquarium.js           # Central rAF loop, slots, pause/visibility & resize
    │   ├── Performance.js        # Delta clamping, DPR capping, adaptive quality & motion scale
    │   └── Renderer.js           # Canvas 2D context & cached offscreen layer manager
    ├── entities/
    │   ├── Fish.js               # Procedural fish rendering, motion & food pursuit
    │   ├── Food.js               # Pooled sinking food crumbs
    │   ├── Jellyfish.js          # Pulsing bell & tentacle animation
    │   └── species.js            # Six fish species & three jellyfish variant definitions
    ├── systems/
    │   ├── AudioSystem.js        # Lazy procedural Web Audio API ocean soundscape
    │   ├── Environment.js        # Cached reef scenery, corals, kelp, bubbles & particles
    │   ├── FeedingSystem.js      # Food spawning, pursuit assignment, consumption & ripples
    │   ├── FishSystem.js         # School spawning, separation & depth-layered rendering
    │   ├── JellyfishSystem.js    # Depth-layered jellyfish population management
    │   ├── Lighting.js           # Deep/Twilight/Biolume presets, intensity, rays & caustics
    │   ├── PhotographySystem.js  # Clean Canvas PNG capture (toBlob + toDataURL fallback)
    │   └── SelectionSystem.js    # Front-to-back hit-testing & selection management
    ├── ui/
    │   └── FishProfile.js        # Minimal glass Fish Profile panel
    └── utils/
        └── Preferences.js        # Versioned, validated localStorage persistence
```

---

## License

No license has been selected for this project yet. Choose and add a license (for example, by adding a `LICENSE` file) before distributing or claiming open-source licensing.
#   A q u a r i a  
 