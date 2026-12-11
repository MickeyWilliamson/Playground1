/**
 * Primal Color 2.0 — Luminous Memphis Particle, Floor Decal & Battle Callout Engine
 *
 * Manages:
 * - Secondary-color geometric clash shards & velocity-aligned spark needles
 * - Lingering translucent secondary-color floor paint splashes (capped at 48)
 * - Double expanding capture/upgrade shockwaves & Overdrive arena pulses
 * - Prism beam burst sparks & Victory firework celebrations
 * - Pooled floating world-space battle callouts (capped at 24, always camera-upright)
 */

import { COLORS, SIM_CONFIG } from '../config.js';

const SHAPES = ['circle', 'triangle', 'square', 'diamond'];
const MAX_PARTICLES = 520;
const MAX_RINGS = 48;
const MAX_DECALS = 48;
const MAX_CALLOUTS = 24;

const ZONE_CALLOUTS = {
  orange: { label: 'SOLAR SURGE!', color: '#FFB84D' },
  green: { label: 'VERDANT WARD!', color: '#7DFFBA' },
  purple: { label: 'VOID VORTEX!', color: '#E899FF' },
};

export class ParticleSystem {
  constructor() {
    this.particles = [];
    this.rings = [];
    this.decals = [];
    this.callouts = [];
    this.lastShieldCalloutAt = 0;
    this.lastSiphonCalloutAt = 0;
    this.lastDecalAt = 0;
  }

  clear() {
    this.particles.length = 0;
    this.rings.length = 0;
    this.decals.length = 0;
    this.callouts.length = 0;
    this.lastShieldCalloutAt = 0;
    this.lastSiphonCalloutAt = 0;
    this.lastDecalAt = 0;
  }

  ingestEvents(events, playerFaction = null) {
    if (!events || events.length === 0) return;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case 'clash': {
          this.spawnClash(ev.x, ev.y, ev.mixColor || COLORS.white, Boolean(ev.shielded));
          const now = performance.now();
          if (ev.mixColor && ev.mixColor !== COLORS.white && now - this.lastDecalAt > 140) {
            this.lastDecalAt = now;
            this.spawnFloorDecal(ev.x, ev.y, ev.mixColor, 18 + Math.random() * 14, 0.16);
          }
          break;
        }
        case 'shield': {
          this.spawnShieldRing(ev.x, ev.y, COLORS[ev.owner] || COLORS.white, ev.radius);
          const now = performance.now();
          if (now - this.lastShieldCalloutAt > 950) {
            this.lastShieldCalloutAt = now;
            this.spawnCallout(ev.x, ev.y - 38, 'SHIELD', '#FFFFFF', 0.78);
          }
          break;
        }
        case 'launch': {
          const color = COLORS[ev.faction] || COLORS.white;
          this.spawnLaunchPulse(ev.sourceX, ev.sourceY, ev.targetX, ev.targetY, color);
          break;
        }
        case 'capture': {
          const newColor = COLORS[ev.newOwner] || COLORS.white;
          const mixColor = ev.mixColor || newColor;
          this.spawnCaptureBurst(ev.x, ev.y, newColor, mixColor);
          this.spawnFloorDecal(ev.x, ev.y, mixColor, 44 + Math.random() * 16, 0.24);
          if (ev.newOwner === playerFaction) {
            this.spawnCallout(ev.x, ev.y - 46, 'CAPTURED!', newColor, 1.05);
          }
          break;
        }
        case 'upgrade': {
          const color = COLORS[ev.faction] || COLORS.white;
          const tier = ev.tier || 2;
          this.spawnUpgradeBurst(ev.x, ev.y, color, tier);
          const tag = tier >= 3 ? 'TIER III ★' : 'TIER II ▲';
          this.spawnCallout(ev.x, ev.y - 50, tag, '#FFF5A8', 1.08);
          break;
        }
        case 'beam': {
          this.spawnBeamImpact(ev.toX, ev.toY, ev.color || COLORS.white, ev.mixColor || COLORS.white);
          break;
        }
        case 'zone_spawn': {
          const info = ZONE_CALLOUTS[ev.zoneType || ev.colorType] || {
            label: 'RESONANCE!',
            color: ev.color || COLORS.white,
          };
          const zColor = ev.color || info.color;
          this.spawnZoneBloom(ev.x, ev.y, zColor, ev.radius || 120);
          this.spawnFloorDecal(ev.x, ev.y, zColor, 54, 0.2);
          this.spawnCallout(ev.x, ev.y - 24, info.label, info.color, 1.0);
          break;
        }
        case 'zone_siphon': {
          const sx = ev.toX ?? ev.fromX ?? ev.x;
          const sy = ev.toY ?? ev.fromY ?? ev.y;
          const sColor = COLORS[ev.faction] || COLORS.purple;
          if (sx != null && sy != null) {
            this.spawnClash(sx, sy, sColor, false);
            const now = performance.now();
            if (now - this.lastSiphonCalloutAt > 750) {
              this.lastSiphonCalloutAt = now;
              this.spawnCallout(sx, sy - 20, '+1', sColor, 0.86);
            }
          }
          break;
        }
        case 'overdrive_start': {
          const oColor = COLORS[ev.faction] || COLORS.white;
          const cx = ev.x ?? SIM_CONFIG.arenaWidth * 0.5;
          const cy = ev.y ?? SIM_CONFIG.arenaHeight * 0.5;
          this.spawnOverdrivePulse(cx, cy, oColor);
          const label =
            ev.faction === playerFaction ? 'PRISM OVERDRIVE!' : 'RIVAL OVERDRIVE!';
          this.spawnCallout(cx, cy - 30, label, oColor, 1.32);
          break;
        }
        case 'rally_set': {
          if (ev.targetX != null && ev.targetY != null) {
            const rColor = COLORS[ev.faction] || COLORS.white;
            this.spawnRing(ev.targetX, ev.targetY, 44, 72, rColor, 2.5, 0.36, true);
          }
          break;
        }
        case 'eliminated': {
          const eColor = COLORS[ev.faction] || COLORS.white;
          if (ev.x != null && ev.y != null) {
            this.spawnCaptureBurst(ev.x, ev.y, eColor, COLORS.white);
          }
          break;
        }
        default:
          break;
      }
    }
  }

  spawnRing(x, y, startR, endR, color, lineWidth = 3, life = 0.4, dashed = false, fillAlpha = 0) {
    if (this.rings.length >= MAX_RINGS) {
      this.rings.shift();
    }
    this.rings.push({
      x,
      y,
      startR,
      endR,
      color,
      lineWidth,
      life,
      maxLife: life,
      dashed,
      fillAlpha,
    });
  }

  spawnFloorDecal(x, y, color, baseRadius = 26, maxAlpha = 0.18) {
    if (this.decals.length >= MAX_DECALS) {
      this.decals.shift();
    }
    const blobCount = 3 + Math.floor(Math.random() * 3);
    const blobs = [];
    for (let i = 0; i < blobCount; i++) {
      const a = (i / blobCount) * Math.PI * 2 + Math.random() * 0.9;
      const dist = i === 0 ? 0 : baseRadius * (0.28 + Math.random() * 0.52);
      blobs.push({
        dx: Math.cos(a) * dist,
        dy: Math.sin(a) * dist,
        r: baseRadius * (i === 0 ? 0.72 : 0.3 + Math.random() * 0.45),
      });
    }
    this.decals.push({
      x,
      y,
      color,
      blobs,
      maxAlpha,
      life: 14 + Math.random() * 5,
      maxLife: 19,
      age: 0,
    });
  }

  spawnCallout(x, y, text, color = COLORS.white, scale = 1.0) {
    if (this.callouts.length >= MAX_CALLOUTS) {
      this.callouts.shift();
    }
    this.callouts.push({
      x,
      y,
      vy: -36,
      text,
      color,
      scale,
      age: 0,
      life: 1.05,
      maxLife: 1.05,
    });
  }

  spawnClash(x, y, mixColor, shielded) {
    if (this.particles.length > MAX_PARTICLES - 12) return;

    const count = shielded ? 8 : 6;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const isSpark = i < 2;
      const speed = isSpark ? 110 + Math.random() * 140 : 40 + Math.random() * 115;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: isSpark ? 2.4 + Math.random() * 1.8 : 2.6 + Math.random() * 3.8,
        color: i === 0 && shielded ? COLORS.white : mixColor,
        shape: isSpark ? 'spark' : SHAPES[Math.floor(Math.random() * SHAPES.length)],
        rot: angle,
        vRot: (Math.random() - 0.5) * 10,
        drag: isSpark ? 0.89 : 0.92,
        life: 0.24 + Math.random() * 0.24,
        maxLife: 0.48,
      });
    }
  }

  spawnBeamImpact(x, y, color, mixColor) {
    this.spawnRing(x, y, 4, 24, mixColor, 2.5, 0.24, false, 0.14);
    if (this.particles.length > MAX_PARTICLES - 10) return;
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 80 + Math.random() * 145;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 2.2 + Math.random() * 2.2,
        color: i % 2 === 0 ? COLORS.white : i % 3 === 0 ? color : mixColor,
        shape: i < 4 ? 'spark' : 'diamond',
        rot: a,
        vRot: (Math.random() - 0.5) * 12,
        drag: 0.88,
        life: 0.22 + Math.random() * 0.16,
        maxLife: 0.38,
      });
    }
  }

  spawnShieldRing(x, y, ownerColor, towerRadius = SIM_CONFIG.towerRadius || 38) {
    this.spawnRing(x, y, towerRadius + 2, towerRadius + 28, COLORS.white, 3.8, 0.28, false, 0.08);
    this.spawnRing(x, y, towerRadius + 6, towerRadius + 22, ownerColor, 2.0, 0.24, true, 0);
  }

  spawnLaunchPulse(x, y, tx, ty, color) {
    const r = SIM_CONFIG.towerRadius || 38;
    this.spawnRing(x, y, r, r + 32, color, 2.4, 0.3, false, 0.06);

    if (tx != null && ty != null && this.particles.length < MAX_PARTICLES - 8) {
      const baseAngle = Math.atan2(ty - y, tx - x);
      for (let i = 0; i < 4; i++) {
        const a = baseAngle + (Math.random() - 0.5) * 0.7;
        const sp = 95 + Math.random() * 90;
        this.particles.push({
          x: x + Math.cos(a) * (r * 0.8),
          y: y + Math.sin(a) * (r * 0.8),
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          size: 2.2 + Math.random() * 1.4,
          color: i === 0 ? COLORS.white : color,
          shape: 'spark',
          rot: a,
          vRot: 0,
          drag: 0.9,
          life: 0.22 + Math.random() * 0.12,
          maxLife: 0.34,
        });
      }
    }
  }

  spawnCaptureBurst(x, y, newColor, mixColor) {
    const r = SIM_CONFIG.towerRadius || 38;
    this.spawnRing(x, y, r, r + 108, newColor, 5.2, 0.58, false, 0.14);
    this.spawnRing(x, y, r + 10, r + 72, mixColor, 3.2, 0.44, true, 0);

    const count = 26;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const isSpark = i % 3 === 0;
      const speed = isSpark ? 140 + Math.random() * 170 : 75 + Math.random() * 165;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: isSpark ? 3.2 + Math.random() * 2.2 : 4 + Math.random() * 4.5,
        color: i % 3 === 0 ? mixColor : i % 3 === 1 ? newColor : COLORS.white,
        shape: isSpark ? 'spark' : SHAPES[i % SHAPES.length],
        rot: angle,
        vRot: (Math.random() - 0.5) * 11,
        drag: 0.92,
        life: 0.42 + Math.random() * 0.34,
        maxLife: 0.76,
      });
    }
  }

  spawnUpgradeBurst(x, y, color, tier = 2) {
    const r = SIM_CONFIG.towerRadius || 38;
    const gold = '#FFF5A8';
    const isMax = tier >= 3;
    this.spawnRing(x, y, r - 4, r + (isMax ? 128 : 92), gold, isMax ? 5.2 : 4.2, isMax ? 0.62 : 0.52, false, 0.14);
    this.spawnRing(x, y, r + 4, r + (isMax ? 96 : 64), COLORS.white, 3.2, 0.46, true, 0);
    this.spawnRing(x, y, r + 8, r + (isMax ? 72 : 48), color, 2.8, 0.38, false, 0);

    const memphisShapes = ['squiggle', 'hollowTri', 'pill', 'diamond', 'square', 'triangle'];
    const palette = isMax
      ? ['#FFFFFF', '#FFF5A8', color, '#FFFFFF', '#FFD91A', color]
      : ['#FFFFFF', color, '#FFF5A8', '#FFFFFF'];
    const count = isMax ? 34 : 22;

    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.24;
      const isSpark = i % 5 === 0;
      const speed = isSpark
        ? 145 + Math.random() * (isMax ? 190 : 130)
        : 80 + Math.random() * (isMax ? 165 : 120);
      this.particles.push({
        x: x + Math.cos(angle) * (r * 0.45),
        y: y + Math.sin(angle) * (r * 0.45),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (isMax ? 28 : 18),
        size: isSpark ? 3.2 + Math.random() * 2.2 : 4.5 + Math.random() * (isMax ? 4.4 : 3.2),
        color: palette[i % palette.length],
        strokeInk: !isSpark && i % 2 === 0,
        shape: isSpark ? 'spark' : memphisShapes[i % memphisShapes.length],
        rot: angle + Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 11,
        drag: 0.925,
        life: (isMax ? 0.62 : 0.48) + Math.random() * 0.36,
        maxLife: isMax ? 0.98 : 0.84,
      });
    }
  }

  spawnZoneBloom(x, y, color, radius = 120) {
    this.spawnRing(x, y, 16, radius * 1.15, color, 4.0, 0.55, false, 0.14);
    this.spawnRing(x, y, 28, radius * 0.92, COLORS.white, 2.0, 0.42, true, 0);
  }

  spawnOverdrivePulse(x, y, color) {
    this.spawnRing(x, y, 30, 560, color, 6.0, 0.85, false, 0.08);
    this.spawnRing(x, y, 20, 340, COLORS.white, 3.2, 0.65, true, 0);

    for (let i = 0; i < 34; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const angle = (i / 34) * Math.PI * 2 + Math.random() * 0.1;
      const speed = 130 + Math.random() * 240;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 3.6 + Math.random() * 4.2,
        color: i % 2 === 0 ? color : '#FFF5A8',
        shape: i % 2 === 0 ? 'spark' : 'diamond',
        rot: angle,
        vRot: (Math.random() - 0.5) * 10,
        drag: 0.94,
        life: 0.55 + Math.random() * 0.4,
        maxLife: 0.95,
      });
    }
  }

  spawnVictoryFireworks(w, h, primaryColor) {
    const palette = [primaryColor, COLORS.white, '#FFF5A8', COLORS.orange, COLORS.green, COLORS.purple];
    const fx = w * (0.18 + Math.random() * 0.64);
    const fy = h * (0.16 + Math.random() * 0.62);
    const burstColor = palette[Math.floor(Math.random() * 3)];
    const accentColor = palette[Math.floor(Math.random() * palette.length)];
    this.spawnRing(fx, fy, 8, 96, burstColor, 3.5, 0.62, false, 0.1);

    for (let i = 0; i < 24; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const a = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      const sp = 90 + Math.random() * 190;
      this.particles.push({
        x: fx,
        y: fy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 3.2 + Math.random() * 4,
        color: i % 3 === 0 ? accentColor : i % 2 === 0 ? burstColor : COLORS.white,
        shape: i % 2 === 0 ? 'spark' : SHAPES[i % SHAPES.length],
        rot: a,
        vRot: (Math.random() - 0.5) * 10,
        drag: 0.935,
        life: 0.6 + Math.random() * 0.45,
        maxLife: 1.05,
      });
    }
  }

  step(dt) {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    const dragPow = safeDt * 60;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= safeDt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      const damp = Math.pow(p.drag || 0.92, dragPow);
      p.vx *= damp;
      p.vy *= damp;
      p.rot += p.vRot * safeDt;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= safeDt;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
      }
    }

    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.age += safeDt;
      d.life -= safeDt;
      if (d.life <= 0) {
        this.decals.splice(i, 1);
      }
    }

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.age += safeDt;
      c.life -= safeDt;
      if (c.life <= 0) {
        this.callouts.splice(i, 1);
        continue;
      }
      c.y += c.vy * safeDt;
      c.vy *= Math.pow(0.94, dragPow);
    }
  }

  /**
   * Layer 2: Lingering translucent secondary-color watercolor/energy splashes on arena floor.
   */
  renderFloorDecals(ctx) {
    if (this.decals.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
      const fadeIn = Math.min(1, d.age / 0.18);
      const fadeOut = Math.min(1, d.life / 4.5);
      const alpha = d.maxAlpha * fadeIn * fadeOut;
      if (alpha <= 0.004) continue;

      const pop = 0.72 + 0.28 * fadeIn;
      ctx.fillStyle = d.color;
      ctx.globalAlpha = alpha;
      for (let b = 0; b < d.blobs.length; b++) {
        const bl = d.blobs[b];
        ctx.beginPath();
        ctx.arc(d.x + bl.dx * pop, d.y + bl.dy * pop, bl.r * pop, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * Layer 7: Expanding shockwaves, geometric shards & additive velocity spark needles.
   */
  render(ctx) {
    // Shockwave rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      const t = 1 - r.life / r.maxLife;
      const easeOut = 1 - (1 - t) * (1 - t) * (1 - t);
      const radius = r.startR + (r.endR - r.startR) * easeOut;
      const alpha = Math.max(0, 1 - t);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (r.fillAlpha > 0) {
        ctx.globalAlpha = alpha * r.fillAlpha;
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, r.lineWidth * (1 - t * 0.6));
      if (r.dashed) ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Geometric shards & spark needles
    ctx.save();
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const alpha = Math.max(0, Math.min(1, p.life / (p.maxLife * 0.55)));
      const s = p.size * (0.4 + 0.6 * alpha);

      if (p.shape === 'spark') {
        const speed = Math.hypot(p.vx, p.vy);
        const tailLen = Math.min(24, Math.max(6, speed * 0.085));
        const ang = speed > 1 ? Math.atan2(p.vy, p.vx) : p.rot;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.4, s * 0.72);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - Math.cos(ang) * tailLen, p.y - Math.sin(ang) * tailLen);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (p.shape === 'squiggle') {
        // Bold Memphis zigzag squiggle
        ctx.lineWidth = Math.max(2.2, s * 0.42);
        ctx.beginPath();
        ctx.moveTo(-s * 1.35, -s * 0.35);
        ctx.lineTo(-s * 0.45, s * 0.45);
        ctx.lineTo(s * 0.45, -s * 0.45);
        ctx.lineTo(s * 1.35, s * 0.35);
        if (p.strokeInk) {
          ctx.save();
          ctx.strokeStyle = '#070912';
          ctx.lineWidth = Math.max(4.0, s * 0.72);
          ctx.stroke();
          ctx.restore();
        }
        ctx.stroke();
      } else if (p.shape === 'hollowTri') {
        // Crisp hollow Memphis triangle
        ctx.lineWidth = Math.max(2.0, s * 0.36);
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.3);
        ctx.lineTo(s * 1.15, s * 0.95);
        ctx.lineTo(-s * 1.15, s * 0.95);
        ctx.closePath();
        if (p.strokeInk) {
          ctx.save();
          ctx.strokeStyle = '#070912';
          ctx.lineWidth = Math.max(3.8, s * 0.68);
          ctx.stroke();
          ctx.restore();
        }
        ctx.stroke();
      } else if (p.shape === 'pill') {
        // Chunky Memphis pill dash
        ctx.lineWidth = Math.max(3.2, s * 0.65);
        ctx.beginPath();
        ctx.moveTo(-s * 1.05, 0);
        ctx.lineTo(s * 1.05, 0);
        if (p.strokeInk) {
          ctx.save();
          ctx.strokeStyle = '#070912';
          ctx.lineWidth = Math.max(5.0, s * 0.95);
          ctx.stroke();
          ctx.restore();
        }
        ctx.stroke();
      } else if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, s, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'square') {
        ctx.fillRect(-s, -s, s * 2, s * 2);
        if (p.strokeInk) {
          ctx.strokeStyle = '#070912';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(-s, -s, s * 2, s * 2);
        }
      } else if (p.shape === 'diamond') {
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.35);
        ctx.lineTo(s * 0.95, 0);
        ctx.lineTo(0, s * 1.35);
        ctx.lineTo(-s * 0.95, 0);
        ctx.closePath();
        ctx.fill();
        if (p.strokeInk) {
          ctx.strokeStyle = '#070912';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      } else {
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.25);
        ctx.lineTo(s * 1.12, s * 0.95);
        ctx.lineTo(-s * 1.12, s * 0.95);
        ctx.closePath();
        ctx.fill();
        if (p.strokeInk) {
          ctx.strokeStyle = '#070912';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Layer 8: Pooled crisp world-space battle callouts (kept upright via counterRot).
   */
  renderCallouts(ctx, counterRot = 0) {
    if (this.callouts.length === 0) return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < this.callouts.length; i++) {
      const c = this.callouts[i];
      const t = c.age / c.maxLife;
      // Elastic pop-in for first 16% of life, smooth fade-out over last 35%
      const pop = t < 0.16 ? 0.65 + 0.48 * Math.sin((t / 0.16) * Math.PI * 0.65) : 1.0;
      const alpha = t > 0.62 ? Math.max(0, 1 - (t - 0.62) / 0.38) : Math.min(1, t / 0.08);
      if (alpha <= 0.01) continue;

      const fontSize = Math.round(18 * c.scale);
      ctx.save();
      ctx.translate(c.x, c.y);
      if (counterRot) ctx.rotate(counterRot);
      ctx.scale(pop, pop);
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize}px "Space Grotesk", Arial, sans-serif`;
      ctx.lineWidth = 4.5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(4, 6, 14, 0.88)';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }
}
