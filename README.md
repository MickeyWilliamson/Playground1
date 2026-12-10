# Primal Color

A fast-paced, Memphis-styled abstract tower-capture RTS built with pure HTML5 Canvas and decoupled ES Modules (zero build step, mobile touch + desktop mouse ready).

## Gameplay

- **Choose your primary color:** Red (`#FF2D2D`), Yellow (`#FFE600`), or Blue (`#007FFF`).
- **Instant 50% Wave Send:** Click/touch and drag from your tower to an enemy or neutral tower to attack, or to a friendly tower to reinforce.
- **Multi-Tower Chain-Drag:** Sweep across multiple friendly towers in one motion to launch a coordinated strike. Drag back to the origin tower (or release on empty space) to cancel.
- **Deterministic Combat + Color Blending:** Opposing troops trade 1-for-1 on collision anywhere on the arena, erupting in classic RYB secondary-color bursts (Orange, Green, Purple). Defending towers grant a deterministic **+20% defense shield** (every 5th incoming hit absorbed).
- **Economy & Victory:** Owned towers spawn at equal speed up to a soft cap of 50 (friendly reinforcements can overflow). Neutral towers start at 10 and never regenerate. Eliminate all enemy towers and active enemy troops to win.
- **Rule of 3s:** 3 primary colors, 3 symmetric arenas (**Classic Hex**, **Prism Core**, **Memphis Maze**), 3 fair-economy AI difficulties (**Easy**, **Normal**, **Hard**), and 3 randomized CPU personalities (**Aggressive**, **Defensive**, **Balanced**).

## Architecture (Godot-Portable)

Simulation logic in `src/sim/` runs at a pure 60 Hz fixed timestep with zero Canvas or DOM dependencies:

- `src/config.js` — All gameplay constants, palette, and AI presets
- `src/sim/` — `gameSim.js`, `steering.js`, `combat.js`, `ai.js`, `maps.js`
- `src/input/pointerController.js` — Unified Mouse + Touch drag-chain input
- `src/render/` — `canvasRenderer.js`, `particles.js`
- `src/audio/synthAudio.js` — Procedural Web Audio SFX

## Run Locally

Because the app uses native ES Modules, serve it with any static HTTP server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in Chrome or a mobile browser.
