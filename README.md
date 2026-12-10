# Primal Color

A luminous, full-screen abstract tower-capture strategy game built with pure HTML5 Canvas, procedural Web Audio, and decoupled ES Modules (zero build step, zero external media assets, desktop + mobile touch ready).

## Features (Primal Color 2.0)

- **True Full-Screen Edge-to-Edge Canvas:** Adaptive `1600×960` widescreen arenas on desktop with clean `90°`-rotated portrait framing on mobile, floating transparent HUD islands, and a live 3-way AI skirmish running behind the Title Screen.
- **Three Geometric Tower Archetypes & Tier 1–3 Evolution:**
  - **Forge (Circle):** Balanced troop generator and versatile anchor.
  - **Prism (Triangle):** Rapid spawner with `+18%` launch velocity and a chromatic laser zapper turret.
  - **Bastion (Chamfered Square):** Fortified citadel with high garrison capacity and reinforced defense shields.
  - Spend garrison troops to upgrade friendly towers from **Tier I → II → III** (double-tap a glowing `▲` tower, click its floating `▲ TIER` pill, right-click, or press `U`).
- **Secondary-Color Chromatic Resonance Zones:** Heavy primary-color clashes and captures bloom persistent RYB zones across the arena:
  - **Orange — Solar Surge (Red + Yellow):** `+45%` troop velocity boost.
  - **Green — Verdant Ward (Yellow + Blue):** `+33%` lethal clash deflection & `+25%` spawn speed.
  - **Purple — Void Vortex (Blue + Red):** Tactical slow choke that siphons bonus troops to the dominant faction inside.
- **Momentum & Prism Overdrive:** Captures, upgrades, and primary clashes build Momentum toward a dramatic **Prism Overdrive** surge (`+40%` spawn rate, `+28%` speed, reinforced shields) shared fairly by player and AI.
- **Zero-Friction Controls:**
  - **Drag & Chain-Drag** with generous magnetic target snapping (`dragSnapRadius: 84`) and backtrack/origin cancel.
  - **Tap-to-Select → Tap-to-Target** for effortless trackpad and mobile touch play.
  - **Variable Wave Ratio (`50%` / `75%` / `100%`)** via bottom dock, scroll wheel, `1/2/3`, or `Shift`-release.
  - **Persistent Supply / Rally Lines** via right-click drag, holding on a target tower (`0.55s`), or toggling `RALLY` (`Q` / `Tab`).
- **6 Handcrafted Arenas & Local Star Progression:** **Classic Triad**, **Prism Nexus**, **Memphis Labyrinth**, **Citadel Crossfire**, **Solar Orbital**, and **Primal Chaos**, with per-arena/difficulty star ratings (`★ ★ ★`) and best times saved in `localStorage`.
- **Harmonic Procedural Web Audio:** Spatial stereo-panned D-Major pentatonic chimes, shimmer delay bus, and a gentle reactive ambient pulse bed.

## Architecture (Godot-Portable)

Simulation logic in `src/sim/` runs at a pure 60 Hz fixed timestep with zero Canvas or DOM dependencies:

- `src/config.js` — Luminous RYB palette, archetype/tier tables, resonance tuning, and fair-economy AI presets
- `src/sim/` — `gameSim.js`, `steering.js`, `combat.js`, `ai.js`, `maps.js`, `progress.js`
- `src/input/pointerController.js` — Unified Mouse + Touch drag, tap-select, upgrade pill, and rally controller
- `src/render/` — `canvasRenderer.js` (9-layer full-bleed renderer), `particles.js` (floor paint decals, sparks, callouts)
- `src/audio/synthAudio.js` — Spatial pentatonic Web Audio synth & reactive ambient pulse

## Run Locally

Because the app uses native ES Modules, serve it with any static HTTP server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in a desktop or mobile browser.
