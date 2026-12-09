# Playground1 — Chroma Playground

An experimental creative web sandbox where primary-colored shapes (**Red Circles**, **Yellow Triangles**, and **Blue Squares**) interact with unique physics, color-blending reactions, and gentle musical chimes.

## Shape Reactions

Bring shapes together on the canvas to discover all 7 interactions:

| Shapes | Reaction | What Happens |
| --- | --- | --- |
| **Red + Yellow** | **Solar Boost** | Red supercharges Yellow in an orange flare with a burst of speed and spin. |
| **Red + Blue** | **Violet Orbit** | Red and Blue lock into a swirling violet magnetic dance, shedding floating sparks. |
| **Yellow + Blue** | **Emerald Bloom** | Yellow and Blue calm down and blossom into an emerald green ring with drifting petals. |
| **Red + Red** | **Elastic Pop** | Two Reds ricochet with shockwaves and extra bounce. |
| **Yellow + Yellow** | **Spark Chain** | Nearby Yellows arc golden lightning and swarm in sync. |
| **Blue + Blue** | **Calm Tide** | Two Blues form a translucent liquid bridge that gently pulls other shapes toward their center. |
| **Red + Yellow + Blue** | **Prism Harmony** | Cluster all three primaries together for a prismatic triangle, confetti burst, and major-9th chord. |

## Controls

- **Click / Tap empty canvas**: Drop the selected shape (`1` Red, `2` Yellow, `3` Blue)
- **Drag & Flick any shape**: Move it near other shapes or toss it across the canvas
- **Double-click or Right-click a shape**: Pop it
- **Shortcuts**: `Space` drop a trio · `G` toggle gravity · `M` toggle sound · `C` clear canvas · `?` toggle Reactions guide

## How to Test Locally

No build step or dependencies required — it is pure HTML, CSS, and JavaScript.

1. **Open directly**: Clone the repo and double-click `index.html` in your browser.
2. **Or run a quick local server**:
   ```bash
   python3 -m http.server 8000
   ```
   Then visit `http://localhost:8000`.
3. **Or enable GitHub Pages**: In your GitHub repo go to **Settings → Pages**, select **Deploy from a branch** (`main`, `/ (root)`), and GitHub will publish a live URL you can share and test anywhere.
