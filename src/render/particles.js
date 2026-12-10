/**
 * Primal Color — Memphis Geometric Particle & Shockwave Effects
 * Renders crisp secondary-color clash bursts (Orange, Green, Purple, White),
 * tower defense shield pulses, and radial capture ripples.
 */

import { COLORS, SIM_CONFIG } from '../config.js';

const SHAPES = ['circle', 'triangle', 'square'];

export class ParticleSystem {
  constructor() {
    this.particles = [];
    this.rings = [];
  }

  clear() {
    this.particles.length = 0;
    this.rings.length = 0;
  }

  ingestEvents(events) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'clash') {
        this.spawnClash(ev.x, ev.y, ev.mixColor, ev.shielded);
      } else if (ev.type === 'shield') {
        this.spawnShieldRing(ev.x, ev.y, COLORS[ev.owner] || COLORS.white);
      } else if (ev.type === 'capture') {
        this.spawnCaptureBurst(ev.x, ev.y, COLORS[ev.newOwner], ev.mixColor);
      } else if (ev.type === 'launch') {
        this.spawnLaunchPulse(ev.sourceX, ev.sourceY, COLORS[ev.faction]);
      }
    }
  }

  spawnClash(x, y, mixColor, shielded) {
    // Keep total particles bounded for locked 60 FPS during giant 3-way brawls
    if (this.particles.length > 420) return;

    const count = shielded ? 7 : 5;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 35 + Math.random() * 115;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.5 + Math.random() * 3.8,
        color: i === 0 && shielded ? COLORS.white : mixColor,
        shape: SHAPES[Math.floor(Math.random() * SHAPES.length)],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 9,
        life: 0.28 + Math.random() * 0.22,
        maxLife: 0.5,
      });
    }
  }

  spawnShieldRing(x, y, ownerColor) {
    this.rings.push({
      x,
      y,
      startR: SIM_CONFIG.towerRadius + 2,
      endR: SIM_CONFIG.towerRadius + 24,
      color: COLORS.white,
      accentColor: ownerColor,
      lineWidth: 3.5,
      life: 0.28,
      maxLife: 0.28,
    });
  }

  spawnLaunchPulse(x, y, color) {
    this.rings.push({
      x,
      y,
      startR: SIM_CONFIG.towerRadius,
      endR: SIM_CONFIG.towerRadius + 28,
      color,
      accentColor: null,
      lineWidth: 2.5,
      life: 0.3,
      maxLife: 0.3,
    });
  }

  spawnCaptureBurst(x, y, newColor, mixColor) {
    // Double Memphis ripple ring
    this.rings.push({
      x,
      y,
      startR: SIM_CONFIG.towerRadius,
      endR: SIM_CONFIG.towerRadius + 82,
      color: newColor,
      accentColor: mixColor,
      lineWidth: 5,
      life: 0.55,
      maxLife: 0.55,
    });
    this.rings.push({
      x,
      y,
      startR: SIM_CONFIG.towerRadius + 8,
      endR: SIM_CONFIG.towerRadius + 56,
      color: mixColor,
      accentColor: null,
      lineWidth: 3,
      life: 0.42,
      maxLife: 0.42,
    });

    // Geometric confetti burst
    for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const speed = 75 + Math.random() * 155;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 4 + Math.random() * 4.5,
        color: i % 3 === 0 ? mixColor : i % 3 === 1 ? newColor : COLORS.white,
        shape: SHAPES[i % SHAPES.length],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
      });
    }
  }

  step(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.93;
      p.vy *= 0.93;
      p.rot += p.vRot * dt;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
      }
    }
  }

  render(ctx) {
    // Draw rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      const t = 1 - r.life / r.maxLife;
      const easeOut = 1 - (1 - t) * (1 - t);
      const radius = r.startR + (r.endR - r.startR) * easeOut;
      const alpha = Math.max(0, 1 - t);

      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * (1 - t * 0.55);
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw geometric particles
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const alpha = Math.max(0, Math.min(1, p.life / (p.maxLife * 0.6)));
      const s = p.size * (0.45 + 0.55 * alpha);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;

      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, s, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'square') {
        ctx.fillRect(-s, -s, s * 2, s * 2);
      } else {
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.2);
        ctx.lineTo(s * 1.1, s * 0.95);
        ctx.lineTo(-s * 1.1, s * 0.95);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
