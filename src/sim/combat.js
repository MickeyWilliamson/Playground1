/**
 * Primal Color — Spatial Hash Grid & Deterministic 1-for-1 Combat
 *
 * Rules:
 * - Opposing troops colliding anywhere (mid-field or around a tower) trade 1-for-1.
 * - Defending troops orbiting their home tower receive a deterministic +20% defense
 *   bonus: every 5th incoming hit on that tower is absorbed by the tower shield
 *   (only the attacker dies; defender survives).
 * - Every clash emits a secondary-color mix event (Orange, Green, Purple, or White).
 */

import { SIM_CONFIG, getMixColor } from '../config.js';

export class SpatialHash {
  constructor(cellSize = SIM_CONFIG.spatialCellSize) {
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
    this.cells = new Map();
  }

  clear() {
    this.cells.clear();
  }

  _key(cx, cy) {
    return (cx << 16) ^ cy;
  }

  insert(troop) {
    const cx = Math.floor(troop.x * this.invCellSize);
    const cy = Math.floor(troop.y * this.invCellSize);
    const key = this._key(cx, cy);
    let bucket = this.cells.get(key);
    if (!bucket) {
      bucket = [];
      this.cells.set(key, bucket);
    }
    bucket.push(troop);
  }

  query(x, y) {
    const cx = Math.floor(x * this.invCellSize);
    const cy = Math.floor(y * this.invCellSize);
    const results = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = this.cells.get(this._key(cx + dx, cy + dy));
        if (bucket) {
          for (let i = 0; i < bucket.length; i++) {
            results.push(bucket[i]);
          }
        }
      }
    }
    return results;
  }
}

/**
 * Resolves all troop-vs-troop collisions for one simulation step.
 */
export function resolveTroopCombat(sim, spatialHash) {
  const { troops, towersById } = sim;
  const colDistSq = SIM_CONFIG.collisionDistance * SIM_CONFIG.collisionDistance;
  const shieldInterval = SIM_CONFIG.defenseShieldInterval;

  for (let i = 0; i < troops.length; i++) {
    const a = troops[i];
    if (!a.alive) continue;

    const candidates = spatialHash.query(a.x, a.y);
    for (let j = 0; j < candidates.length; j++) {
      const b = candidates[j];
      if (!b.alive || b.id <= a.id || b.owner === a.owner) continue;

      const dx = a.x - b.x;
      const dy = a.y - b.y;
      if (dx * dx + dy * dy > colDistSq) continue;

      // Determine if one troop is an orbiting defender of a home tower
      const aDefending = a.state === 'orbiting' && a.towerId != null;
      const bDefending = b.state === 'orbiting' && b.towerId != null;

      let aDies = true;
      let bDies = true;
      let shieldTower = null;

      if (aDefending && !bDefending) {
        const tower = towersById.get(a.towerId);
        if (tower && tower.owner === a.owner) {
          tower.defenseHitCounter += 1;
          if (tower.defenseHitCounter % shieldInterval === 0) {
            aDies = false; // Tower defense shield absorbs the attacker!
            shieldTower = tower;
          }
        }
      } else if (bDefending && !aDefending) {
        const tower = towersById.get(b.towerId);
        if (tower && tower.owner === b.owner) {
          tower.defenseHitCounter += 1;
          if (tower.defenseHitCounter % shieldInterval === 0) {
            bDies = false;
            shieldTower = tower;
          }
        }
      }

      if (aDies) a.alive = false;
      if (bDies) b.alive = false;

      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const mixColor = getMixColor(a.owner, b.owner);

      sim.stats.clashes += 1;
      sim.emit({
        type: 'clash',
        x: mx,
        y: my,
        colorA: a.owner,
        colorB: b.owner,
        mixColor,
        shielded: Boolean(shieldTower),
      });

      if (shieldTower) {
        shieldTower.shieldFlash = 1.0;
        sim.emit({
          type: 'shield',
          towerId: shieldTower.id,
          x: shieldTower.x,
          y: shieldTower.y,
          owner: shieldTower.owner,
        });
      }

      if (!a.alive) break;
    }
  }
}
