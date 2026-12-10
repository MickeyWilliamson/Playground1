/**
 * Primal Color 2.0 — Spatial Hash Grid & Deterministic 1-for-1 Combat
 *
 * Rules:
 * - Opposing troops colliding anywhere trade 1-for-1.
 * - Defending troops orbiting their home tower receive archetype/tier/Overdrive
 *   deterministic shield absorption (e.g., Forge 1/5..1/4, Prism 1/8..1/6, Bastion 1/3..1/2).
 * - Clashes inside an active Green ("Verdant Ward") Chromatic Resonance Zone
 *   deflect every 3rd lethal hit (+33% survivability).
 * - Primary-vs-primary clashes feed the Chromatic Resonance Zone cluster accumulator
 *   and award Momentum to the scoring faction(s).
 */

import {
  RESONANCE_ZONES,
  SIM_CONFIG,
  getMixColor,
  getSecondaryId,
  getTowerTierConfig,
} from '../config.js';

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
    return (cx + 4096) * 8192 + (cy + 4096);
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
 * Returns the effective shield absorption interval for a tower (lower = stronger defense).
 * Overdrive strengthens a faction's tower shields by 1 step (minimum 1/2).
 */
export function getTowerShieldInterval(sim, tower) {
  const tierCfg = getTowerTierConfig(tower.archetype, tower.tier);
  let interval = tierCfg.shieldInterval || SIM_CONFIG.defenseShieldInterval;
  if (tower.owner !== 'neutral' && sim.momentum?.[tower.owner]?.overdriveLeft > 0) {
    interval = Math.max(2, interval - 1);
  }
  return interval;
}

/**
 * Finds the first active Green ("Verdant Ward") zone covering point (x, y), or null.
 */
function findGreenZoneAt(zones, x, y) {
  if (!zones || zones.length === 0) return null;
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (z.type !== 'green') continue;
    const dx = x - z.x;
    const dy = y - z.y;
    if (dx * dx + dy * dy <= z.radius * z.radius) {
      return z;
    }
  }
  return null;
}

/**
 * Resolves all troop-vs-troop collisions for one simulation step.
 */
export function resolveTroopCombat(sim, spatialHash) {
  const { troops, towersById, zones } = sim;
  const colDistSq = SIM_CONFIG.collisionDistance * SIM_CONFIG.collisionDistance;
  const greenDeflectInterval = RESONANCE_ZONES.green.deflectInterval; // 3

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

      const aDefending = a.state === 'orbiting' && a.towerId != null;
      const bDefending = b.state === 'orbiting' && b.towerId != null;

      let aDies = true;
      let bDies = true;
      let shieldTower = null;
      let recoilTower = null;

      if (aDefending && !bDefending) {
        const tower = towersById.get(a.towerId);
        if (tower && tower.owner === a.owner) {
          recoilTower = tower;
          tower.defenseHitCounter += 1;
          const interval = getTowerShieldInterval(sim, tower);
          if (tower.defenseHitCounter % interval === 0) {
            aDies = false;
            shieldTower = tower;
          }
        }
      } else if (bDefending && !aDefending) {
        const tower = towersById.get(b.towerId);
        if (tower && tower.owner === b.owner) {
          recoilTower = tower;
          tower.defenseHitCounter += 1;
          const interval = getTowerShieldInterval(sim, tower);
          if (tower.defenseHitCounter % interval === 0) {
            bDies = false;
            shieldTower = tower;
          }
        }
      }

      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;

      // Green "Verdant Ward" Resonance Zone: deflect every 3rd lethal hit inside zone
      let deflected = false;
      const greenZone = findGreenZoneAt(zones, mx, my);
      if (greenZone) {
        if (aDies) {
          greenZone.deflectCounter = (greenZone.deflectCounter || 0) + 1;
          if (greenZone.deflectCounter % greenDeflectInterval === 0) {
            aDies = false;
            deflected = true;
          }
        }
        // Only deflect at most one troop per clash so clashes always progress
        if (bDies && !deflected) {
          greenZone.deflectCounter = (greenZone.deflectCounter || 0) + 1;
          if (greenZone.deflectCounter % greenDeflectInterval === 0) {
            bDies = false;
            deflected = true;
          }
        }
      }

      if (aDies) a.alive = false;
      if (bDies) b.alive = false;

      if (recoilTower) {
        recoilTower.hitRecoil = Math.min(1, (recoilTower.hitRecoil || 0) + 0.25);
      }

      // Momentum awards for primary-vs-primary kills only (not neutral fodder)
      if (aDies && a.owner !== 'neutral' && b.owner !== 'neutral') {
        sim.addMomentum?.(b.owner, SIM_CONFIG.momentumClashKill);
      }
      if (bDies && b.owner !== 'neutral' && a.owner !== 'neutral') {
        sim.addMomentum?.(a.owner, SIM_CONFIG.momentumClashKill);
      }

      const secondaryType = getSecondaryId(a.owner, b.owner);
      const mixColor = getMixColor(a.owner, b.owner);

      if (secondaryType) {
        sim.recordPrimaryClash?.(mx, my, secondaryType);
      }

      sim.stats.clashes += 1;
      sim.emit({
        type: 'clash',
        x: mx,
        y: my,
        colorA: a.owner,
        colorB: b.owner,
        mixColor,
        secondaryType,
        shielded: Boolean(shieldTower),
        deflected,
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
