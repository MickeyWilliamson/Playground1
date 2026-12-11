# Primal Color

A full-screen abstract tower-capture strategy game built with pure HTML5 Canvas, procedural Web Audio, and decoupled ES Modules (zero build step, zero external media assets, installable as a mobile PWA with offline play).

## Features

- **Installable Mobile App (PWA):** Includes a full Web App Manifest (`manifest.webmanifest`), PNG launcher/Apple touch icons (`icons/`), and an offline-capable Service Worker (`sw.js`). Install directly from Android Chrome (**Install App** / **Add to Home Screen**) or iOS Safari (**Share → Add to Home Screen**).
- **True Full-Screen Edge-to-Edge Canvas:** Adaptive `1600×960` widescreen arenas on desktop with clean `90°`-rotated portrait framing on mobile, bold graphic geometric visual accents (squiggles, zigzags, striped barriers, arches, polka-dot patterns), floating HUD islands, and a live 3-way AI skirmish running behind the Title Screen.
- **Interactive Device-Adaptive 5-Step Tutorial (`TUTORIAL`):** Playable Bootcamp arena that automatically adapts instructions live between **Mouse** and **Touch**, with animated drag/cancel/chain/rally guide arrows, live checklists, and graduation persistence.
- **Visual `?` Field Guide Modal:** Accessible anytime from the Title Screen (`?`), in-game HUD (`?`, cleanly pauses/resumes), or keyboard (`?`/`H`) — featuring inline-SVG cards for archetypes, tower upgrade tiers, chromatic zones, Overdrive, and a live `Mouse | Touch` controls toggle.
- **Three Geometric Tower Archetypes & Tier I–III Evolution:**
  - **Forge (Circle):** `BALANCED` troop generator and versatile anchor.
  - **Prism (Triangle):** `LASER · +18% SPD` rapid spawner with a chromatic laser zapper turret.
  - **Bastion (Chamfered Square):** `ARMOR · HIGH CAP` fortified citadel with reinforced defense shields.
  - Every eligible player tower displays a bouncing **`▲ cost`** pill — evolve to **Tier II** (polka-dot/dashed collar, orbiting squiggle/triangle/pill shapes, `II` crown badge) and **Tier III ★ MAX** (checkerboard halo, zigzag starburst spikes, orbiting geometric confetti, `III ★` crown badge).
- **Secondary-Color Chromatic Resonance Zones:** Heavy primary-color clashes and captures bloom persistent RYB zones with upright effect labels:
  - **Orange — Solar Surge (Red + Yellow):** `+45% SPEED` troop velocity boost.
  - **Green — Verdant Ward (Yellow + Blue):** `SHIELD 1/3 · +25% SPAWN`.
  - **Purple — Void Vortex (Blue + Red):** `-22% SLOW · +1 SIPHON` bonus troops to the dominant faction inside.
- **Momentum & Prism Overdrive:** Captures, upgrades, and primary clashes build Momentum toward a `6.5s` **Prism Overdrive** surge (`+28% SPAWN · +22% SPEED · SHIELD+`) shared fairly by player and AI.
- **Equal-Economy Full-Mechanics AI Calibration:** Zero hidden AI production cheats — Easy, Normal, and Hard share the exact same economy and full mechanics (including upgrades and rallies) while calibrating opening grace, decision cadence, hesitation, and anti-leader focus.
- **6 Handcrafted Arenas & Local Star Progression:** **Classic Triad**, **Prism Nexus**, **Chromatic Maze**, **Citadel Crossfire**, **Solar Orbital**, and **Primal Chaos**, with per-arena/difficulty star ratings (`★ ★ ★`) and best times saved in `localStorage`.

## Architecture (Godot-Portable)

Simulation logic in `src/sim/` runs at a pure 60 Hz fixed timestep with zero Canvas or DOM dependencies:

- `src/config.js` — Luminous RYB palette, archetype/tier tables, resonance tuning, and equal-economy AI presets
- `src/sim/` — `gameSim.js`, `steering.js`, `combat.js`, `ai.js`, `maps.js`, `tutorial.js`, `progress.js`
- `src/input/pointerController.js` — Unified Mouse + Touch drag, tap-select, direct `▲` upgrade pills, rally controller, and live input-mode detection
- `src/render/` — `canvasRenderer.js`, `particles.js`
- `src/audio/synthAudio.js` — Spatial pentatonic Web Audio synth & reactive ambient pulse
- `manifest.webmanifest`, `sw.js`, `icons/` — Installable PWA & offline caching

## Run Locally

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in a desktop or mobile browser.
