/**
 * Primal Color — Memphis Geometric HTML5 Canvas Renderer
 *
 * Maps a centered 1000x1000 logical square arena smoothly to any desktop
 * landscape or mobile portrait viewport with crisp HiDPI scaling.
 */

import { COLORS, SIM_CONFIG, getMixColor } from '../config.js';

// Subtle deterministic Memphis geometric motifs sprinkled at very low opacity on #000000
const MEMPHIS_DECOR = [
  { type: 'tri', x: 112, y: 120, s: 14, rot: 0.35, color: COLORS.red },
  { type: 'zigzag', x: 850, y: 112, s: 18, rot: -0.2, color: COLORS.yellow },
  { type: 'ring', x: 888, y: 865, s: 13, rot: 0, color: COLORS.blue },
  { type: 'cross', x: 108, y: 880, s: 12, rot: 0.4, color: COLORS.yellow },
  { type: 'dots', x: 500, y: 74, s: 6, rot: 0, color: COLORS.white },
  { type: 'dots', x: 500, y: 932, s: 6, rot: 0, color: COLORS.white },
  { type: 'tri', x: 922, y: 496, s: 11, rot: 1.1, color: COLORS.orange },
  { type: 'ring', x: 78, y: 506, s: 11, rot: 0, color: COLORS.green },
  { type: 'zigzag', x: 164, y: 486, s: 13, rot: 0.5, color: COLORS.purple },
  { type: 'cross', x: 836, y: 520, s: 10, rot: -0.3, color: COLORS.white },
];

export class CanvasRenderer {
  constructor(canvas, particles) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = particles;

    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.time = 0;

    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);

    // Reserve minimal breathing margin around the square arena
    const pad = Math.min(this.width, this.height) < 540 ? 8 : 18;
    const availW = Math.max(100, this.width - pad * 2);
    const availH = Math.max(100, this.height - pad * 2);
    const arenaPx = Math.min(availW, availH);

    this.scale = arenaPx / SIM_CONFIG.arenaSize;
    this.offsetX = (this.width - arenaPx) * 0.5;
    this.offsetY = (this.height - arenaPx) * 0.5;
  }

  screenToArena(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - this.offsetX) / this.scale,
      y: (sy - this.offsetY) / this.scale,
    };
  }

  render(sim, dragState, dt) {
    this.time += dt;
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Pure black Memphis canvas background
    ctx.fillStyle = COLORS.black;
    ctx.fillRect(0, 0, this.width, this.height);

    // Enter 1000x1000 logical arena coordinate space
    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.scale, this.scale);

    // 2. Subtle arena frame & Memphis background accents
    this._drawArenaBackdrop(ctx);

    if (sim) {
      // 3. Gray Memphis obstacles (Map 3)
      this._drawObstacles(ctx, sim.obstacles);

      // 4. Drag preview vectors (behind towers/troops so silhouettes stay sharp)
      if (dragState && dragState.isDragging) {
        this._drawDragVectors(ctx, sim, dragState);
      }

      // 5. Towers (orbit guide rings, solid cores, live capture blend, shield flash, troop counts)
      this._drawTowers(ctx, sim, dragState);

      // 6. Troops (orbiting & transit circles)
      this._drawTroops(ctx, sim.troops);

      // 7. Particles & shockwaves on top
      this.particles.render(ctx);

      // 8. Floating launch-count preview badge on top of everything
      if (dragState && dragState.isDragging && !dragState.isCancel && dragState.targetTower) {
        this._drawLaunchBadge(ctx, sim, dragState);
      }
    }

    ctx.restore();
  }

  _drawArenaBackdrop(ctx) {
    const S = SIM_CONFIG.arenaSize;

    // Subtle geometric boundary frame (clean Memphis hairline corners)
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, S - 28, S - 28);

    // Crisp corner brackets
    const b = 26;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 3;
    const corners = [
      [14, 14, 1, 1],
      [S - 14, 14, -1, 1],
      [14, S - 14, 1, -1],
      [S - 14, S - 14, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * b, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * b);
      ctx.stroke();
    }

    // Subtle center triangle watermark for 3-fold Memphis identity
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 10]);
    ctx.beginPath();
    ctx.arc(500, 500, 305, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Scattered ultra-subtle Memphis shapes
    ctx.globalAlpha = 0.12;
    for (let i = 0; i < MEMPHIS_DECOR.length; i++) {
      const m = MEMPHIS_DECOR[i];
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.rot);
      ctx.strokeStyle = m.color;
      ctx.fillStyle = m.color;
      ctx.lineWidth = 2.5;

      if (m.type === 'tri') {
        ctx.beginPath();
        ctx.moveTo(0, -m.s);
        ctx.lineTo(m.s, m.s * 0.85);
        ctx.lineTo(-m.s, m.s * 0.85);
        ctx.closePath();
        ctx.stroke();
      } else if (m.type === 'ring') {
        ctx.beginPath();
        ctx.arc(0, 0, m.s, 0, Math.PI * 2);
        ctx.stroke();
      } else if (m.type === 'cross') {
        ctx.beginPath();
        ctx.moveTo(-m.s, 0);
        ctx.lineTo(m.s, 0);
        ctx.moveTo(0, -m.s);
        ctx.lineTo(0, m.s);
        ctx.stroke();
      } else if (m.type === 'zigzag') {
        ctx.beginPath();
        ctx.moveTo(-m.s * 1.4, 4);
        ctx.lineTo(-m.s * 0.7, -5);
        ctx.lineTo(0, 4);
        ctx.lineTo(m.s * 0.7, -5);
        ctx.lineTo(m.s * 1.4, 4);
        ctx.stroke();
      } else if (m.type === 'dots') {
        for (let d = -1; d <= 1; d++) {
          ctx.beginPath();
          ctx.arc(d * 18, 0, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawObstacles(ctx, obstacles) {
    if (!obstacles || obstacles.length === 0) return;

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const dx = obs.bx - obs.ax;
      const dy = obs.by - obs.ay;
      const len = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const mx = (obs.ax + obs.bx) * 0.5;
      const my = (obs.ay + obs.by) * 0.5;

      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(angle);

      // Capsule outer Memphis pill
      const r = obs.radius;
      const half = len * 0.5;
      ctx.beginPath();
      ctx.arc(-half, 0, r, Math.PI * 0.5, Math.PI * 1.5);
      ctx.arc(half, 0, r, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.closePath();

      ctx.fillStyle = '#2B2B2B';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#9A9A9A';
      ctx.stroke();

      // Clean Memphis diagonal stripe detail inside the capsule
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 3;
      for (let sx = -half - r - 20; sx < half + r + 20; sx += 16) {
        ctx.beginPath();
        ctx.moveTo(sx, -r - 4);
        ctx.lineTo(sx + 14, r + 4);
        ctx.stroke();
      }
      ctx.restore();

      ctx.restore();
    }
  }

  _drawDragVectors(ctx, sim, dragState) {
    const playerColor = COLORS[sim.playerFaction];
    const target = dragState.targetTower;
    const endX = target && !dragState.isCancel ? target.x : dragState.cursor.x;
    const endY = target && !dragState.isCancel ? target.y : dragState.cursor.y;

    const lineColor =
      target && !dragState.isCancel && target.owner !== sim.playerFaction
        ? getMixColor(sim.playerFaction, target.owner)
        : playerColor;

    // Draw vector lines from each selected source tower
    const sources =
      dragState.validSourceIds && dragState.validSourceIds.length > 0
        ? dragState.validSourceIds
        : dragState.selectedTowerIds;

    ctx.save();
    for (let i = 0; i < sources.length; i++) {
      const src = sim.towersById.get(sources[i]);
      if (!src) continue;

      // Soft wide translucent beam
      ctx.strokeStyle = lineColor;
      ctx.globalAlpha = dragState.isCancel ? 0.16 : 0.24;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      // Animated crisp dashed Memphis centerline
      ctx.globalAlpha = dragState.isCancel ? 0.45 : 0.9;
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -this.time * 48;
      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // End target reticle / click-zone dot
    if (target && !dragState.isCancel) {
      const pulse = 1 + Math.sin(this.time * 9) * 0.08;
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(target.x, target.y, (SIM_CONFIG.towerRadius + 13) * pulse, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = playerColor;
      ctx.beginPath();
      ctx.arc(endX, endY, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawTowers(ctx, sim, dragState) {
    const R = SIM_CONFIG.towerRadius;
    const selectedSet = new Set(
      dragState && dragState.isDragging ? dragState.selectedTowerIds : []
    );

    for (let i = 0; i < sim.towers.length; i++) {
      const t = sim.towers[i];
      const baseColor = COLORS[t.owner] || COLORS.neutral;
      const isSelected = selectedSet.has(t.id);
      const isHovered =
        !dragState?.isDragging &&
        dragState?.hoverTowerId === t.id &&
        t.owner === sim.playerFaction;

      ctx.save();

      // Subtle faint orbit track ring around tower
      ctx.strokeStyle = baseColor;
      ctx.globalAlpha = t.owner === 'neutral' ? 0.08 : 0.14;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(t.x, t.y, (SIM_CONFIG.orbitMinRadius + SIM_CONFIG.orbitMaxRadius) * 0.5, 0, Math.PI * 2);
      ctx.stroke();

      // Selection / hover crisp Memphis halo
      if (isSelected || isHovered) {
        ctx.globalAlpha = isSelected ? 0.95 : 0.5;
        ctx.strokeStyle = COLORS.white;
        ctx.lineWidth = isSelected ? 3.5 : 2;
        ctx.setLineDash(isSelected ? [] : [6, 5]);
        ctx.beginPath();
        ctx.arc(t.x, t.y, R + 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Auto-spawn progress ring (subtle outer arc for active non-capped towers)
      if (t.owner !== 'neutral' && t.garrison < SIM_CONFIG.softSpawnCap) {
        const progress = Math.min(1, t.spawnTimer / SIM_CONFIG.spawnInterval);
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = baseColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(
          t.x,
          t.y,
          R + 4.5,
          -Math.PI * 0.5,
          -Math.PI * 0.5 + progress * Math.PI * 2
        );
        ctx.stroke();
      }

      // Main solid circular tower body
      ctx.globalAlpha = 1;
      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.arc(t.x, t.y, R, 0, Math.PI * 2);
      ctx.fill();

      // Live color-blending ring during active capture/siege
      if (t.contestAmount > 0.02 && t.contestColor) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.92, t.contestAmount * 0.85);
        ctx.fillStyle = t.contestColor;
        ctx.beginPath();
        ctx.arc(t.x, t.y, R * Math.sqrt(Math.min(1, t.contestAmount)), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Crisp inner rim (plus white flash when 20% defense shield triggers or on capture)
      if (t.shieldFlash > 0.01 || t.captureFlash > 0.01) {
        ctx.strokeStyle = COLORS.white;
        ctx.globalAlpha = Math.max(t.shieldFlash, t.captureFlash);
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(t.x, t.y, R - 1, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeStyle =
          t.owner === sim.playerFaction
            ? 'rgba(255, 255, 255, 0.88)'
            : 'rgba(0, 0, 0, 0.45)';
        ctx.lineWidth = t.owner === sim.playerFaction ? 3 : 2.5;
        ctx.beginPath();
        ctx.arc(t.x, t.y, R - 1, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Soft-cap indicator dot at top of tower when garrison >= 50
      if (t.owner !== 'neutral' && t.garrison >= SIM_CONFIG.softSpawnCap) {
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = COLORS.white;
        ctx.beginPath();
        ctx.arc(t.x, t.y - R + 7, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bold centered troop count (classic black Arial/geometric sans inside towers with crisp legibility)
      ctx.globalAlpha = 1;
      ctx.font = '800 22px "Space Grotesk", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = COLORS.black;
      // Subtle light crisp halo on dark-ish neutral/blue only if needed for instant contrast
      if (t.owner === 'blue' || t.owner === 'neutral') {
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.strokeText(String(t.garrison), t.x, t.y + 1);
      }
      ctx.fillText(String(t.garrison), t.x, t.y + 1);

      ctx.restore();
    }
  }

  _drawTroops(ctx, troops) {
    const r = SIM_CONFIG.troopRadius;
    // Batch draw by owner color for fast Canvas performance
    const buckets = {
      red: [],
      yellow: [],
      blue: [],
      neutral: [],
    };
    for (let i = 0; i < troops.length; i++) {
      const tr = troops[i];
      if (!tr.alive) continue;
      buckets[tr.owner]?.push(tr);
    }

    for (const [owner, list] of Object.entries(buckets)) {
      if (list.length === 0) continue;

      // Subtle motion tail for transit troops so waves read like dynamic streams
      ctx.save();
      ctx.strokeStyle = COLORS[owner];
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = r * 1.15;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < list.length; i++) {
        const tr = list[i];
        if (tr.state !== 'transit') continue;
        ctx.moveTo(tr.x, tr.y);
        ctx.lineTo(tr.x - tr.vx * 0.055, tr.y - tr.vy * 0.055);
      }
      ctx.stroke();
      ctx.restore();

      // Solid primary-color troop dots
      ctx.fillStyle = COLORS[owner];
      ctx.beginPath();
      for (let i = 0; i < list.length; i++) {
        const tr = list[i];
        ctx.moveTo(tr.x + r, tr.y);
        ctx.arc(tr.x, tr.y, r, 0, Math.PI * 2);
      }
      ctx.fill();

      // Crisp dark hairline outline keeps dense clusters distinct against each other
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
  }

  _drawLaunchBadge(ctx, sim, dragState) {
    const target = dragState.targetTower;
    const count = dragState.previewSendCount;
    if (count <= 0) return;

    const isReinforce = target.owner === sim.playerFaction;
    const label = isReinforce ? `+${count}` : `-${count}`;
    const bx = target.x;
    const by = target.y - SIM_CONFIG.towerRadius - 24;

    ctx.save();
    ctx.font = '800 16px "Space Grotesk", Arial, sans-serif';
    const textW = ctx.measureText(label).width;
    const pillW = Math.max(44, textW + 18);
    const pillH = 26;

    ctx.fillStyle = COLORS.black;
    ctx.strokeStyle = isReinforce ? COLORS[sim.playerFaction] : COLORS.white;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(bx - pillW * 0.5, by - pillH * 0.5, pillW, pillH, 13);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLORS.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx, by + 1);
    ctx.restore();
  }
}
