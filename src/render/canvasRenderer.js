/**
 * Primal Color 2.0 — Luminous Obsidian & Neo-Memphis 9-Layer Canvas Renderer
 *
 * - 100% full-viewport edge-to-edge canvas (zero boxed cage, zero black sidebars)
 * - Adaptive 1600x960 widescreen camera + clean 90-deg mobile portrait rotation
 * - Pre-baked 128x128 additive glow sprite cache (zero ctx.shadowBlur in entity loops)
 * - Sculpted Circle/Triangle/Square tower archetypes with Tier 1/2/3 geometric evolution
 * - Tapered 5-point troop comet trails, Prism zap beams, Resonance Zones & Supply Lines
 * - Per-tower spring squash-and-stretch recoil & trauma-squared micro screen-shake
 */

import {
  COLORS,
  FACTION_COLORS,
  RESONANCE_ZONES,
  SIM_CONFIG,
  TOWER_ARCHETYPES,
  getMixColor,
} from '../config.js';
import { getRallyCancelPos, getUpgradePillPos } from '../input/pointerController.js';

const FALLBACK_RAMPS = {
  red: { core: '#FF3347', hi: '#FF8A95', deep: '#9E0B22', glow: 'rgba(255, 51, 71, 0.44)' },
  yellow: { core: '#FFD91A', hi: '#FFF5A8', deep: '#A67C00', glow: 'rgba(255, 217, 26, 0.40)' },
  blue: { core: '#1A8CFF', hi: '#8FD1FF', deep: '#00429E', glow: 'rgba(26, 140, 255, 0.44)' },
  neutral: { core: '#6E788C', hi: '#A6B1C7', deep: '#2B3140', glow: 'rgba(150, 166, 196, 0.28)' },
  orange: { core: '#FF8A00', hi: '#FFB84D', deep: '#9E4C00', glow: 'rgba(255, 138, 0, 0.42)' },
  green: { core: '#22E57A', hi: '#7DFFBA', deep: '#0E7A3D', glow: 'rgba(34, 229, 122, 0.42)' },
  purple: { core: '#C83DFF', hi: '#E899FF', deep: '#6A149E', glow: 'rgba(200, 61, 255, 0.42)' },
  white: { core: '#FFFFFF', hi: '#FFFFFF', deep: '#B8C4E0', glow: 'rgba(255, 255, 255, 0.45)' },
};

const ZONE_META = {
  orange: { title: 'SOLAR SURGE', sub: '+45% SPEED' },
  green: { title: 'VERDANT WARD', sub: 'SHIELD 1/3 · +25% SPAWN' },
  purple: { title: 'VOID VORTEX', sub: '-22% SLOW · +1 SIPHON' },
};

const ARCHETYPE_ROLE_FALLBACKS = {
  forge: 'BALANCED',
  prism: 'LASER · +18% SPD',
  bastion: 'BLOCKS 1/3 HITS · HIGH MAX',
};

// Strict primary + white palette for decorative background patterns
// (Secondary Orange/Green/Purple stay 100% reserved for live RYB clashes & Resonance Zones!)
const STRICT_PRIMARY_KEYS = ['red', 'yellow', 'blue', 'white'];
const STRICT_ACCENT_KEYS = ['red', 'yellow', 'blue'];

function createSeededRng(seed) {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildBackdropComposition(seed = 1) {
  const rng = createSeededRng(seed);
  const gridLayout = Math.floor(rng() * 4); // 0: slashTL, 1: slashBR, 2: diagBand, 3: splitCorners
  const gridFlip = rng() < 0.5;
  const cutAngleShift = (rng() - 0.5) * 0.14;
  const edgeAccentColor = STRICT_ACCENT_KEYS[Math.floor(rng() * 3)];
  const secondAccentColor = STRICT_ACCENT_KEYS[(STRICT_ACCENT_KEYS.indexOf(edgeAccentColor) + 1) % 3];

  // Generate 34 small scattered tilted Memphis pill sprinkles (strictly Red / Yellow / Blue / White)
  // Weighted toward perimeter & asymmetric diagonal regions so central lanes stay ultra-readable
  const pills = [];
  for (let i = 0; i < 34; i++) {
    let nx = rng();
    let ny = rng();
    const distFromCenter = Math.hypot(nx - 0.5, ny - 0.5);
    // Push most pills away from the dead center combat zone
    if (i < 26 && distFromCenter < 0.34) {
      const a = Math.atan2(ny - 0.5, nx - 0.5) + (rng() - 0.5) * 0.6;
      const pushR = 0.36 + rng() * 0.16;
      nx = Math.max(0.025, Math.min(0.975, 0.5 + Math.cos(a) * pushR));
      ny = Math.max(0.035, Math.min(0.965, 0.5 + Math.sin(a) * pushR));
    }
    const isWhite = rng() < 0.22;
    const color = isWhite ? 'white' : STRICT_ACCENT_KEYS[Math.floor(rng() * 3)];
    pills.push({
      nx,
      ny,
      len: 10 + rng() * 11, // Small scattered pill sprinkles
      thick: 3.4 + rng() * 2.2,
      rot: rng() * Math.PI,
      hollow: rng() < 0.42,
      depth: 0.28 + rng() * 0.44,
      color,
      phase: rng() * Math.PI * 2,
    });
  }

  // Generate 10 playful asymmetric geometric accent shapes (strictly RYB + White, ZERO secondary colors)
  const shapeTypes = ['squiggle', 'zigzag', 'arch', 'offsetTri', 'checker', 'dotCluster', 'confettiRing'];
  const anchors = [
    [0.06, 0.14],
    [0.92, 0.14],
    [0.93, 0.83],
    [0.07, 0.84],
    [0.24, 0.08],
    [0.77, 0.91],
    [0.95, 0.48],
    [0.05, 0.51],
    [0.18, 0.68],
    [0.83, 0.66],
  ];
  const motifs = anchors.map(([ax, ay], idx) => {
    const color = STRICT_PRIMARY_KEYS[(idx + Math.floor(rng() * 3)) % STRICT_PRIMARY_KEYS.length];
    const accent = color === 'white' ? STRICT_ACCENT_KEYS[idx % 3] : 'white';
    return {
      type: shapeTypes[(idx + Math.floor(rng() * shapeTypes.length)) % shapeTypes.length],
      nx: Math.max(0.03, Math.min(0.97, ax + (rng() - 0.5) * 0.05)),
      ny: Math.max(0.04, Math.min(0.96, ay + (rng() - 0.5) * 0.05)),
      s: 16 + rng() * 11,
      rot: (rng() - 0.5) * 1.8,
      speed: (rng() < 0.5 ? 1 : -1) * (0.04 + rng() * 0.055),
      depth: 0.35 + rng() * 0.35,
      color,
      accent,
    };
  });

  return {
    seed,
    gridLayout,
    gridFlip,
    cutAngleShift,
    edgeAccentColor,
    secondAccentColor,
    pills,
    motifs,
  };
}

function getRamp(key) {
  return (FACTION_COLORS && FACTION_COLORS[key]) || FALLBACK_RAMPS[key] || FALLBACK_RAMPS.neutral;
}

export class CanvasRenderer {
  constructor(canvas, particles) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.particles = particles;

    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.arenaWidth = SIM_CONFIG.arenaWidth || 1600;
    this.arenaHeight = SIM_CONFIG.arenaHeight || 960;

    this.mode = 'start'; // 'start' | 'playing' | 'gameover'
    this.isPortrait = false;
    this.flipView180 = false;
    this.cameraRot = 0;
    this.scale = 1;
    this.camScreenX = 0;
    this.camScreenY = 0;

    this.time = 0;
    this.shakeTrauma = 0;
    this.cursorNormX = 0;
    this.cursorNormY = 0;
    this.smoothCursorX = 0;
    this.smoothCursorY = 0;

    // Lightweight per-entity render state
    this.troopTrails = new Map(); // troopId -> { pts: Float32Array(10), count: number, frame: number }
    this.towerSprings = new Map(); // towerId -> { sx, sy, vx, vy, lastFlash }
    this.frameCounter = 0;

    // Smooth faction ambient nebula weights
    this.nebulaWeights = { red: 0.33, yellow: 0.33, blue: 0.34 };

    // Visual accessibility & backdrop style preferences
    this.backgroundStyle = 'vibrant'; // 'vibrant' | 'minimal'
    this.colorblindMode = false;

    // Procedurally varied asymmetric backdrop (refreshes per match / arena)
    this.backdrop = buildBackdropComposition(Math.floor(Math.random() * 99991) + 1);

    this.glowSprites = this._buildGlowSprites();
    this.resize();
  }

  setBackgroundStyle(style) {
    this.backgroundStyle = style === 'minimal' ? 'minimal' : 'vibrant';
  }

  setColorblindMode(enabled) {
    this.colorblindMode = Boolean(enabled);
  }

  setFlipView180(enabled) {
    const next = Boolean(enabled);
    if (this.flipView180 !== next) {
      this.flipView180 = next;
      this._updateCamera();
    }
  }

  randomizeBackdrop(seed = null) {
    const nextSeed =
      seed != null ? seed : ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0) || 42;
    this.backdrop = buildBackdropComposition(nextSeed);
  }

  _buildGlowSprites() {
    const keys = ['red', 'yellow', 'blue', 'neutral', 'orange', 'green', 'purple', 'white'];
    const map = {};
    const size = 128;
    const half = size * 0.5;

    for (const key of keys) {
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const octx = off.getContext('2d');
      const ramp = getRamp(key);
      const grad = octx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0.0, ramp.hi);
      grad.addColorStop(0.22, ramp.core);
      grad.addColorStop(0.55, ramp.glow);
      grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
      octx.fillStyle = grad;
      octx.fillRect(0, 0, size, size);
      map[key] = off;
    }
    return map;
  }

  _drawGlow(ctx, colorKey, x, y, radius, alpha = 0.25) {
    const sprite = this.glowSprites[colorKey] || this.glowSprites.white;
    if (!sprite || alpha <= 0.004) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  setMode(mode) {
    if (this.mode !== mode) {
      this.mode = mode;
      this._updateCamera();
    }
  }

  setCursorScreen(clientX, clientY) {
    if (this.width <= 1 || this.height <= 1) return;
    this.cursorNormX = Math.max(-1, Math.min(1, (clientX / this.width) * 2 - 1));
    this.cursorNormY = Math.max(-1, Math.min(1, (clientY / this.height) * 2 - 1));
  }

  addShake(trauma) {
    this.shakeTrauma = Math.min(1.0, this.shakeTrauma + trauma);
  }

  clearTransientVisuals() {
    this.troopTrails.clear();
    this.towerSprings.clear();
    this.shakeTrauma = 0;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, rect.width || window.innerWidth);
    this.height = Math.max(1, rect.height || window.innerHeight);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this._updateCamera();
  }

  getDesiredLayout() {
    const aspect = this.width / Math.max(1, this.height);
    return aspect < 0.95 ? 'portrait' : 'landscape';
  }

  getArenaScale() {
    return this.scale || 1;
  }

  /**
   * Scales world-space badges/text upward on compact mobile viewports so every
   * on-canvas label stays comfortably readable (>= 11.5–15px CSS).
   */
  getUiBadgeScale() {
    return Math.min(1.85, Math.max(1.0, 1 / Math.max(0.32, this.scale * 1.48)));
  }

  _updateCamera() {
    const aspect = this.width / Math.max(1, this.height);
    const viewportPortrait = aspect < 0.95;

    this.isPortrait = viewportPortrait;
    // Pure rigid -90° camera rotation in portrait (+ optional 180° flip for 1v1 online guest)
    // keeps every tower, distance, and wave identical while keeping towers & UI upright.
    const baseRot = viewportPortrait ? -Math.PI * 0.5 : 0;
    this.cameraRot = baseRot + (this.flipView180 ? Math.PI : 0);

    const isCompactPortrait = viewportPortrait && this.width < 640;
    const isCompactLandscape = !viewportPortrait && this.height < 520;
    const isPlaying = this.mode === 'playing';

    let safeTop = 10;
    let safeBottom = 10;
    let safeSide = 12;
    if (isPlaying) {
      if (isCompactPortrait) {
        safeTop = 70;
        safeBottom = 74;
        safeSide = 6;
      } else if (isCompactLandscape) {
        safeTop = 44;
        safeBottom = 50;
        safeSide = 10;
      } else {
        safeTop = 48;
        safeBottom = 50;
        safeSide = 12;
      }
    } else if (isCompactPortrait) {
      safeSide = 6;
    }

    const availW = Math.max(120, this.width - safeSide * 2);
    const availH = Math.max(120, this.height - safeTop - safeBottom);

    const effW = viewportPortrait ? this.arenaHeight : this.arenaWidth;
    const effH = viewportPortrait ? this.arenaWidth : this.arenaHeight;

    this.scale = Math.min(availW / effW, availH / effH);
    this.camScreenX = safeSide + availW * 0.5;
    this.camScreenY = safeTop + availH * 0.5;
  }

  worldToScreen(wx, wy) {
    const dx = (wx - this.arenaWidth * 0.5) * this.scale;
    const dy = (wy - this.arenaHeight * 0.5) * this.scale;
    const c = Math.cos(this.cameraRot);
    const s = Math.sin(this.cameraRot);
    return {
      x: this.camScreenX + dx * c - dy * s,
      y: this.camScreenY + dx * s + dy * c,
    };
  }

  /**
   * Exact inverse of camera transform (intentionally strips screen-shake so clicks never drift).
   */
  screenToArena(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left - this.camScreenX;
    const sy = clientY - rect.top - this.camScreenY;
    const c = Math.cos(-this.cameraRot);
    const s = Math.sin(-this.cameraRot);
    const rx = sx * c - sy * s;
    const ry = sx * s + sy * c;
    return {
      x: this.arenaWidth * 0.5 + rx / this.scale,
      y: this.arenaHeight * 0.5 + ry / this.scale,
    };
  }

  /**
   * Unit vector in logical arena coordinates that points straight UP on screen.
   */
  getScreenUpVector() {
    return {
      x: -Math.sin(this.cameraRot),
      y: -Math.cos(this.cameraRot),
    };
  }

  render(sim, inputState, dt, opts = null) {
    const safeDt = Math.min(0.05, Math.max(0, dt || 0.016));
    const tutorialState = opts?.tutorialState || null;
    this.time += safeDt;
    this.frameCounter++;

    if (sim && sim.arenaWidth && sim.arenaHeight) {
      if (sim.arenaWidth !== this.arenaWidth || sim.arenaHeight !== this.arenaHeight) {
        this.arenaWidth = sim.arenaWidth;
        this.arenaHeight = sim.arenaHeight;
        this._updateCamera();
      }
    }

    // Smooth cursor parallax
    const pLerp = Math.min(1, safeDt * 6);
    this.smoothCursorX += (this.cursorNormX - this.smoothCursorX) * pLerp;
    this.smoothCursorY += (this.cursorNormY - this.smoothCursorY) * pLerp;

    // Decay trauma-squared micro screen-shake (capped at 10px)
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTrauma > 0.001) {
      const mag = this.shakeTrauma * this.shakeTrauma * 10;
      shakeX = (Math.sin(this.time * 67.3) * 0.6 + (Math.random() - 0.5) * 0.8) * mag;
      shakeY = (Math.cos(this.time * 59.1) * 0.6 + (Math.random() - 0.5) * 0.8) * mag;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - safeDt * 2.4);
    }

    // Smooth ambient faction weights
    if (sim && typeof sim.getFactionSummary === 'function') {
      const sum = sim.getFactionSummary();
      const total = Math.max(1, sum.red.troops + sum.yellow.troops + sum.blue.troops);
      const wLerp = Math.min(1, safeDt * 2.2);
      this.nebulaWeights.red += (sum.red.troops / total - this.nebulaWeights.red) * wLerp;
      this.nebulaWeights.yellow += (sum.yellow.troops / total - this.nebulaWeights.yellow) * wLerp;
      this.nebulaWeights.blue += (sum.blue.troops / total - this.nebulaWeights.blue) * wLerp;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // LAYER 0 — Full-Bleed Atmospheric Obsidian Field + Ambient Faction Nebulas + Dot Matrix
    this._drawLayer0Backdrop(ctx, sim);

    // LAYER 1 — Parallax Kinetic Memphis Geometric Motifs (Full-Viewport Bleed)
    this._drawLayer1MemphisParallax(ctx);

    // Enter World Coordinate Space (Adaptive Widescreen / 90-deg Portrait + Shake)
    ctx.save();
    ctx.translate(this.camScreenX + shakeX, this.camScreenY + shakeY);
    if (this.cameraRot) ctx.rotate(this.cameraRot);
    ctx.scale(this.scale, this.scale);
    ctx.translate(-this.arenaWidth * 0.5, -this.arenaHeight * 0.5);

    if (sim) {
      // LAYER 2 — Soft Territory Light Fields, Floor Paint Splashes & Active Resonance Zones
      this._drawLayer2TerritoryAndZones(ctx, sim);

      // LAYER 3 — Sculpted Monolith Obstacles
      this._drawLayer3Obstacles(ctx, sim.obstacles);

      // LAYER 4 — Persistent Supply/Rally Lines & Interactive Command Vectors
      this._drawLayer4RoutesAndVectors(ctx, sim, inputState);

      // LAYER 4.5 — Interactive Tutorial Memphis Highlight Rings (under tower silhouettes)
      if (tutorialState && !tutorialState.completed) {
        this._drawTutorialHighlights(ctx, sim, tutorialState);
      }

      // LAYER 5 — Sculpted Multi-Layered Geometric Towers (Archetypes + Bold Memphis Tier II/III)
      this._drawLayer5Towers(ctx, sim, inputState, safeDt);

      // LAYER 6 — Expressive Troops with Tapered Comet Trails & Prism Laser Beams
      this._drawLayer6TroopsAndBeams(ctx, sim);

      // LAYER 7 — Particles, Velocity Sparks & Shockwaves
      this.particles.render(ctx);

      // LAYER 8 — Upright Battle Callouts, Archetype Micro-Tag, Launch Preview & Upgrade Pills
      this._drawLayer8WorldUI(ctx, sim, inputState, tutorialState, opts?.introCountdown || 0);
    }

    ctx.restore();

    // Subtle full-screen Overdrive chromatic edge pulse when player is in Overdrive
    if (sim && sim.momentum && sim.playerFaction) {
      const pm = sim.momentum[sim.playerFaction];
      if (pm && pm.overdriveLeft > 0) {
        this._drawOverdriveVignette(ctx, sim.playerFaction, pm.overdriveLeft);
      }
    }

    ctx.restore();
  }

  /* =========================================================================
     LAYER 0 — FULL-BLEED OBSIDIAN FIELD & ASYMMETRIC LIVING RYB GRID
     ========================================================================= */
  _traceAsymmetricGridRegions(ctx, w, h) {
    const b = this.backdrop;
    const flip = b.gridFlip;
    const shift = b.cutAngleShift;
    const xPos = (nx) => (flip ? (1 - nx) * w : nx * w);

    const regions = [];
    if (b.gridLayout === 0) {
      // Bold diagonal slash across upper-left + smaller counterbalancing lower-right wedge
      regions.push([
        [xPos(0), 0],
        [xPos(0.68 + shift), 0],
        [xPos(0.26 + shift), h],
        [xPos(0), h],
      ]);
      regions.push([
        [xPos(1), h],
        [xPos(0.66 - shift), h],
        [xPos(1), h * (0.48 - shift)],
      ]);
    } else if (b.gridLayout === 1) {
      // Asymmetric sweeping lower-left triangle + upper-right diagonal ribbon
      regions.push([
        [xPos(0), h * (0.28 + shift)],
        [xPos(0.62 + shift), h],
        [xPos(0), h],
      ]);
      regions.push([
        [xPos(0.46 - shift), 0],
        [xPos(1), 0],
        [xPos(1), h * (0.58 + shift)],
      ]);
    } else if (b.gridLayout === 2) {
      // Wide playful diagonal band slashing across the canvas + opposite corner accent
      regions.push([
        [xPos(0.18 + shift), 0],
        [xPos(0.76 + shift), 0],
        [xPos(0.42 + shift), h],
        [xPos(-0.08 + shift), h],
      ]);
      regions.push([
        [xPos(0.76), h],
        [xPos(1), h * 0.62],
        [xPos(1), h],
      ]);
    } else {
      // Split opposing diagonal corner planes (asymmetric sizes)
      regions.push([
        [xPos(0), 0],
        [xPos(0.56 + shift), 0],
        [xPos(0), h * (0.68 + shift)],
      ]);
      regions.push([
        [xPos(1), h],
        [xPos(0.42 - shift), h],
        [xPos(1), h * (0.28 - shift)],
      ]);
    }
    return regions;
  }

  _drawLayer0Backdrop(ctx, sim) {
    const w = this.width;
    const h = this.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = Math.hypot(w, h) * 0.65;

    // Deep midnight obsidian radial gradient
    const bg = ctx.createRadialGradient(cx, cy, maxR * 0.08, cx, cy, maxR);
    bg.addColorStop(0, '#0C1020');
    bg.addColorStop(0.58, '#070912');
    bg.addColorStop(1, '#030408');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle dynamic ambient primary-color nebula washes weighted by troop share
    const nebulaAnchors = [
      { key: 'red', x: w * 0.16, y: h * 0.22, w: this.nebulaWeights.red },
      { key: 'yellow', x: w * 0.84, y: h * 0.22, w: this.nebulaWeights.yellow },
      { key: 'blue', x: w * 0.5, y: h * 0.88, w: this.nebulaWeights.blue },
    ];
    for (let i = 0; i < nebulaAnchors.length; i++) {
      const a = nebulaAnchors[i];
      if (a.w < 0.02) continue;
      const rad = Math.max(w, h) * (0.34 + a.w * 0.22);
      const breathe = 0.88 + Math.sin(this.time * 0.6 + i * 2.1) * 0.12;
      this._drawGlow(ctx, a.key, a.x, a.y, rad, (0.045 + a.w * 0.085) * breathe);
    }

    // Asymmetric Diagonal-Cut Thin Architectural Grid + Living RYB Territory Tint
    const regions = this._traceAsymmetricGridRegions(ctx, w, h);
    const gridStep = w < 640 ? 34 : 46;
    const offX = ((w % gridStep) * 0.5) - this.smoothCursorX * 5;
    const offY = ((h % gridStep) * 0.5) - this.smoothCursorY * 5;

    ctx.save();
    // Clip to all asymmetric diagonal regions in one clean path
    ctx.beginPath();
    for (let r = 0; r < regions.length; r++) {
      const poly = regions[r];
      ctx.moveTo(poly[0][0], poly[0][1]);
      for (let p = 1; p < poly.length; p++) {
        ctx.lineTo(poly[p][0], poly[p][1]);
      }
      ctx.closePath();
    }
    ctx.clip();

    // Very subtle tinted plane lift inside the diagonal cut
    ctx.fillStyle = 'rgba(255, 255, 255, 0.016)';
    ctx.fillRect(0, 0, w, h);

    // Base thin 1px crisp architectural grid lines
    ctx.strokeStyle = 'rgba(215, 228, 255, 0.072)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offX; x < w + gridStep; x += gridStep) {
      const gx = Math.round(x) + 0.5;
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
    }
    for (let y = offY; y < h + gridStep; y += gridStep) {
      const gy = Math.round(y) + 0.5;
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
    }
    ctx.stroke();

    // Living Territory Grid Tint: illuminate nearby grid segments & + intersections in owning primary color!
    if (sim && sim.towers && sim.towers.length > 0) {
      for (let i = 0; i < sim.towers.length; i++) {
        const t = sim.towers[i];
        if (t.owner === 'neutral') continue;
        const scr = this.worldToScreen(t.x, t.y);
        const radiusPx = Math.max(95, (t.radius || 38) * this.scale * (3.6 + (t.tier || 1) * 0.45));
        const ramp = getRamp(t.owner);

        ctx.save();
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, radiusPx, 0, Math.PI * 2);
        ctx.clip();

        ctx.strokeStyle = ramp.core;
        ctx.globalAlpha = this.backgroundStyle === 'minimal' ? 0.13 : 0.24;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        const startX = Math.floor((scr.x - radiusPx - offX) / gridStep) * gridStep + offX;
        const startY = Math.floor((scr.y - radiusPx - offY) / gridStep) * gridStep + offY;
        for (let x = startX; x <= scr.x + radiusPx; x += gridStep) {
          const gx = Math.round(x) + 0.5;
          ctx.moveTo(gx, scr.y - radiusPx);
          ctx.lineTo(gx, scr.y + radiusPx);
        }
        for (let y = startY; y <= scr.y + radiusPx; y += gridStep) {
          const gy = Math.round(y) + 0.5;
          ctx.moveTo(scr.x - radiusPx, gy);
          ctx.lineTo(scr.x + radiusPx, gy);
        }
        ctx.stroke();

        // Tiny bright primary + marks at grid intersections
        ctx.globalAlpha = this.backgroundStyle === 'minimal' ? 0.2 : 0.42;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let x = startX; x <= scr.x + radiusPx; x += gridStep) {
          for (let y = startY; y <= scr.y + radiusPx; y += gridStep) {
            if ((x - scr.x) * (x - scr.x) + (y - scr.y) * (y - scr.y) > radiusPx * radiusPx) continue;
            ctx.moveTo(x - 3, y);
            ctx.lineTo(x + 3, y);
            ctx.moveTo(x, y - 3);
            ctx.lineTo(x, y + 3);
          }
        }
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore(); // end diagonal grid clip

    // Crisp playful primary-tinted diagonal cut hairlines framing the asymmetric grid edges
    if (this.backgroundStyle !== 'minimal') {
      ctx.save();
      for (let r = 0; r < regions.length; r++) {
        const poly = regions[r];
        const cutColor =
          r === 0 ? getRamp(this.backdrop.edgeAccentColor).core : getRamp(this.backdrop.secondAccentColor).core;
        ctx.strokeStyle = cutColor;
        ctx.globalAlpha = r === 0 ? 0.24 : 0.18;
        ctx.lineWidth = 1.5;
        ctx.setLineDash(r === 0 ? [10, 8] : [5, 7]);
        ctx.beginPath();
        ctx.moveTo(poly[0][0], poly[0][1]);
        for (let p = 1; p < poly.length; p++) {
          ctx.lineTo(poly[p][0], poly[p][1]);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Faint central geometric orbital guide ring in world proportions (pure atmosphere)
    if (sim) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';
      ctx.lineWidth = 1.5;
      const ringR = Math.min(w, h) * 0.34;
      ctx.setLineDash([6, 12]);
      ctx.lineDashOffset = this.time * 6;
      ctx.beginPath();
      ctx.arc(this.camScreenX, this.camScreenY, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  /* =========================================================================
     LAYER 1 — STRICT-RYB SCATTERED PILL SPRINKLES & GEOMETRIC GRAPHIC ACCENTS
     ========================================================================= */
  _drawLayer1MemphisParallax(ctx) {
    if (this.backgroundStyle === 'minimal') return;

    const w = this.width;
    const h = this.height;
    const scaleFactor = Math.max(0.75, Math.min(1.18, Math.min(w, h) / 740));
    const { pills, motifs } = this.backdrop;
    const isPlaying = this.mode === 'playing';
    const centerAtten = (px, py) => {
      if (!isPlaying) return 1;
      const dx = (px - w * 0.5) / (w * 0.45);
      const dy = (py - h * 0.5) / (h * 0.45);
      const d = Math.min(1, Math.hypot(dx, dy));
      return 0.42 + 0.58 * d * d;
    };

    ctx.save();

    // 1A. Small scattered tilted pill sprinkles (strictly Red / Yellow / Blue / White — distinct from round glowing troops!)
    for (let i = 0; i < pills.length; i++) {
      const p = pills[i];
      const px =
        p.nx * w +
        Math.sin(this.time * 0.22 + p.phase) * 5 -
        this.smoothCursorX * 11 * p.depth;
      const py =
        p.ny * h +
        Math.cos(this.time * 0.19 + p.phase * 1.2) * 5 -
        this.smoothCursorY * 10 * p.depth;
      const len = p.len * scaleFactor;
      const thick = p.thick * scaleFactor;
      const ramp = getRamp(p.color);
      const atten = centerAtten(px, py);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(p.rot + Math.sin(this.time * 0.28 + p.phase) * 0.08);
      ctx.globalAlpha = (p.hollow ? 0.28 : 0.22) * atten;

      ctx.beginPath();
      ctx.roundRect(-len * 0.5, -thick * 0.5, len, thick, thick * 0.5);
      if (p.hollow) {
        ctx.strokeStyle = ramp.core;
        ctx.lineWidth = 1.65 * scaleFactor;
        ctx.stroke();
      } else {
        ctx.fillStyle = ramp.core;
        ctx.fill();
      }
      ctx.restore();
    }

    // 1B. Playful asymmetric primary-color geometric graphic accents (strictly RYB + White)
    for (let i = 0; i < motifs.length; i++) {
      const m = motifs[i];
      const px =
        m.nx * w +
        Math.sin(this.time * 0.24 + i * 1.7) * 8 -
        this.smoothCursorX * 15 * m.depth;
      const py =
        m.ny * h +
        Math.cos(this.time * 0.21 + i * 1.3) * 7 -
        this.smoothCursorY * 13 * m.depth;
      const s = m.s * scaleFactor;
      const ramp = getRamp(m.color);
      const accentRamp = getRamp(m.accent || 'white');

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(m.rot + this.time * m.speed);
      const baseAlpha = m.depth >= 0.55 ? 0.27 : 0.19;
      ctx.globalAlpha = baseAlpha;
      ctx.strokeStyle = ramp.core;
      ctx.fillStyle = ramp.core;
      ctx.lineWidth = 2.8 * scaleFactor;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (m.type === 'squiggle') {
        const traceWave = (ox, oy) => {
          ctx.beginPath();
          ctx.moveTo(-s * 1.1 + ox, oy);
          ctx.quadraticCurveTo(-s * 0.78 + ox, -s * 0.45 + oy, -s * 0.42 + ox, oy);
          ctx.quadraticCurveTo(-s * 0.06 + ox, s * 0.45 + oy, s * 0.3 + ox, oy);
          ctx.quadraticCurveTo(s * 0.66 + ox, -s * 0.45 + oy, s * 1.0 + ox, oy);
          ctx.stroke();
        };
        ctx.strokeStyle = accentRamp.core;
        ctx.globalAlpha = baseAlpha * 0.45;
        traceWave(3, 3.5);
        ctx.strokeStyle = ramp.core;
        ctx.globalAlpha = baseAlpha;
        traceWave(0, 0);
      } else if (m.type === 'zigzag') {
        const traceZig = (ox, oy) => {
          ctx.beginPath();
          ctx.moveTo(-s + ox, s * 0.22 + oy);
          ctx.lineTo(-s * 0.58 + ox, -s * 0.26 + oy);
          ctx.lineTo(-s * 0.16 + ox, s * 0.22 + oy);
          ctx.lineTo(s * 0.26 + ox, -s * 0.26 + oy);
          ctx.lineTo(s * 0.68 + ox, s * 0.22 + oy);
          ctx.lineTo(s * 1.05 + ox, -s * 0.26 + oy);
          ctx.stroke();
        };
        ctx.strokeStyle = accentRamp.core;
        ctx.globalAlpha = baseAlpha * 0.45;
        traceZig(3, 3.5);
        ctx.strokeStyle = ramp.core;
        ctx.globalAlpha = baseAlpha;
        traceZig(0, 0);
      } else if (m.type === 'arch') {
        ctx.fillStyle = ramp.core;
        ctx.globalAlpha = baseAlpha * 0.42;
        ctx.beginPath();
        ctx.arc(0, s * 0.2, s * 0.82, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = baseAlpha;
        ctx.strokeStyle = accentRamp.core;
        ctx.lineWidth = 2.4 * scaleFactor;
        ctx.beginPath();
        ctx.arc(4, s * 0.2 + 4, s * 0.82, Math.PI, 0);
        ctx.closePath();
        ctx.stroke();
      } else if (m.type === 'offsetTri') {
        const traceTri = (ox, oy) => {
          ctx.beginPath();
          ctx.moveTo(ox, -s * 0.88 + oy);
          ctx.lineTo(s * 0.8 + ox, s * 0.68 + oy);
          ctx.lineTo(-s * 0.8 + ox, s * 0.68 + oy);
          ctx.closePath();
        };
        ctx.fillStyle = ramp.core;
        ctx.globalAlpha = baseAlpha * 0.4;
        traceTri(0, 0);
        ctx.fill();
        ctx.strokeStyle = accentRamp.core;
        ctx.globalAlpha = baseAlpha;
        ctx.lineWidth = 2.2 * scaleFactor;
        traceTri(4.5, 4.5);
        ctx.stroke();
      } else if (m.type === 'checker') {
        const cell = s * 0.32;
        const startX = -cell * 2.5;
        const startY = -cell;
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 5; c++) {
            ctx.fillStyle = (r + c) % 2 === 0 ? ramp.core : accentRamp.core;
            ctx.globalAlpha = (r + c) % 2 === 0 ? baseAlpha * 0.95 : baseAlpha * 0.42;
            ctx.fillRect(startX + c * cell, startY + r * cell, cell - 1, cell - 1);
          }
        }
      } else if (m.type === 'dotCluster') {
        const gap = s * 0.56;
        for (let r = 0; r < 2; r++) {
          for (let c = -1; c <= 1; c++) {
            ctx.fillStyle = (r + c) % 2 === 0 ? ramp.core : accentRamp.core;
            ctx.beginPath();
            ctx.arc(c * gap + (r ? gap * 0.35 : 0), (r - 0.5) * gap, 3.0 * scaleFactor, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (m.type === 'confettiRing') {
        ctx.strokeStyle = ramp.core;
        ctx.lineWidth = 3.0 * scaleFactor;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.78, -0.3, Math.PI * 1.15);
        ctx.stroke();
        ctx.fillStyle = accentRamp.core;
        ctx.beginPath();
        ctx.arc(s * 0.45, -s * 0.42, 3.6 * scaleFactor, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /* =========================================================================
     LAYER 2 — TERRITORY LIGHT FIELDS, FLOOR PAINT SPLASHES & RESONANCE ZONES
     ========================================================================= */
  _drawLayer2TerritoryAndZones(ctx, sim) {
    // 2A. Soft additive territory light fields under owned towers
    for (let i = 0; i < sim.towers.length; i++) {
      const t = sim.towers[i];
      if (t.owner === 'neutral') {
        this._drawGlow(ctx, 'neutral', t.x, t.y, (t.radius || 38) * 3.1, 0.08);
        continue;
      }
      const tier = t.tier || 1;
      const cap = t.softCap || SIM_CONFIG.softSpawnCap || 50;
      const fullness = Math.min(1, t.garrison / Math.max(1, cap));
      const pulse = 1 + Math.sin(this.time * 2.6 + t.id * 1.1) * 0.05;
      const glowR = (t.radius || 38) * (4.4 + tier * 0.65 + fullness * 0.8) * pulse;
      const isOd = sim.momentum?.[t.owner]?.overdriveLeft > 0;
      const alpha = (0.17 + fullness * 0.08 + (tier - 1) * 0.03) * (isOd ? 1.35 : 1);
      this._drawGlow(ctx, t.owner, t.x, t.y, glowR, Math.min(0.4, alpha));
    }

    // 2B. Lingering translucent secondary-color floor paint splashes
    this.particles.renderFloorDecals(ctx);

    // 2C. Active Secondary-Color Chromatic Resonance Zones
    const zones = sim.zones || [];
    for (let i = 0; i < zones.length; i++) {
      this._drawResonanceZone(ctx, zones[i]);
    }
  }

  _drawResonanceZone(ctx, z) {
    const ramp = getRamp(z.type);
    const lifeRatio = Math.max(0, Math.min(1, z.life / Math.max(0.01, z.maxLife)));
    const fade = Math.min(1, z.life / 1.2) * Math.min(1, (z.maxLife - z.life) / 0.35 + 0.05);
    const r = z.radius || 120;

    // Soft additive pool
    this._drawGlow(ctx, z.type, z.x, z.y, r * 1.4, 0.28 * fade);

    ctx.save();
    ctx.translate(z.x, z.y);

    // Translucent interior tint disc
    ctx.globalAlpha = 0.13 * fade;
    ctx.fillStyle = ramp.core;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Distinct interior geometric motif per secondary color
    ctx.save();
    ctx.strokeStyle = ramp.hi;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.32 * fade;

    if (z.type === 'orange') {
      // Solar Surge: 3 rotating energetic velocity chevrons
      ctx.rotate(this.time * 0.75);
      for (let k = 0; k < 3; k++) {
        ctx.save();
        ctx.rotate((k * Math.PI * 2) / 3);
        const shift = ((this.time * 42) % 34) - 17;
        ctx.beginPath();
        ctx.moveTo(r * 0.32 + shift, -12);
        ctx.lineTo(r * 0.44 + shift, 0);
        ctx.lineTo(r * 0.32 + shift, 12);
        ctx.stroke();
        ctx.restore();
      }
    } else if (z.type === 'green') {
      // Verdant Ward: steady hexagonal bastion lattice
      const hexR = r * (0.58 + Math.sin(this.time * 2.4) * 0.03);
      ctx.rotate(this.time * 0.18);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        const hx = Math.cos(a) * hexR;
        const hy = Math.sin(a) * hexR;
        if (k === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.stroke();
    } else {
      // Void Vortex: counter-rotating inward spiral arcs + core pulse
      ctx.rotate(-this.time * 1.05);
      for (let k = 0; k < 3; k++) {
        const startA = (k * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.56, startA, startA + 1.15);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.32, startA + 0.5, startA + 1.5);
        ctx.stroke();
      }
      if (z.dominantFaction && COLORS[z.dominantFaction]) {
        ctx.globalAlpha = 0.55 * fade;
        ctx.fillStyle = COLORS[z.dominantFaction];
        ctx.beginPath();
        ctx.arc(0, 0, 7 + Math.sin(this.time * 6) * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Rotating dashed outer perimeter
    ctx.save();
    ctx.rotate(this.time * (z.type === 'purple' ? -0.45 : 0.35));
    ctx.globalAlpha = 0.55 * fade;
    ctx.strokeStyle = ramp.core;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Smooth remaining-lifetime arc
    ctx.globalAlpha = 0.85 * fade;
    ctx.strokeStyle = ramp.hi;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, -Math.PI * 0.5, -Math.PI * 0.5 + lifeRatio * Math.PI * 2);
    ctx.stroke();

    // Camera-upright bold zone name + crisp functional effect pill
    const meta = ZONE_META[z.type];
    const zoneCfg = RESONANCE_ZONES?.[z.type];
    const title = z.shortLabel || zoneCfg?.shortLabel || meta?.title;
    const effect = zoneCfg?.effectLabel || meta?.sub;
    if (title) {
      const badgeScale = Math.min(1.55, this.getUiBadgeScale());
      ctx.save();
      if (this.cameraRot) ctx.rotate(-this.cameraRot);
      ctx.translate(0, r - 24);
      ctx.scale(badgeScale, badgeScale);
      ctx.globalAlpha = 0.96 * fade;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const titleY = -12;
      ctx.font = '800 12.5px "Space Grotesk", Arial, sans-serif';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(4, 6, 14, 0.94)';
      ctx.strokeText(title, 0, titleY);
      ctx.fillStyle = ramp.hi;
      ctx.fillText(title, 0, titleY);

      if (effect) {
        const pillY = 8;
        ctx.font = '800 11px "Space Grotesk", Arial, sans-serif';
        const tw = ctx.measureText(effect).width;
        const pw = Math.max(82, tw + 16);
        const ph = 20;

        // Crisp dark contrast pill with vibrant zone-color border
        ctx.fillStyle = 'rgba(5, 8, 18, 0.92)';
        ctx.strokeStyle = ramp.core;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-pw * 0.5, pillY - ph * 0.5, pw, ph, 10);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(effect, 0, pillY + 0.5);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  /* =========================================================================
     LAYER 3 — BOLD GRAPHIC GEOMETRIC OBSTACLES
     ========================================================================= */
  _drawLayer3Obstacles(ctx, obstacles) {
    if (!obstacles || obstacles.length === 0) return;

    const accentPalette = ['#FF3347', '#FFD91A', '#1A8CFF'];

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const dx = obs.bx - obs.ax;
      const dy = obs.by - obs.ay;
      const len = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const mx = (obs.ax + obs.bx) * 0.5;
      const my = (obs.ay + obs.by) * 0.5;
      const r = obs.radius;
      const half = len * 0.5;
      const capAccent = accentPalette[i % accentPalette.length];

      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(angle);

      const traceCapsule = (ox = 0, oy = 0, rad = r) => {
        ctx.beginPath();
        ctx.arc(-half + ox, oy, rad, Math.PI * 0.5, Math.PI * 1.5);
        ctx.arc(half + ox, oy, rad, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.closePath();
      };

      // Hard-edge graphic offset shadow (playful print feel)
      traceCapsule(6, 7, r);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.stroke();

      // Deep ink body
      traceCapsule(0, 0, r);
      ctx.fillStyle = '#141928';
      ctx.fill();

      // Bold high-contrast diagonal graphic stripes inside capsule
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 4.5;
      for (let sx = -half - r - 24; sx < half + r + 24; sx += 15) {
        ctx.beginPath();
        ctx.moveTo(sx, -r - 6);
        ctx.lineTo(sx + 16, r + 6);
        ctx.stroke();
      }
      ctx.restore();

      // Crisp bright white graphic outline
      traceCapsule(0, 0, r);
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = 'rgba(235, 242, 255, 0.78)';
      ctx.stroke();

      // Contrasting geometric bullseye endcap studs
      for (const ex of [-half, half]) {
        ctx.fillStyle = '#070912';
        ctx.beginPath();
        ctx.arc(ex, 0, Math.max(4.5, r * 0.42), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.fillStyle = capAccent;
        ctx.beginPath();
        ctx.arc(ex, 0, Math.max(2.2, r * 0.19), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  /* =========================================================================
     LAYER 4 — PERSISTENT SUPPLY / RALLY LINES & ACTIVE COMMAND VECTORS
     ========================================================================= */
  _drawLayer4RoutesAndVectors(ctx, sim, inputState) {
    // 4A. Persistent Supply / Rally curved tethers
    for (let i = 0; i < sim.towers.length; i++) {
      const src = sim.towers[i];
      if (src.rallyTargetId == null || src.owner === 'neutral') continue;
      const dst = sim.towersById.get(src.rallyTargetId);
      if (!dst) continue;
      this._drawRallyTether(ctx, src, dst, src.owner === sim.playerFaction);
    }

    // 4B. Active drag OR tap-selected hover preview vectors
    if (!inputState) return;
    if (inputState.isDragging || (inputState.mode === 'selected' && inputState.targetTower)) {
      this._drawDragVectors(ctx, sim, inputState);
    }
  }

  _drawRallyTether(ctx, src, dst, isPlayer) {
    const ramp = getRamp(src.owner);
    const dx = dst.x - src.x;
    const dy = dst.y - src.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const curveAmt = Math.min(34, dist * 0.08);
    const cx = (src.x + dst.x) * 0.5 + nx * curveAmt;
    const cy = (src.y + dst.y) * 0.5 + ny * curveAmt;

    ctx.save();
    // Subtle glow curve
    ctx.strokeStyle = ramp.core;
    ctx.globalAlpha = isPlayer ? 0.22 : 0.12;
    ctx.lineWidth = isPlayer ? 8 : 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(src.x, src.y);
    ctx.quadraticCurveTo(cx, cy, dst.x, dst.y);
    ctx.stroke();

    // Animated dashed supply line
    ctx.globalAlpha = isPlayer ? 0.72 : 0.4;
    ctx.strokeStyle = isPlayer ? ramp.hi : ramp.core;
    ctx.lineWidth = isPlayer ? 2.4 : 1.8;
    ctx.setLineDash([8, 12]);
    ctx.lineDashOffset = -this.time * 46;
    ctx.beginPath();
    ctx.moveTo(src.x, src.y);
    ctx.quadraticCurveTo(cx, cy, dst.x, dst.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3 gliding luminous energy beads along curve
    const beadCount = Math.max(2, Math.min(5, Math.floor(dist / 130)));
    ctx.fillStyle = COLORS.white;
    ctx.globalAlpha = isPlayer ? 0.85 : 0.45;
    for (let b = 0; b < beadCount; b++) {
      const t = ((this.time * 0.42 + b / beadCount) % 1);
      const omt = 1 - t;
      const bx = omt * omt * src.x + 2 * omt * t * cx + t * t * dst.x;
      const by = omt * omt * src.y + 2 * omt * t * cy + t * t * dst.y;
      ctx.beginPath();
      ctx.arc(bx, by, isPlayer ? 3.2 : 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawDragVectors(ctx, sim, inputState) {
    const playerRamp = getRamp(sim.playerFaction);
    const target = inputState.targetTower;
    const endX = target && !inputState.isCancel ? target.x : inputState.cursor.x;
    const endY = target && !inputState.isCancel ? target.y : inputState.cursor.y;

    let lineColor = playerRamp.core;
    if (inputState.isRallyAction) {
      lineColor = '#FFFFFF';
    } else if (target && !inputState.isCancel && target.owner !== sim.playerFaction) {
      lineColor = getMixColor(sim.playerFaction, target.owner);
    }

    const sources =
      inputState.validSourceIds && inputState.validSourceIds.length > 0
        ? inputState.validSourceIds
        : inputState.selectedTowerIds || [];

    ctx.save();
    for (let i = 0; i < sources.length; i++) {
      const src = sim.towersById.get(sources[i]);
      if (!src) continue;

      // Soft wide translucent beam
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = lineColor;
      ctx.globalAlpha = inputState.isCancel ? 0.12 : 0.24;
      ctx.lineWidth = inputState.isRallyAction ? 12 : 16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      // Animated crisp dashed centerline
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = inputState.isCancel ? 0.35 : 0.94;
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 3.2;
      ctx.setLineDash(inputState.isRallyAction ? [6, 8] : [12, 8]);
      ctx.lineDashOffset = -this.time * 64;
      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Directional chevron tip near target
      if (!inputState.isCancel) {
        const dx = endX - src.x;
        const dy = endY - src.y;
        const d = Math.hypot(dx, dy);
        if (d > 56) {
          const ang = Math.atan2(dy, dx);
          const stopDist = target ? (target.radius || 38) + 20 : 14;
          const ax = endX - Math.cos(ang) * stopDist;
          const ay = endY - Math.sin(ang) * stopDist;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.fillStyle = lineColor;
          ctx.beginPath();
          ctx.moveTo(8, 0);
          ctx.lineTo(-6, -6.5);
          ctx.lineTo(-3, 0);
          ctx.lineTo(-6, 6.5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Target Lock Magnetic Reticle + Rally-Hold Lock Ring
    if (target && !inputState.isCancel) {
      const tr = (target.radius || 38) + (inputState.isSnapped ? 15 : 13);
      const pulse = 1 + Math.sin(this.time * 10) * 0.05;
      const rad = tr * pulse;

      ctx.save();
      ctx.translate(target.x, target.y);
      ctx.rotate(this.time * 1.4);
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'round';
      // 4 crisp rotating geometric target brackets
      for (let b = 0; b < 4; b++) {
        const a0 = (b * Math.PI) / 2 + 0.25;
        const a1 = a0 + Math.PI * 0.26;
        ctx.beginPath();
        ctx.arc(0, 0, rad, a0, a1);
        ctx.stroke();
      }
      ctx.restore();

      // Radial Rally-Hold Lock Progress Ring (0..1)
      if (inputState.rallyHoldProgress > 0.04) {
        const p = Math.min(1, inputState.rallyHoldProgress);
        ctx.save();
        ctx.strokeStyle = '#FFF5A8';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(target.x, target.y, rad + 9, -Math.PI * 0.5, -Math.PI * 0.5 + p * Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = playerRamp.core;
      ctx.beginPath();
      ctx.arc(endX, endY, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* =========================================================================
     LAYER 5 — SCULPTED MULTI-LAYERED GEOMETRIC TOWERS
     ========================================================================= */
  _traceArchetypePath(ctx, archetype, r) {
    if (archetype === 'prism') {
      // Rounded equilateral triangle pointing camera-upward
      const pts = [];
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI * 0.5 + (i * Math.PI * 2) / 3;
        pts.push({ x: Math.cos(a) * r * 1.18, y: Math.sin(a) * r * 1.18 });
      }
      const cornerR = r * 0.28;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const p0 = pts[(i + 2) % 3];
        const p1 = pts[i];
        const p2 = pts[(i + 1) % 3];
        const mx = (p0.x + p1.x) * 0.5;
        const my = (p0.y + p1.y) * 0.5;
        if (i === 0) ctx.moveTo(mx, my);
        ctx.arcTo(p1.x, p1.y, p2.x, p2.y, cornerR);
      }
      ctx.closePath();
    } else if (archetype === 'bastion') {
      // Chamfered fortified square / octagon citadel
      const s = r * 0.94;
      const c = r * 0.34;
      ctx.beginPath();
      ctx.moveTo(-s + c, -s);
      ctx.lineTo(s - c, -s);
      ctx.lineTo(s, -s + c);
      ctx.lineTo(s, s - c);
      ctx.lineTo(s - c, s);
      ctx.lineTo(-s + c, s);
      ctx.lineTo(-s, s - c);
      ctx.lineTo(-s, -s + c);
      ctx.closePath();
    } else {
      // Forge: clean celestial circle
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
    }
  }

  _stepTowerSpring(tower, dt) {
    let sp = this.towerSprings.get(tower.id);
    if (!sp) {
      sp = { s: 1, v: 0, lastCap: 0, lastUpg: 0 };
      this.towerSprings.set(tower.id, sp);
    }

    if (tower.captureFlash > sp.lastCap + 0.35) {
      sp.v += 3.8;
    }
    if (tower.upgradeFlash > sp.lastUpg + 0.35) {
      sp.v += 3.4;
    }
    sp.lastCap = tower.captureFlash || 0;
    sp.lastUpg = tower.upgradeFlash || 0;

    // Harmonic spring returning scale to 1.0
    const accel = (1.0 - sp.s) * 190 - sp.v * 14;
    sp.v += accel * dt;
    sp.s += sp.v * dt;
    return sp.s;
  }

  _drawLayer5Towers(ctx, sim, inputState, dt) {
    const selectedSet = new Set(inputState?.selectedTowerIds || []);

    for (let i = 0; i < sim.towers.length; i++) {
      const t = sim.towers[i];
      const ramp = getRamp(t.owner);
      const archetype = t.archetype || 'forge';
      const tier = t.tier || 1;
      const baseR = t.radius || SIM_CONFIG.towerRadius || 38;
      const tierScale = tier === 3 ? 1.1 : tier === 2 ? 1.05 : 1.0;
      const springScale = this._stepTowerSpring(t, dt);
      const recoil = Math.min(1, t.hitRecoil || 0);
      const breathe =
        t.owner !== 'neutral'
          ? 1 + Math.sin(this.time * 2.8 + t.id * 1.4) * 0.015
          : 1;

      const scaleX = tierScale * springScale * breathe * (1 + recoil * 0.09);
      const scaleY = tierScale * springScale * breathe * (1 - recoil * 0.07);

      const isSelected = selectedSet.has(t.id);
      const isHovered =
        !inputState?.isDragging &&
        inputState?.hoverTowerId === t.id &&
        t.owner === sim.playerFaction;
      const isOverdrive = Boolean(sim.momentum?.[t.owner]?.overdriveLeft > 0);

      ctx.save();
      ctx.translate(t.x, t.y);
      // Keep tower silhouettes, crowns, and numerals camera-upright on portrait
      if (this.cameraRot) ctx.rotate(-this.cameraRot);

      // 5A. Subtle orbit guide track ring
      const orbitMid =
        ((SIM_CONFIG.orbitMinRadius || 47) + (SIM_CONFIG.orbitMaxRadius || 68)) * 0.5;
      ctx.strokeStyle = ramp.core;
      ctx.globalAlpha = t.owner === 'neutral' ? 0.07 : 0.14;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, orbitMid, 0, Math.PI * 2);
      ctx.stroke();

      // 5B. Overdrive radiant corona
      if (isOverdrive) {
        ctx.save();
        ctx.rotate(this.time * 1.9);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.65 + Math.sin(this.time * 10) * 0.2;
        ctx.strokeStyle = '#FFF5A8';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, baseR * tierScale + 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 5C. Selection / Hover crisp luminous halo (supports drag-chain & tap-select)
      if (isSelected || isHovered) {
        ctx.save();
        ctx.globalAlpha = isSelected ? 0.96 : 0.55;
        ctx.strokeStyle = COLORS.white;
        ctx.lineWidth = isSelected ? 3.5 : 2;
        if (!isSelected) ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, baseR * tierScale + 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 5D. Bold Memphis Geometric Accents for Tier 2 & Tier 3 Upgraded Towers
      if (tier === 2) {
        // Tier 2: Contrasting black-and-white polka-dot & bold dashed Memphis collar
        const collarR = baseR * tierScale + 9.5;
        ctx.save();
        ctx.rotate(this.time * 0.42);

        // Bold dark ink backing collar for razor-sharp contrast
        ctx.strokeStyle = '#070912';
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.arc(0, 0, collarR, 0, Math.PI * 2);
        ctx.stroke();

        // Crisp high-contrast white dashed Memphis band
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3.2;
        ctx.setLineDash([8, 9]);
        ctx.beginPath();
        ctx.arc(0, 0, collarR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Contrasting polka-dot pips around collar
        const dotCount = 8;
        for (let d = 0; d < dotCount; d++) {
          const a = (d * Math.PI * 2) / dotCount + 0.22;
          const dx = Math.cos(a) * collarR;
          const dy = Math.sin(a) * collarR;
          ctx.fillStyle = d % 2 === 0 ? '#FFFFFF' : '#070912';
          ctx.strokeStyle = d % 2 === 0 ? '#070912' : '#FFFFFF';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(dx, dy, 2.7, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();

        // 3 chunky floating Memphis micro-shapes orbiting gently around the rim:
        // (0) bold zigzag squiggle, (1) crisp hollow triangle, (2) chunky pill dash
        const shapeOrbitR = baseR * tierScale + 20;
        const baseOrbitAngle = this.time * 0.52 + t.id * 0.9;
        for (let s = 0; s < 3; s++) {
          const a = baseOrbitAngle + (s * Math.PI * 2) / 3;
          const sx = Math.cos(a) * shapeOrbitR;
          const sy = Math.sin(a) * shapeOrbitR;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(a + Math.PI * 0.5 + Math.sin(this.time * 2.2 + s) * 0.22);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          if (s === 0) {
            // Bold zigzag squiggle
            ctx.beginPath();
            ctx.moveTo(-7.5, -2.5);
            ctx.lineTo(-2.5, 3);
            ctx.lineTo(2.5, -3);
            ctx.lineTo(7.5, 2.5);
            ctx.strokeStyle = '#070912';
            ctx.lineWidth = 5.4;
            ctx.stroke();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2.6;
            ctx.stroke();
          } else if (s === 1) {
            // Crisp hollow Memphis triangle
            ctx.beginPath();
            ctx.moveTo(0, -6.5);
            ctx.lineTo(6.2, 4.8);
            ctx.lineTo(-6.2, 4.8);
            ctx.closePath();
            ctx.strokeStyle = '#070912';
            ctx.lineWidth = 5.2;
            ctx.stroke();
            ctx.strokeStyle = ramp.hi;
            ctx.lineWidth = 2.4;
            ctx.stroke();
          } else {
            // Chunky pill dash
            ctx.beginPath();
            ctx.moveTo(-6.2, 0);
            ctx.lineTo(6.2, 0);
            ctx.strokeStyle = '#070912';
            ctx.lineWidth = 7.2;
            ctx.stroke();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 3.8;
            ctx.stroke();
            ctx.strokeStyle = ramp.hi;
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
          ctx.restore();
        }
      } else if (tier >= 3) {
        // Tier 3 (MAX — Memphis Kinetic Crown):
        // 1. Animated zigzag starburst spikes pulsing subtly around perimeter
        const haloR = baseR * tierScale + 10.5;
        const spikeCount = 14;
        const spikePulse = Math.sin(this.time * 4.5 + t.id) * 2.2;
        ctx.save();
        ctx.rotate(-this.time * 0.34);
        ctx.beginPath();
        for (let k = 0; k < spikeCount * 2; k++) {
          const a = (k * Math.PI) / spikeCount;
          const rad = k % 2 === 0 ? haloR + 10.5 + spikePulse : haloR + 3.2;
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#070912';
        ctx.lineWidth = 4.6;
        ctx.stroke();
        ctx.strokeStyle = '#FFF5A8';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();

        // 2. Bold alternating striped / checkerboard Memphis outer halo ring
        const segs = 16;
        const segSpan = (Math.PI * 2) / segs;
        ctx.save();
        ctx.rotate(this.time * 0.56);
        for (let k = 0; k < segs; k++) {
          const a0 = k * segSpan;
          const a1 = a0 + segSpan + 0.015;
          ctx.strokeStyle = k % 2 === 0 ? '#FFFFFF' : '#070912';
          ctx.lineWidth = 5.4;
          ctx.beginPath();
          ctx.arc(0, 0, haloR, a0, a1);
          ctx.stroke();
        }
        // Crisp outer hairline + warm gold inner trim
        ctx.strokeStyle = '#070912';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, haloR + 3.1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#FFF5A8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, haloR - 3.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // 3. Orbiting Memphis geometric confetti shapes (mini triangles, tilted squares, diamonds)
        const confOrbitR = baseR * tierScale + 25.5;
        const confAngle0 = this.time * 0.68 + t.id * 1.1;
        const confColors = ['#FFFFFF', ramp.hi, ramp.core];
        for (let c = 0; c < 6; c++) {
          const a = confAngle0 + (c * Math.PI * 2) / 6;
          const cx = Math.cos(a) * confOrbitR;
          const cy = Math.sin(a) * confOrbitR;
          const fill = confColors[c % 3];
          const shapeType = c % 3;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(this.time * (c % 2 === 0 ? 1.8 : -1.5) + c);
          ctx.fillStyle = fill;
          ctx.strokeStyle = '#070912';
          ctx.lineWidth = 2.0;
          ctx.lineJoin = 'round';

          if (shapeType === 0) {
            // Mini Memphis triangle
            ctx.beginPath();
            ctx.moveTo(0, -5.8);
            ctx.lineTo(5.4, 4.4);
            ctx.lineTo(-5.4, 4.4);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (shapeType === 1) {
            // Tilted geometric square
            ctx.beginPath();
            ctx.rect(-4.2, -4.2, 8.4, 8.4);
            ctx.fill();
            ctx.stroke();
          } else {
            // Crisp diamond
            ctx.beginPath();
            ctx.moveTo(0, -6.2);
            ctx.lineTo(4.6, 0);
            ctx.lineTo(0, 6.2);
            ctx.lineTo(-4.6, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 5E. Liquid radial spawn progress arc (with bright leading spark dot)
      const softCap = t.softCap || SIM_CONFIG.softSpawnCap || 50;
      const spawnInt = t.spawnInterval || SIM_CONFIG.spawnInterval || 1.25;
      if (t.owner !== 'neutral' && t.garrison < softCap) {
        const progress = Math.max(0, Math.min(1, (t.spawnTimer || 0) / spawnInt));
        const arcR = baseR * tierScale + 4.5;
        const startA = -Math.PI * 0.5;
        const endA = startA + progress * Math.PI * 2;

        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.strokeStyle = ramp.hi;
        ctx.lineWidth = 2.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, arcR, startA, endA);
        ctx.stroke();

        // Bright leading spark dot
        if (progress > 0.03) {
          ctx.fillStyle = COLORS.white;
          ctx.beginPath();
          ctx.arc(Math.cos(endA) * arcR, Math.sin(endA) * arcR, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 5F. Sculpted Tower Body (with spring squash & stretch)
      ctx.save();
      ctx.scale(scaleX, scaleY);

      // Soft dark elevation drop shadow
      ctx.save();
      ctx.translate(0, 6);
      this._traceArchetypePath(ctx, archetype, baseR);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
      ctx.fill();
      ctx.restore();

      // Multi-stop luminous radial body fill
      this._traceArchetypePath(ctx, archetype, baseR);
      const bodyGrad = ctx.createRadialGradient(-baseR * 0.28, -baseR * 0.3, baseR * 0.1, 0, 0, baseR * 1.2);
      bodyGrad.addColorStop(0, ramp.hi);
      bodyGrad.addColorStop(0.45, ramp.core);
      bodyGrad.addColorStop(1, ramp.deep);
      ctx.fillStyle = bodyGrad;
      ctx.globalAlpha = 1;
      ctx.fill();

      // Subtle inner architectural bevel line (archetype identity)
      ctx.save();
      this._traceArchetypePath(ctx, archetype, baseR * 0.76);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      // Bastion corner studs or Prism turret reticle detail
      if (archetype === 'bastion') {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        const off = baseR * 0.62;
        for (const [bx, by] of [[-off, -off], [off, -off], [off, off], [-off, off]]) {
          ctx.beginPath();
          ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (archetype === 'prism') {
        // Subtle glowing crystal apex tick
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.beginPath();
        ctx.arc(0, -baseR * 0.86, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Live secondary-color liquid capture / siege fill inside silhouette
      if (t.contestAmount > 0.02 && t.contestColor) {
        ctx.save();
        this._traceArchetypePath(ctx, archetype, baseR);
        ctx.clip();
        ctx.globalAlpha = Math.min(0.88, t.contestAmount * 0.82);
        ctx.fillStyle = t.contestColor;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 1.25 * Math.sqrt(Math.min(1, t.contestAmount)), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Crisp outer silhouette rim (flashes bright white/gold on shield, capture, or upgrade)
      const flash = Math.max(t.shieldFlash || 0, t.captureFlash || 0, t.upgradeFlash || 0);
      this._traceArchetypePath(ctx, archetype, baseR);
      if (flash > 0.02) {
        ctx.strokeStyle = (t.upgradeFlash || 0) > 0.1 ? '#FFF5A8' : COLORS.white;
        ctx.globalAlpha = Math.min(1, 0.45 + flash * 0.55);
        ctx.lineWidth = 4.5;
        ctx.stroke();
      } else {
        ctx.strokeStyle =
          t.owner === sim.playerFaction
            ? 'rgba(255, 255, 255, 0.92)'
            : t.owner === 'neutral'
              ? 'rgba(210, 224, 250, 0.42)'
              : 'rgba(255, 255, 255, 0.32)';
        ctx.lineWidth = t.owner === sim.playerFaction ? 2.8 : 2.0;
        ctx.stroke();
      }

      // Faceted crystalline shield barrier flash when defense shield absorbs a hit
      if ((t.shieldFlash || 0) > 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = t.shieldFlash * 0.9;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        const hr = baseR + 9 + (1 - t.shieldFlash) * 8;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3 + this.time * 0.8;
          const hx = Math.cos(a) * hr;
          const hy = Math.sin(a) * hr;
          if (k === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      // High-contrast obsidian core medallion behind garrison count (screen-space readable on mobile!)
      const numBoost = Math.min(1.42, Math.max(1, 15.5 / Math.max(6, 20 * this.scale)));
      const medR = Math.min(baseR * 0.68, Math.max(17, baseR * 0.49 * (0.82 + numBoost * 0.18)));
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(6, 8, 18, 0.84)';
      ctx.beginPath();
      ctx.arc(0, 0, medR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ramp.hi;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Bold crisp white tabular garrison count (minimum ~15.5px CSS on phones)
      const countFontPx = Math.round(20 * numBoost);
      ctx.globalAlpha = 1;
      ctx.font = `800 ${countFontPx}px "Space Grotesk", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = COLORS.white;
      ctx.fillText(String(t.garrison), 0, 1);

      // Optional Colorblind Faction Emblem (non-archetype high-contrast symbol below numeral)
      if (this.colorblindMode && t.owner !== 'neutral') {
        const ey = Math.min(baseR - 7, medR + 6.5);
        ctx.save();
        ctx.translate(0, ey);
        ctx.fillStyle = '#070912';
        ctx.strokeStyle = '#070912';
        ctx.lineCap = 'round';
        if (t.owner === 'red') {
          // Bold diagonal slash ╱
          ctx.lineWidth = 4.6;
          ctx.beginPath();
          ctx.moveTo(-4.5, 3.5);
          ctx.lineTo(4.5, -3.5);
          ctx.stroke();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.3;
          ctx.stroke();
        } else if (t.owner === 'yellow') {
          // Crisp twin dots ••
          for (const dx of [-4.2, 4.2]) {
            ctx.beginPath();
            ctx.arc(dx, 0, 3.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(dx, 0, 2.0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#070912';
          }
        } else if (t.owner === 'blue') {
          // Bold plus cross ✚
          ctx.lineWidth = 4.4;
          ctx.beginPath();
          ctx.moveTo(-4.5, 0);
          ctx.lineTo(4.5, 0);
          ctx.moveTo(0, -4.5);
          ctx.lineTo(0, 4.5);
          ctx.stroke();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore(); // end squash/stretch scale

      // 5H. Visible MAX pill at lower rim when tower reaches its auto-spawn troop cap
      if (t.owner !== 'neutral' && t.garrison >= softCap) {
        const upVec = this.getScreenUpVector();
        const capDist = baseR * tierScale + 9;
        ctx.save();
        ctx.translate(-upVec.x * capDist, -upVec.y * capDist);
        if (this.cameraRot) ctx.rotate(-this.cameraRot);
        const pw = 34;
        const ph = 15;
        ctx.fillStyle = '#070912';
        ctx.strokeStyle = COLORS.white;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-pw * 0.5, -ph * 0.5, pw, ph, 7.5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FFF5A8';
        ctx.font = '800 9.5px "Space Grotesk", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('MAX', 0, 0.5);
        ctx.restore();
      }

      ctx.restore();
    }
  }

  /* =========================================================================
     LAYER 6 — EXPRESSIVE TROOPS WITH 5-POINT COMET TRAILS & PRISM BEAMS
     ========================================================================= */
  _drawLayer6TroopsAndBeams(ctx, sim) {
    const r = SIM_CONFIG.troopRadius || 6;
    const troops = sim.troops || [];
    const buckets = { red: [], yellow: [], blue: [], neutral: [] };
    const frame = this.frameCounter;

    // Update 5-point trail ring buffers for transit troops
    for (let i = 0; i < troops.length; i++) {
      const tr = troops[i];
      if (!tr.alive) continue;
      const list = buckets[tr.owner];
      if (list) list.push(tr);

      if (tr.state === 'transit') {
        let trail = this.troopTrails.get(tr.id);
        if (!trail) {
          trail = { pts: new Float32Array(10), count: 0, frame };
          this.troopTrails.set(tr.id, trail);
        }
        // Shift ring tail and prepend current position
        const maxKeep = Math.min(4, trail.count);
        for (let k = maxKeep; k >= 1; k--) {
          trail.pts[k * 2] = trail.pts[(k - 1) * 2];
          trail.pts[k * 2 + 1] = trail.pts[(k - 1) * 2 + 1];
        }
        trail.pts[0] = tr.x;
        trail.pts[1] = tr.y;
        trail.count = Math.min(5, trail.count + 1);
        trail.frame = frame;
      }
    }

    // Periodically prune stale trails (every 15 frames)
    if (frame % 15 === 0 && this.troopTrails.size > 0) {
      for (const [id, trl] of this.troopTrails.entries()) {
        if (trl.frame !== frame) this.troopTrails.delete(id);
      }
    }

    // Draw batched by faction for blazing 60 FPS
    for (const [owner, list] of Object.entries(buckets)) {
      if (list.length === 0) continue;
      const ramp = getRamp(owner);
      const isOd = Boolean(sim.momentum?.[owner]?.overdriveLeft > 0);

      // 6A. Tapered 3-tier comet ribbons for transit troops
      const segStyles = [
        { idx: 0, alpha: 0.44, width: r * 1.45 },
        { idx: 1, alpha: 0.28, width: r * 1.0 },
        { idx: 2, alpha: 0.14, width: r * 0.62 },
      ];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.strokeStyle = isOd ? ramp.hi : ramp.core;
      for (let s = 0; s < segStyles.length; s++) {
        const st = segStyles[s];
        ctx.globalAlpha = isOd ? Math.min(0.85, st.alpha * 1.45) : st.alpha;
        ctx.lineWidth = st.width;
        ctx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const tr = list[i];
          if (tr.state !== 'transit') continue;
          const trail = this.troopTrails.get(tr.id);
          if (!trail || trail.count <= st.idx + 1) continue;
          const x0 = trail.pts[st.idx * 2];
          const y0 = trail.pts[st.idx * 2 + 1];
          const x1 = trail.pts[(st.idx + 1) * 2];
          const y1 = trail.pts[(st.idx + 1) * 2 + 1];
          // Skip discontinuity if wrapped or teleported
          if ((x0 - x1) * (x0 - x1) + (y0 - y1) * (y0 - y1) > 2500) continue;
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
        }
        ctx.stroke();
      }
      ctx.restore();

      // 6B. Pre-baked subtle additive micro-halo on boosted / overdrive / transit troops
      const glowSprite = this.glowSprites[owner] || this.glowSprites.white;
      if (owner !== 'neutral' && glowSprite) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = isOd ? 0.45 : 0.24;
        const gR = isOd ? r * 2.9 : r * 2.2;
        for (let i = 0; i < list.length; i++) {
          const tr = list[i];
          if (tr.state !== 'transit' && !isOd) continue;
          ctx.drawImage(glowSprite, tr.x - gR, tr.y - gR, gR * 2, gR * 2);
        }
        ctx.restore();
      }

      // 6C. Solid troop bodies (with spawn scale-in pop for fresh spawns)
      ctx.fillStyle = ramp.core;
      ctx.beginPath();
      for (let i = 0; i < list.length; i++) {
        const tr = list[i];
        let trR = r;
        if (tr.age != null && tr.age < 0.22) {
          const p = tr.age / 0.22;
          trR = r * (p < 0.65 ? 0.25 + (p / 0.65) * 0.95 : 1.2 - ((p - 0.65) / 0.35) * 0.2);
        }
        ctx.moveTo(tr.x + trR, tr.y);
        ctx.arc(tr.x, tr.y, trR, 0, Math.PI * 2);
      }
      ctx.fill();

      ctx.strokeStyle = 'rgba(4, 6, 14, 0.62)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // 6D. Luminous hot-white specular core dots (makes swarms sparkle!)
      ctx.fillStyle = isOd ? '#FFF5A8' : ramp.hi;
      ctx.globalAlpha = owner === 'neutral' ? 0.4 : 0.85;
      const coreR = r * 0.38;
      ctx.beginPath();
      for (let i = 0; i < list.length; i++) {
        const tr = list[i];
        ctx.moveTo(tr.x - r * 0.16 + coreR, tr.y - r * 0.16);
        ctx.arc(tr.x - r * 0.16, tr.y - r * 0.16, coreR, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 6E. Prism Chromatic Zapper Laser Beams
    const beams = sim.beams || [];
    if (beams.length > 0) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < beams.length; i++) {
        const b = beams[i];
        const alpha = Math.max(0, Math.min(1, b.life / Math.max(0.01, b.maxLife)));
        const mx = (b.fromX + b.toX) * 0.5 + (Math.sin(b.id * 9.3 + this.time * 40) * 6);
        const my = (b.fromY + b.toY) * 0.5 + (Math.cos(b.id * 7.1 + this.time * 40) * 6);

        // Wide additive outer glow
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * 0.65;
        ctx.strokeStyle = b.color || COLORS.white;
        ctx.lineWidth = 9 * alpha;
        ctx.beginPath();
        ctx.moveTo(b.fromX, b.fromY);
        ctx.lineTo(mx, my);
        ctx.lineTo(b.toX, b.toY);
        ctx.stroke();

        // Crisp electric white inner bolt
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = COLORS.white;
        ctx.lineWidth = 2.6 * alpha;
        ctx.beginPath();
        ctx.moveTo(b.fromX, b.fromY);
        ctx.lineTo(mx, my);
        ctx.lineTo(b.toX, b.toY);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* =========================================================================
     LAYER 4.5 — TUTORIAL MEMPHIS HIGHLIGHT RINGS
     ========================================================================= */
  _drawTutorialHighlights(ctx, sim, tutorialState) {
    const ids = tutorialState?.highlightTowerIds;
    if (!ids || ids.length === 0) return;

    const pulse = Math.sin(this.time * 5.2);
    for (let i = 0; i < ids.length; i++) {
      const t = sim.towersById.get(ids[i]);
      if (!t) continue;
      const baseR = (t.radius || SIM_CONFIG.towerRadius || 38) * (t.tier === 3 ? 1.1 : t.tier === 2 ? 1.05 : 1.0);
      const ringR = baseR + 22 + pulse * 4;

      // Soft warm gold additive halo
      this._drawGlow(ctx, 'yellow', t.x, t.y, ringR * 1.45, 0.24 + pulse * 0.06);

      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(this.time * 0.85);

      // Bold contrasting ink + Memphis dashed ring
      ctx.strokeStyle = '#070912';
      ctx.lineWidth = 6.2;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#FFF5A8';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 4 crisp Memphis corner ticks pulsing outward
      const tickInner = ringR + 5;
      const tickOuter = ringR + 13 + pulse * 2.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 + Math.PI * 0.25;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * tickInner, Math.sin(a) * tickInner);
        ctx.lineTo(Math.cos(a) * tickOuter, Math.sin(a) * tickOuter);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* =========================================================================
     TUTORIAL DIRECTIONAL GUIDE ARROW (DRAG / CANCEL / CHAIN / RALLY)
     ========================================================================= */
  _drawTutorialGuideArrow(ctx, sim, tutorialState) {
    const arrow = tutorialState?.guideArrow;
    if (!arrow || arrow.fromId == null) return;
    const fromT = sim.towersById.get(arrow.fromId);
    if (!fromT) return;

    const style = arrow.style || 'drag';
    const up = this.getScreenUpVector();
    const right = { x: -up.y, y: up.x };

    if (style === 'cancel') {
      // Clear out-and-back U-turn arrow looping outward and returning cleanly onto fromId
      const toT = arrow.toId != null ? sim.towersById.get(arrow.toId) : null;
      let dirX = right.x;
      let dirY = right.y;
      if (toT && toT.id !== fromT.id) {
        const d = Math.hypot(toT.x - fromT.x, toT.y - fromT.y) || 1;
        dirX = (toT.x - fromT.x) / d;
        dirY = (toT.y - fromT.y) / d;
      }
      const perpX = -dirY;
      const perpY = dirX;
      const reach = 148;
      const spread = 46;

      const startX = fromT.x + dirX * 26 - perpX * 12;
      const startY = fromT.y + dirY * 26 - perpY * 12;
      const apexX = fromT.x + dirX * reach;
      const apexY = fromT.y + dirY * reach;
      const c1x = fromT.x + dirX * (reach * 0.85) - perpX * spread;
      const c1y = fromT.y + dirY * (reach * 0.85) - perpY * spread;
      const c2x = fromT.x + dirX * (reach * 0.85) + perpX * spread;
      const c2y = fromT.y + dirY * (reach * 0.85) + perpY * spread;
      const endX = fromT.x + dirX * 42 + perpX * 14;
      const endY = fromT.y + dirY * 42 + perpY * 14;

      ctx.save();
      // Soft glowing path
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#FF8A95';
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, endX, endY);
      ctx.stroke();

      // Animated dashed U-turn curve
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.94;
      ctx.strokeStyle = '#FFF5A8';
      ctx.lineWidth = 3.6;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -this.time * 58;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, endX, endY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Gliding ghost orb along cubic bezier (t in 0..1)
      const t = (this.time * 0.65) % 1;
      const u = 1 - t;
      const gx =
        u * u * u * startX + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * endX;
      const gy =
        u * u * u * startY + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * endY;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#070912';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(gx, gy, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Arrowhead pointing back into fromT
      const headAng = Math.atan2(endY - c2y, endX - c2x);
      ctx.save();
      ctx.translate(endX, endY);
      ctx.rotate(headAng);
      ctx.fillStyle = '#FFF5A8';
      ctx.strokeStyle = '#070912';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-8, -8);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Crisp camera-upright CANCEL micro-label at the U-turn apex
      const uiScale = Math.min(1.6, this.getUiBadgeScale());
      ctx.save();
      ctx.translate(apexX + up.x * (18 * uiScale), apexY + up.y * (18 * uiScale));
      if (this.cameraRot) ctx.rotate(-this.cameraRot);
      ctx.scale(uiScale, uiScale);
      const label = 'CANCEL';
      ctx.font = '800 11px "Space Grotesk", Arial, sans-serif';
      const pw = Math.max(66, ctx.measureText(label).width + 18);
      const ph = 22;
      ctx.fillStyle = '#070912';
      ctx.beginPath();
      ctx.roundRect(-pw * 0.5 + 2, -ph * 0.5 + 2, pw, ph, 11);
      ctx.fill();
      ctx.fillStyle = 'rgba(14, 17, 32, 0.94)';
      ctx.strokeStyle = '#FFF5A8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-pw * 0.5, -ph * 0.5, pw, ph, 11);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF5A8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0.5);
      ctx.restore();

      ctx.restore();
      return;
    }

    // Standard glowing animated directional vector: drag | chain | rally
    const waypoints = [fromT];
    if (Array.isArray(arrow.viaIds)) {
      for (let i = 0; i < arrow.viaIds.length; i++) {
        const vt = sim.towersById.get(arrow.viaIds[i]);
        if (vt) waypoints.push(vt);
      }
    } else if (arrow.viaId != null) {
      const vt = sim.towersById.get(arrow.viaId);
      if (vt) waypoints.push(vt);
    } else if (
      style === 'chain' &&
      Array.isArray(tutorialState.highlightTowerIds) &&
      tutorialState.highlightTowerIds.length === 3 &&
      tutorialState.highlightTowerIds[0] === arrow.fromId &&
      tutorialState.highlightTowerIds[2] === arrow.toId &&
      tutorialState.highlightTowerIds[1] !== arrow.fromId &&
      tutorialState.highlightTowerIds[1] !== arrow.toId
    ) {
      const midT = sim.towersById.get(tutorialState.highlightTowerIds[1]);
      if (midT) waypoints.push(midT);
    }
    if (arrow.toId != null) {
      const toT = sim.towersById.get(arrow.toId);
      if (toT) waypoints.push(toT);
    }
    if (waypoints.length < 2) return;

    const accent =
      style === 'rally' ? '#FFF5A8' : style === 'chain' ? '#7DFFBA' : '#FFFFFF';
    const glowTint =
      style === 'rally'
        ? '#FFD91A'
        : style === 'chain'
          ? '#22E57A'
          : COLORS[sim.playerFaction] || '#FF3347';

    ctx.save();
    for (let seg = 0; seg < waypoints.length - 1; seg++) {
      const a = waypoints[seg];
      const b = waypoints[seg + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const startOff = (a.radius || 38) + 14;
      const endOff = (b.radius || 38) + 18;
      if (dist <= startOff + endOff + 8) continue;

      const x0 = a.x + ux * startOff;
      const y0 = a.y + uy * startOff;
      const x1 = b.x - ux * endOff;
      const y1 = b.y - uy * endOff;

      // Soft wide glowing ribbon
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = glowTint;
      ctx.globalAlpha = 0.28 + Math.sin(this.time * 5) * 0.08;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.restore();

      // Animated crisp dashed vector line
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.94;
      ctx.lineWidth = 3.6;
      ctx.setLineDash(style === 'rally' ? [6, 9] : [12, 9]);
      ctx.lineDashOffset = -this.time * 66;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.setLineDash([]);

      // Gliding pulse orb traveling from a -> b
      const phase = ((this.time * 0.72 + seg * 0.35) % 1);
      const ox = x0 + (x1 - x0) * phase;
      const oy = y0 + (y1 - y0) * phase;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#070912';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox, oy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Directional arrowhead at target end
      const ang = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(x1, y1);
      ctx.rotate(ang);
      ctx.fillStyle = accent;
      ctx.strokeStyle = '#070912';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-8, -8.5);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, 8.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Subtle action micro-tag at midpoint of final segment
      if (seg === waypoints.length - 2) {
        const uiScale = Math.min(1.6, this.getUiBadgeScale());
        const tag = style === 'rally' ? 'RALLY' : style === 'chain' ? 'CHAIN' : 'LAUNCH';
        const mx = (x0 + x1) * 0.5 + up.x * (22 * uiScale);
        const my = (y0 + y1) * 0.5 + up.y * (22 * uiScale);
        ctx.save();
        ctx.translate(mx, my);
        if (this.cameraRot) ctx.rotate(-this.cameraRot);
        ctx.scale(uiScale, uiScale);
        ctx.font = '800 10.5px "Space Grotesk", Arial, sans-serif';
        const pw = Math.max(58, ctx.measureText(tag).width + 16);
        const ph = 20;
        ctx.fillStyle = 'rgba(10, 14, 28, 0.9)';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(-pw * 0.5, -ph * 0.5, pw, ph, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, 0, 0.5);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /* =========================================================================
     LAYER 8 — CROWN BADGES, CALLOUTS, ARCHETYPE TAG, UPGRADE PILLS & LAUNCH
     ========================================================================= */
  _drawTierCrownBadges(ctx, sim) {
    const towers = sim.towers || [];
    const uiScale = Math.min(1.55, this.getUiBadgeScale());
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i];
      const tier = t.tier || 1;
      if (tier < 2) continue;

      const isMax = tier >= 3;
      const archetype = t.archetype || 'forge';
      const baseR = t.radius || SIM_CONFIG.towerRadius || 38;
      const tierScale = isMax ? 1.1 : 1.05;
      const badgeText = isMax ? 'III ★' : 'II';
      const crownY = -(baseR * tierScale) + (archetype === 'prism' ? -6 : 0);
      const bw = isMax ? 40 : 26;
      const bh = 18;

      ctx.save();
      ctx.translate(t.x, t.y);
      if (this.cameraRot) ctx.rotate(-this.cameraRot);
      ctx.translate(0, crownY);
      ctx.scale(uiScale, uiScale);

      if (isMax) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255, 232, 110, 0.34)';
        ctx.beginPath();
        ctx.roundRect(-bw * 0.5 - 3, -bh * 0.5 - 3, bw + 6, bh + 6, 10);
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = '#070912';
      ctx.beginPath();
      ctx.roundRect(-bw * 0.5 + 2.5, -bh * 0.5 + 2.5, bw, bh, 6);
      ctx.fill();

      ctx.fillStyle = isMax ? '#FFF5A8' : '#FFFFFF';
      ctx.strokeStyle = '#070912';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, 6);
      ctx.fill();
      ctx.stroke();

      ctx.font = '800 10.8px "Space Grotesk", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#070912';
      ctx.fillText(badgeText, 0, 0.6);
      ctx.restore();
    }
  }

  _drawLayer8WorldUI(ctx, sim, inputState, tutorialState = null, introCountdown = 0) {
    // 8.0. Post-troops Tier II / III ★ crown badges (never covered by orbiting troops)
    this._drawTierCrownBadges(ctx, sim);

    // 8.0B. Pre-match READY→FIGHT "YOUR BASE" pulsing beacon so players spot home instantly
    if (introCountdown > 0 && sim.playerFaction) {
      this._drawIntroBaseBeacon(ctx, sim, introCountdown);
    }

    // 8A. Pooled battle callouts (kept camera-upright)
    this.particles.renderCallouts(ctx, -this.cameraRot);

    // 8B. Interactive Tutorial directional guide arrow
    if (tutorialState && !tutorialState.completed && tutorialState.guideArrow) {
      this._drawTutorialGuideArrow(ctx, sim, tutorialState);
    }

    const up = this.getScreenUpVector();
    const selectedSet = new Set(inputState?.selectedTowerIds || []);
    const tapSelectedIds = inputState?.tapSelectedIds || [];
    const hoveredId = inputState?.hoverTowerId ?? null;
    const launchBadgeTowerId =
      inputState &&
      (inputState.isDragging || inputState.mode === 'selected') &&
      !inputState.isCancel &&
      inputState.targetTower
        ? inputState.targetTower.id
        : null;

    // 8C. Unmistakable Upgrade-Ready Pill above EVERY eligible player tower (t.canUpgrade)
    if (sim.status === 'playing' && sim.playerFaction) {
      for (let i = 0; i < sim.towers.length; i++) {
        const t = sim.towers[i];
        if (t.owner !== sim.playerFaction || !t.canUpgrade) continue;
        if (launchBadgeTowerId === t.id) continue;

        const isFocused =
          !inputState?.isDragging &&
          (hoveredId === t.id ||
            inputState?.hoverUpgradeTowerId === t.id ||
            selectedSet.has(t.id) ||
            inputState?.upgradeButtonTower?.id === t.id);

        const pos =
          typeof getUpgradePillPos === 'function'
            ? getUpgradePillPos(t, up)
            : { x: t.x + up.x * ((t.radius || 38) + 36), y: t.y + up.y * ((t.radius || 38) + 36) };

        this._drawUpgradePill(ctx, t, pos, isFocused, Boolean(inputState?.isDragging));
      }

      // 8C-2. Tappable "✕" Cut-Rally chip on every active player Supply Line
      this._drawRallyCancelChips(ctx, sim, inputState);
    }

    if (!inputState) return;

    // 8D. Live Camera-Upright Tower Archetype Micro-Tag beneath hovered or tap-selected tower
    if (!inputState.isDragging) {
      let inspectId = hoveredId;
      if (inspectId == null && tapSelectedIds.length === 1) {
        inspectId = tapSelectedIds[0];
      }
      if (inspectId != null) {
        const inspectTower = sim.towersById.get(inspectId);
        if (inspectTower) {
          this._drawArchetypeMicroTag(ctx, inspectTower, up);
        }
      }
    }

    // 8E. Floating Launch Count / Rally Preview Pill OR clean Open-Space Cancel Cue
    if (launchBadgeTowerId != null) {
      this._drawLaunchBadge(ctx, sim, inputState);
    } else if (inputState.isDragging && inputState.isCancel && inputState.cursor) {
      this._drawCancelCursorCue(ctx, sim, inputState);
    }
  }

  _drawIntroBaseBeacon(ctx, sim, introCountdown) {
    const base = (sim.towers || []).find((t) => t.owner === sim.playerFaction);
    if (!base) return;
    const ramp = getRamp(sim.playerFaction);
    const up = this.getScreenUpVector();
    const uiScale = Math.min(1.55, this.getUiBadgeScale());
    const pulse = (this.time * 2.2) % 1;
    const fade = Math.min(1, introCountdown / 0.35);

    ctx.save();
    // Expanding radar beacon ring around home base
    ctx.strokeStyle = '#FFF5A8';
    ctx.globalAlpha = (1 - pulse) * 0.85 * fade;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(base.x, base.y, (base.radius || 38) + 18 + pulse * 58, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp upright YOUR BASE pill above home base
    const bx = base.x + up.x * ((base.radius || 38) + 48);
    const by = base.y + up.y * ((base.radius || 38) + 48);
    ctx.translate(bx, by);
    if (this.cameraRot) ctx.rotate(-this.cameraRot);
    ctx.scale(uiScale, uiScale);
    ctx.globalAlpha = fade;

    const label = '★ YOUR BASE';
    ctx.font = '800 11.5px "Space Grotesk", Arial, sans-serif';
    const pw = Math.max(96, ctx.measureText(label).width + 20);
    const ph = 24;
    ctx.fillStyle = '#070912';
    ctx.beginPath();
    ctx.roundRect(-pw * 0.5 + 2.5, -ph * 0.5 + 2.5, pw, ph, 12);
    ctx.fill();

    ctx.fillStyle = ramp.core;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-pw * 0.5, -ph * 0.5, pw, ph, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = sim.playerFaction === 'yellow' ? '#070912' : '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0.5);
    ctx.restore();
  }

  _drawRallyCancelChips(ctx, sim, inputState) {
    if (!sim || !sim.playerFaction) return;
    const isDragging = Boolean(inputState?.isDragging);
    const hoveredCutId = inputState?.hoverRallyCancelTowerId ?? null;
    const uiScale = Math.min(1.55, this.getUiBadgeScale());

    for (let i = 0; i < sim.towers.length; i++) {
      const src = sim.towers[i];
      if (src.owner !== sim.playerFaction || src.rallyTargetId == null) continue;
      const dst = sim.towersById.get(src.rallyTargetId);
      if (!dst) continue;
      const pos = getRallyCancelPos(src, dst);
      if (!pos) continue;

      const isFocused = !isDragging && hoveredCutId === src.id;
      const chipR = isFocused ? 14 : 12;

      ctx.save();
      ctx.translate(pos.x, pos.y);
      if (this.cameraRot) ctx.rotate(-this.cameraRot);
      ctx.scale(uiScale, uiScale);
      ctx.globalAlpha = isDragging ? 0.35 : 0.96;

      // Crisp dark drop shadow
      ctx.fillStyle = '#070912';
      ctx.beginPath();
      ctx.arc(2, 2, chipR, 0, Math.PI * 2);
      ctx.fill();

      // Obsidian circular chip with bold coral-red / white rim
      ctx.fillStyle = isFocused ? '#FF3347' : 'rgba(12, 16, 30, 0.94)';
      ctx.strokeStyle = isFocused ? '#FFFFFF' : '#FF8A95';
      ctx.lineWidth = isFocused ? 2.2 : 1.9;
      ctx.beginPath();
      ctx.arc(0, 0, chipR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Unmistakable bold ✕ cut glyph
      const arm = isFocused ? 4.8 : 4.2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-arm, -arm);
      ctx.lineTo(arm, arm);
      ctx.moveTo(arm, -arm);
      ctx.lineTo(-arm, arm);
      ctx.stroke();

      ctx.restore();
    }
  }

  _drawCancelCursorCue(ctx, sim, inputState) {
    const origin = sim.towersById.get(inputState.originTowerId);
    if (!origin) return;
    const dist = Math.hypot(inputState.cursor.x - origin.x, inputState.cursor.y - origin.y);
    if (dist < 24 && !inputState.targetTower) return;
    const isOverOrigin = inputState.targetTower && inputState.targetTower.id === origin.id;
    const label = isOverOrigin ? 'CANCEL' : 'RELEASE TO CANCEL';
    const up = this.getScreenUpVector();
    const uiScale = Math.min(1.5, this.getUiBadgeScale());
    const cx = (isOverOrigin ? origin.x : inputState.cursor.x) + up.x * 38;
    const cy = (isOverOrigin ? origin.y : inputState.cursor.y) + up.y * 38;

    ctx.save();
    ctx.translate(cx, cy);
    if (this.cameraRot) ctx.rotate(-this.cameraRot);
    ctx.scale(uiScale, uiScale);
    ctx.font = '800 10.5px "Space Grotesk", Arial, sans-serif';
    const tw = ctx.measureText(label).width;
    const pw = Math.max(66, tw + 18);
    const ph = 22;

    ctx.fillStyle = 'rgba(7, 9, 18, 0.92)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-pw * 0.5, -ph * 0.5, pw, ph, 11);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(225, 234, 255, 0.92)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0.5);
    ctx.restore();
  }

  _drawArchetypeMicroTag(ctx, tower, up) {
    const archId = tower.archetype || 'forge';
    const archCfg = TOWER_ARCHETYPES?.[archId];
    const name = (archCfg?.label || archId).toUpperCase();
    const tier = tower.tier || 1;
    const tierCfg = archCfg?.tiers?.[Math.max(0, Math.min((archCfg.tiers?.length || 1) - 1, tier - 1))];
    const cap = tower.softCap || tierCfg?.softCap || SIM_CONFIG.softSpawnCap || 45;
    let roleSummary;
    if (archId === 'bastion') {
      const sh = tierCfg?.shieldInterval || 3;
      roleSummary = `BLOCKS 1/${sh} HITS · MAX ${cap}`;
    } else if (archId === 'prism') {
      roleSummary = `LASER +18% SPD · MAX ${cap}`;
    } else {
      roleSummary = `BALANCED · MAX ${cap}`;
    }
    const label = `${name} T${tier} · ${roleSummary}`;
    const ramp = getRamp(tower.owner);
    const uiScale = Math.min(1.6, this.getUiBadgeScale());

    const tierScale = tier === 3 ? 1.1 : tier === 2 ? 1.05 : 1.0;
    const belowDist = (tower.radius || 38) * tierScale + (tier >= 2 ? 34 : 26) * Math.min(1.25, uiScale);
    const tx = tower.x - up.x * belowDist;
    const ty = tower.y - up.y * belowDist;

    ctx.save();
    ctx.translate(tx, ty);
    if (this.cameraRot) ctx.rotate(-this.cameraRot);
    ctx.scale(uiScale, uiScale);

    ctx.font = '700 11px "Space Grotesk", Arial, sans-serif';
    const textW = ctx.measureText(label).width;
    const pillW = Math.max(96, textW + 18);
    const pillH = 22;

    ctx.fillStyle = 'rgba(6, 9, 20, 0.92)';
    ctx.strokeStyle = tower.owner === 'neutral' ? 'rgba(180, 198, 232, 0.5)' : ramp.hi;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-pillW * 0.5, -pillH * 0.5, pillW, pillH, 11);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(244, 248, 255, 0.98)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0.5);
    ctx.restore();
  }

  _drawLaunchBadge(ctx, sim, inputState) {
    const target = inputState.targetTower;
    const up = this.getScreenUpVector();
    const uiScale = Math.min(1.55, this.getUiBadgeScale());
    const offset = (target.radius || 38) + 34 * Math.min(1.25, uiScale);
    const bx = target.x + up.x * offset;
    const by = target.y + up.y * offset;

    let label = '';
    let accent = COLORS.white;
    if (inputState.isRallyAction) {
      label = 'SET RALLY';
      accent = '#FFF5A8';
    } else if (inputState.rallyHoldProgress > 0.15) {
      label = 'HOLD → RALLY';
      accent = '#FFF5A8';
    } else {
      const count = inputState.previewSendCount || 0;
      if (count <= 0) return;
      const isReinforce = target.owner === sim.playerFaction;
      const pct = Math.round((inputState.sendFraction || 0.5) * 100);
      label = `${isReinforce ? '+' : '-'}${count}${pct !== 50 ? ` · ${pct}%` : ''}`;
      accent = isReinforce ? COLORS[sim.playerFaction] : getMixColor(sim.playerFaction, target.owner);
    }

    ctx.save();
    ctx.translate(bx, by);
    if (this.cameraRot) ctx.rotate(-this.cameraRot);
    ctx.scale(uiScale, uiScale);

    ctx.font = '800 15px "Space Grotesk", Arial, sans-serif';
    const textW = ctx.measureText(label).width;
    const pillW = Math.max(56, textW + 22);
    const pillH = 29;

    ctx.fillStyle = 'rgba(8, 11, 22, 0.92)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-pillW * 0.5, -pillH * 0.5, pillW, pillH, 14.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLORS.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }

  _drawUpgradePill(ctx, tower, pos, isFocused = false, dimmed = false) {
    const cost = tower.upgradeCost || 14;
    const nextTier = (tower.tier || 1) + 1;
    const label = isFocused
      ? `▲ TIER ${nextTier === 3 ? 'III' : 'II'} · ${cost}`
      : `▲ ${cost}`;
    const bob = Math.sin(this.time * 5.2 + tower.id * 1.3) * 2.4;
    const uiScale = Math.min(1.62, this.getUiBadgeScale());
    const pulseScale = isFocused
      ? 1.08 + Math.sin(this.time * 7.5) * 0.04
      : 1.0 + Math.sin(this.time * 5.2 + tower.id) * 0.025;
    const totalScale = uiScale * pulseScale;

    ctx.save();
    ctx.translate(pos.x, pos.y);
    if (this.cameraRot) ctx.rotate(-this.cameraRot);
    ctx.translate(0, bob);
    ctx.scale(totalScale, totalScale);
    ctx.globalAlpha = dimmed ? 0.5 : 1;

    ctx.font = isFocused
      ? '800 13px "Space Grotesk", Arial, sans-serif'
      : '800 12.5px "Space Grotesk", Arial, sans-serif';
    const textW = ctx.measureText(label).width;
    const pillW = Math.max(isFocused ? 112 : 60, textW + 20);
    const pillH = isFocused ? 29 : 25;
    const rad = pillH * 0.5;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = isFocused ? 'rgba(255, 225, 110, 0.38)' : 'rgba(255, 225, 110, 0.2)';
    ctx.beginPath();
    ctx.roundRect(-pillW * 0.5 - 4, -pillH * 0.5 - 4, pillW + 8, pillH + 8, rad + 4);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#070912';
    ctx.beginPath();
    ctx.roundRect(-pillW * 0.5 + 2.5, -pillH * 0.5 + 2.5, pillW, pillH, rad);
    ctx.fill();

    ctx.fillStyle = isFocused ? '#FFF5A8' : 'rgba(12, 16, 30, 0.96)';
    ctx.strokeStyle = isFocused ? '#070912' : '#FFF5A8';
    ctx.lineWidth = isFocused ? 2.2 : 2.0;
    ctx.beginPath();
    ctx.roundRect(-pillW * 0.5, -pillH * 0.5, pillW, pillH, rad);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isFocused ? '#070912' : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(pillW * 0.5 - 5.5, -pillH * 0.5 + 4.5, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isFocused ? '#070912' : '#FFF5A8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0.6);
    ctx.restore();
  }

  _drawOverdriveVignette(ctx, faction, timeLeft) {
    const ramp = getRamp(faction);
    const pulse = 0.72 + Math.sin(this.time * 9) * 0.28;
    const fade = Math.min(1, timeLeft / 1.0);
    const w = this.width;
    const h = this.height;
    const grad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.34,
      w * 0.5,
      h * 0.5,
      Math.hypot(w, h) * 0.56
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, ramp.glow);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.28 * pulse * fade;
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}
