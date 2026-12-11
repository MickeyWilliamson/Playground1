# Primal Color

A luminous, full-screen abstract tower-capture strategy game built with pure HTML5 Canvas, procedural Web Audio, and decoupled ES Modules (zero build step, zero external media assets, desktop + mobile touch ready).

## Features (Primal Color 2.1)

- **True Full-Screen Edge-to-Edge Canvas:** Adaptive `1600×960` widescreen arenas on desktop with clean `90°`-rotated portrait framing on mobile, floating transparent HUD islands, and a live 3-way AI skirmish running behind the Title Screen.
- **Interactive Device-Adaptive 5-Step Tutorial (`TUTORIAL`):** Playable Bootcamp arena that automatically adapts instructions live between **Mouse** and **Touch**, with canvas Memphis highlight rings, animated drag/cancel/chain/rally guide arrows, live checklists, and graduation persistence.
- **Visual `?` Field Guide Modal:** Accessible anytime from the Title Screen (`?`), in-game HUD (`?`, cleanly pauses/resumes), or keyboard (`?`/`H`) — zero walls of text, featuring inline-SVG cards for archetypes, Memphis upgrade tiers, chromatic zones, Overdrive, and a live `Mouse | Touch` controls toggle.
- **Three Geometric Tower Archetypes & Bold Memphis Tier I–III Evolution:**
  - **Forge (Circle):** `BALANCED` troop generator and versatile anchor.
  - **Prism (Triangle):** `LASER · +18% SPD` rapid spawner with a chromatic laser zapper turret.
  - **Bastion (Chamfered Square):** `ARMOR · HIGH CAP` fortified citadel with reinforced defense shields.
  - Hover or tap-select any tower to inspect its live camera-upright archetype micro-tag.
  - Every eligible player tower displays a bouncing Memphis-accented **`▲ cost`** pill — evolve to **Tier II** (polka-dot/dashed collar, orbiting squiggle/hollow-triangle/pill micro-shapes, `II` crown badge) and **Tier III ★ MAX** (checkerboard halo, pulsing zigzag starburst spikes, orbiting geometric confetti, `III ★` crown badge, and celebratory Memphis confetti burst).
- **Secondary-Color Chromatic Resonance Zones (with Functional Canvas Pills):** Heavy primary-color clashes and captures bloom persistent RYB zones across the arena with crisp camera-upright effect pills:
  - **Orange — Solar Surge (Red + Yellow):** `+45% SPEED` troop velocity boost.
  - **Green — Verdant Ward (Yellow + Blue):** `SHIELD 1/3 · +25% SPAWN`.
  - **Purple — Void Vortex (Blue + Red):** `-22% SLOW · +1 SIPHON` bonus troops to the dominant faction inside.
- **Momentum & Prism Overdrive:** Captures, upgrades, and primary clashes build Momentum toward a `6.5s` **Prism Overdrive** surge (`+28% SPAWN · +22% SPEED · SHIELD+`) shared fairly by player and AI.
- **Equal-Economy Full-Mechanics AI Calibration:** Zero hidden AI production cheats — Easy, Normal, and Hard share the exact same economy and mechanics while calibrating decision cadence, targeting sharpness, upgrades, and rally usage.
- **Zero-Friction Controls:**
  - **Drag & Chain-Drag** with generous magnetic target snapping (`dragSnapRadius: 84`) and backtrack/origin cancel.
  - **Tap-to-Select → Tap-to-Target** for effortless trackpad and mobile touch play.
  - **Variable Wave Ratio (`50%` / `75%` / `100%`)** via bottom dock, scroll wheel, `1/2/3`, or `Shift`-release.
  - **Persistent Supply / Rally Lines** via right-click drag, holding on a target tower (`0.55s`), or toggling `RALLY` (`Q` / `Tab`).
- **6 Handcrafted Arenas & Local Star Progression:** **Classic Triad**, **Prism Nexus**, **Memphis Labyrinth**, **Citadel Crossfire**, **Solar Orbital**, and **Primal Chaos**, with per-arena/difficulty star ratings (`★ ★ ★`), best times, and tutorial completion saved in `localStorage`.
- **Harmonic Procedural Web Audio:** Spatial stereo-panned D-Major pentatonic chimes, shimmer delay bus, and a gentle reactive ambient pulse bed.

## Architecture (Godot-Portable)

Simulation logic in `src/sim/` runs at a pure 60 Hz fixed timestep with zero Canvas or DOM dependencies:

- `src/config.js` — Luminous RYB palette, archetype/tier tables (`roleTag`), resonance tuning (`effectLabel`), and equal-economy AI presets
- `src/sim/` — `gameSim.js`, `steering.js`, `combat.js`, `ai.js`, `maps.js`, `tutorial.js`, `progress.js`
- `src/input/pointerController.js` — Unified Mouse + Touch drag, tap-select, direct `▲` upgrade pills, rally controller, and live input-mode detection
- `src/render/` — `canvasRenderer.js` (9-layer full-bleed renderer with Memphis Tier II/III evolution & tutorial canvas guidance), `particles.js` (Memphis confetti bursts, floor paint decals, sparks, callouts)
- `src/audio/synthAudio.js` — Spatial pentatonic Web Audio synth & reactive ambient pulse

## Run Locally

Because the app uses native ES Modules, serve it with any static HTTP server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in a desktop or mobile browser.
