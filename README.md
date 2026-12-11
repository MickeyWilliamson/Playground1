# Primal Color

A fast, full-screen abstract tower-capture strategy game built with pure HTML5 Canvas, procedural Web Audio, zero-cost WebRTC Online Multiplayer, and decoupled ES Modules (zero build step, zero external media assets, installable as a mobile PWA with offline play).

**Play Live:** https://mickeywilliamson.github.io/Playground1/

## Features

- **Online Multiplayer (`ONLINE`):** Play live against friends directly on GitHub Pages with **4-letter Room Codes** and one-tap **`?join=CODE`** invite links via zero-cost encrypted WebRTC P2P (`PeerJsTransport` behind a swappable `MultiplayerTransport` adapter).
  - Supports **1v1 Duels** (with automatic `180°` Guest camera flip so both players attack forward from home) and **3-Way FFA** (2–3 humans with automatic CPU fill).
  - Host-authoritative 20 Hz state sync with 60 fps Guest interpolation, live ping indicator, conflict-free Red/Yellow/Blue color seats, instant Rematch / Back-to-Lobby loop, and seamless **AI takeover on Guest disconnect** (or **Continue vs CPU** if the Host drops).
- **Daily Prism Challenge (`DAILY #N`):** Shared deterministic daily match worldwide (rotating handcrafted & procedural arenas across 3-Way and 1v1) with daily win-streak tracking and one-tap **Share Result & Challenge Links**.
- **1v1 Duel & 3-Way FFA Modes + Procedural Random Arenas:** Switch anytime between `3-WAY` and `1v1`, play all 6 handcrafted arenas (**Classic Triad**, **Prism Nexus**, **Chromatic Maze**, **Citadel Crossfire**, **Solar Orbital**, **Primal Chaos**) or generate infinite NavGraph-verified symmetric **Random Arenas**.
- **Mobile-First Controls & Rigid Screen Rotation:** Designed for effortless phone play (generous touch hitboxes, tap-to-select & chain-drag, one-tap `✕` on-canvas rally cancel chips + contextual `✕ STOP` dock button) and PC play (mouse drag, wheel scroll, click-drag carousel, hotkeys). Rotating your phone performs a pure rigid `90°` camera turn so tower positions and travel distances never shift mid-match.
- **Installable Mobile App (PWA):** Includes Web App Manifest (`manifest.webmanifest`), PNG/maskable launcher icons (`icons/`), rich Open Graph social preview banner (`icons/og-banner.png`), and offline-ready Service Worker (`sw.js`).
- **Interactive 5-Step Bootcamp Tutorial & Visual `?` Field Guide:** Automatically adapts instructions live between **Mouse** and **Touch**, with animated arrows, checklists, and graduation tracking.
- **Three Geometric Tower Archetypes & Tier I–III Evolution:**
  - **Forge (Circle):** `BALANCED` troop generator and versatile anchor.
  - **Prism (Triangle):** `LASER · +18% SPD` rapid spawner with a chromatic laser turret.
  - **Bastion (Chamfered Square):** `ARMOR · HIGH CAP` fortified citadel with reinforced defense shields.
  - Upgrade eligible towers via the bouncing **`▲ cost`** pill to **Tier II** and **Tier III ★ MAX**.
- **Secondary-Color Chromatic Resonance Zones & Prism Overdrive:**
  - **Orange — Solar Surge (Red + Yellow):** `+45% SPEED` troop velocity boost.
  - **Green — Verdant Ward (Yellow + Blue):** `SHIELD 1/3 · +25% SPAWN`.
  - **Purple — Void Vortex (Blue + Red):** `-22% SLOW · +1 SIPHON` bonus troops to the dominant faction.
  - Captures, upgrades, and clashes fill Momentum toward a `6.5s` **Prism Overdrive** (`+28% SPAWN · +22% SPEED · SHIELD+`).
- **Accessibility & Visual Calm:** Persisted **Background Style (`Vibrant` | `Minimal`)**, **Colorblind Marks (`╱`, `••`, `✚`)**, **Haptics**, and independent **SFX / Ambient Volume** sliders.

## Architecture

Simulation logic in `src/sim/` runs at a pure 60 Hz fixed timestep with zero Canvas or DOM dependencies:

- `src/config.js` — Strict primary RYB palette, archetype/tier tables, resonance tuning, and equal-economy AI presets
- `src/sim/` — `gameSim.js`, `steering.js`, `combat.js`, `ai.js`, `maps.js`, `tutorial.js`, `progress.js`
- `src/net/` — Swappable `transport.js` interface, `peerTransport.js` (WebRTC PeerJS), `localTransport.js` (`?mp=local` multi-tab BroadcastChannel), and `mpSession.js` (Lobby & 20 Hz Host-Authoritative sync)
- `src/input/pointerController.js` — Unified Mouse + Touch drag, tap-select, `▲` upgrade pills, `✕` rally cancel, and live input-mode detection
- `src/render/` — `canvasRenderer.js`, `particles.js`
- `src/audio/synthAudio.js` — Spatial pentatonic Web Audio synth & reactive ambient pulse
- `manifest.webmanifest`, `sw.js`, `icons/` — Installable PWA, offline caching & social preview assets

## Run Locally

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in a desktop or mobile browser. To test two-player multiplayer locally across two tabs on the same machine without external signaling, open `http://localhost:8000/?mp=local` and host a room.
