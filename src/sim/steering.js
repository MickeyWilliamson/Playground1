/**
 * Primal Color — Troop Steering, Donut Orbit & Obstacle Routing
 * Pure headless 2D math (no DOM or Canvas dependencies).
 */

import { SIM_CONFIG } from '../config.js';

/**
 * Closest point on segment AB to point P, plus squared distance.
 */
export function closestPointOnSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-6) {
    const dx = px - ax;
    const dy = py - ay;
    return { x: ax, y: ay, t: 0, distSq: dx * dx + dy * dy };
  }
  let t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  return { x: cx, y: cy, t, distSq: dx * dx + dy * dy };
}

/**
 * Segment-to-segment minimum distance squared (used to check if a path crosses a capsule obstacle).
 */
function segmentToSegmentDistSq(p1x, p1y, p2x, p2y, q1x, q1y, q2x, q2y) {
  // Check exact intersection first
  const rX = p2x - p1x;
  const rY = p2y - p1y;
  const sX = q2x - q1x;
  const sY = q2y - q1y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) > 1e-6) {
    const qpx = q1x - p1x;
    const qpy = q1y - p1y;
    const t = (qpx * sY - qpy * sX) / denom;
    const u = (qpx * rY - qpy * rX) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      return 0;
    }
  }
  const c1 = closestPointOnSegment(p1x, p1y, q1x, q1y, q2x, q2y).distSq;
  const c2 = closestPointOnSegment(p2x, p2y, q1x, q1y, q2x, q2y).distSq;
  const c3 = closestPointOnSegment(q1x, q1y, p1x, p1y, p2x, p2y).distSq;
  const c4 = closestPointOnSegment(q2x, q2y, p1x, p1y, p2x, p2y).distSq;
  return Math.min(c1, c2, c3, c4);
}

/**
 * Checks if straight path from (x1,y1) to (x2,y2) is blocked by any capsule obstacle.
 * Returns the nearest blocking obstacle, or null if line-of-sight is clear.
 */
export function findBlockingObstacle(x1, y1, x2, y2, obstacles, clearance) {
  let nearest = null;
  let nearestDistSq = Infinity;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const minClear = obs.radius + clearance;
    const dSq = segmentToSegmentDistSq(x1, y1, x2, y2, obs.ax, obs.ay, obs.bx, obs.by);
    if (dSq < minClear * minClear) {
      // Order by midpoint distance from start so we route around the first obstacle hit
      const mx = (obs.ax + obs.bx) * 0.5;
      const my = (obs.ay + obs.by) * 0.5;
      const startDistSq = (mx - x1) * (mx - x1) + (my - y1) * (my - y1);
      if (startDistSq < nearestDistSq) {
        nearestDistSq = startDistSq;
        nearest = obs;
      }
    }
  }
  return nearest;
}

/**
 * Computes a clean steer target (either direct target or nearest unblocked obstacle endcap waypoint).
 */
function getTransitAimPoint(troop, targetTower, obstacles) {
  const tx = targetTower.x + troop.spreadX;
  const ty = targetTower.y + troop.spreadY;

  if (!obstacles || obstacles.length === 0) {
    return { x: tx, y: ty };
  }

  const blocker = findBlockingObstacle(
    troop.x,
    troop.y,
    targetTower.x,
    targetTower.y,
    obstacles,
    SIM_CONFIG.troopRadius + 6
  );

  if (!blocker) {
    return { x: tx, y: ty };
  }

  // Pick the endcap waypoint that yields shortest detour from troop -> wp -> target
  const [wp0, wp1] = blocker.waypoints;
  const cost0 =
    Math.hypot(wp0.x - troop.x, wp0.y - troop.y) +
    Math.hypot(targetTower.x - wp0.x, targetTower.y - wp0.y);
  const cost1 =
    Math.hypot(wp1.x - troop.x, wp1.y - troop.y) +
    Math.hypot(targetTower.x - wp1.x, targetTower.y - wp1.y);

  // Subtle side preference based on troop.orbitDir prevents symmetric deadlocks
  const bias = troop.orbitDir * 4;
  return cost0 + bias <= cost1 ? wp0 : wp1;
}

/**
 * Updates positions & velocities of all troops for one fixed simulation step.
 */
export function stepSteering(sim, spatialHash, dt) {
  const { troops, towersById, obstacles } = sim;
  const {
    arenaSize,
    troopRadius,
    towerRadius,
    orbitMinRadius,
    orbitMaxRadius,
    orbitAngularSpeed,
    transitSpeed,
    defenderInterceptSpeed,
    defenderAggroRadius,
    separationRadius,
    separationStrength,
  } = SIM_CONFIG;

  const sepSq = separationRadius * separationRadius;
  const aggroSq = defenderAggroRadius * defenderAggroRadius;

  // Pre-scan incoming attackers near each tower so orbiting defenders lean in to meet them
  const nearestAttackerByTower = new Map();
  for (let i = 0; i < troops.length; i++) {
    const tr = troops[i];
    if (!tr.alive || tr.state !== 'transit') continue;
    const target = towersById.get(tr.targetTowerId);
    if (!target || target.owner === tr.owner) continue;
    const dx = tr.x - target.x;
    const dy = tr.y - target.y;
    const dSq = dx * dx + dy * dy;
    if (dSq <= aggroSq) {
      const existing = nearestAttackerByTower.get(target.id);
      if (!existing || dSq < existing.dSq) {
        nearestAttackerByTower.set(target.id, { x: tr.x, y: tr.y, dSq });
      }
    }
  }

  for (let i = 0; i < troops.length; i++) {
    const tr = troops[i];
    if (!tr.alive) continue;

    let desiredVx = 0;
    let desiredVy = 0;

    if (tr.state === 'orbiting') {
      const home = towersById.get(tr.towerId);
      if (home) {
        const attacker = nearestAttackerByTower.get(home.id);
        if (attacker) {
          // Gently lean toward nearby attacker within the tower's defense zone
          const adx = attacker.x - tr.x;
          const ady = attacker.y - tr.y;
          const adist = Math.hypot(adx, ady) || 1;
          desiredVx = (adx / adist) * defenderInterceptSpeed;
          desiredVy = (ady / adist) * defenderInterceptSpeed;
        } else {
          // Smooth donut-ring wandering orbit around home tower
          tr.orbitAngle += orbitAngularSpeed * tr.orbitDir * tr.orbitSpeedScale * dt;
          const desiredX = home.x + Math.cos(tr.orbitAngle) * tr.orbitRadius;
          const desiredY = home.y + Math.sin(tr.orbitAngle) * tr.orbitRadius;
          const dx = desiredX - tr.x;
          const dy = desiredY - tr.y;
          desiredVx = dx * 4.2;
          desiredVy = dy * 4.2;
          // Clamp orbiting speed
          const speed = Math.hypot(desiredVx, desiredVy);
          if (speed > 110) {
            desiredVx = (desiredVx / speed) * 110;
            desiredVy = (desiredVy / speed) * 110;
          }
        }
      }
    } else {
      // Transit state: fly cleanly to target (or around obstacle waypoint)
      const target = towersById.get(tr.targetTowerId);
      if (target) {
        const aim = getTransitAimPoint(tr, target, obstacles);
        const dx = aim.x - tr.x;
        const dy = aim.y - tr.y;
        const dist = Math.hypot(dx, dy) || 1;
        desiredVx = (dx / dist) * transitSpeed;
        desiredVy = (dy / dist) * transitSpeed;
      }
    }

    // Soft same-team separation via spatial hash (keeps dots legible without jitter)
    let pushX = 0;
    let pushY = 0;
    const neighbors = spatialHash.query(tr.x, tr.y);
    for (let j = 0; j < neighbors.length; j++) {
      const other = neighbors[j];
      if (other === tr || !other.alive || other.owner !== tr.owner) continue;
      const dx = tr.x - other.x;
      const dy = tr.y - other.y;
      const dSq = dx * dx + dy * dy;
      if (dSq > 0.001 && dSq < sepSq) {
        const d = Math.sqrt(dSq);
        const weight = (separationRadius - d) / separationRadius;
        pushX += (dx / d) * weight;
        pushY += (dy / d) * weight;
      }
    }

    const vx = desiredVx + pushX * separationStrength;
    const vy = desiredVy + pushY * separationStrength;

    // Smooth velocity blend for organic movement
    const blend = tr.state === 'transit' ? 0.28 : 0.22;
    tr.vx += (vx - tr.vx) * blend;
    tr.vy += (vy - tr.vy) * blend;

    tr.x += tr.vx * dt;
    tr.y += tr.vy * dt;

    // Keep orbiting troops outside their home tower core and inside the donut band
    if (tr.state === 'orbiting') {
      const home = towersById.get(tr.towerId);
      if (home) {
        const dx = tr.x - home.x;
        const dy = tr.y - home.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const minR = towerRadius + troopRadius + 3;
        const maxR = orbitMaxRadius + 18;
        if (dist < minR) {
          tr.x = home.x + (dx / dist) * minR;
          tr.y = home.y + (dy / dist) * minR;
        } else if (dist > maxR && !nearestAttackerByTower.has(home.id)) {
          tr.x = home.x + (dx / dist) * maxR;
          tr.y = home.y + (dy / dist) * maxR;
        }
      }
    } else {
      // Transit troops gently skirt non-target towers so they don't clip through bystanders
      for (let tIdx = 0; tIdx < sim.towers.length; tIdx++) {
        const tower = sim.towers[tIdx];
        if (tower.id === tr.targetTowerId) continue;
        const dx = tr.x - tower.x;
        const dy = tr.y - tower.y;
        const minClear = towerRadius + troopRadius + 3;
        const dSq = dx * dx + dy * dy;
        if (dSq > 0.001 && dSq < minClear * minClear) {
          const d = Math.sqrt(dSq);
          tr.x = tower.x + (dx / d) * minClear;
          tr.y = tower.y + (dy / d) * minClear;
        }
      }
    }

    // Hard capsule push-out so no troop ever overlaps a gray Memphis wall
    for (let oIdx = 0; oIdx < obstacles.length; oIdx++) {
      const obs = obstacles[oIdx];
      const closest = closestPointOnSegment(tr.x, tr.y, obs.ax, obs.ay, obs.bx, obs.by);
      const minClear = obs.radius + troopRadius + 2;
      if (closest.distSq < minClear * minClear) {
        const d = Math.sqrt(closest.distSq) || 0.001;
        const nx = (tr.x - closest.x) / d;
        const ny = (tr.y - closest.y) / d;
        tr.x = closest.x + nx * minClear;
        tr.y = closest.y + ny * minClear;
      }
    }

    // Clamp cleanly inside logical arena bounds
    const pad = troopRadius + 4;
    if (tr.x < pad) tr.x = pad;
    else if (tr.x > arenaSize - pad) tr.x = arenaSize - pad;
    if (tr.y < pad) tr.y = pad;
    else if (tr.y > arenaSize - pad) tr.y = arenaSize - pad;
  }
}

export function randomOrbitParams(rng = Math.random) {
  const { orbitMinRadius, orbitMaxRadius } = SIM_CONFIG;
  return {
    orbitAngle: rng() * Math.PI * 2,
    orbitRadius: orbitMinRadius + rng() * (orbitMaxRadius - orbitMinRadius),
    orbitDir: rng() < 0.5 ? 1 : -1,
    orbitSpeedScale: 0.75 + rng() * 0.5,
  };
}
