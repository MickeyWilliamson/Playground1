/**
 * Primal Color 2.0 — Troop Steering, Donut Orbit, Multi-Obstacle Visibility Graph
 * Routing, 3-Way Capture-Zone Convergence & Chromatic Zone Speed Modifiers.
 * Pure headless 2D math (no DOM or Canvas dependencies).
 */

import { RESONANCE_ZONES, SIM_CONFIG } from '../config.js';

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
export function segmentToSegmentDistSq(p1x, p1y, p2x, p2y, q1x, q1y, q2x, q2y) {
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
 * Builds a precomputed all-pairs visibility graph over inflated capsule corners
 * and tower centers so multi-obstacle maps NEVER stall or quiver at waypoints.
 */
export function buildNavGraph(obstacles, towers, arenaWidth, arenaHeight) {
  const losClearance = SIM_CONFIG.troopRadius + 6; // 12
  const waypoints = [];

  if (obstacles && obstacles.length > 0) {
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const dx = obs.bx - obs.ax;
      const dy = obs.by - obs.ay;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const px = -uy;
      const py = ux;

      // 4 inflated hull corners strictly outside capsule clearance so every
      // convex wrap around an obstacle has guaranteed clear line-of-sight.
      const ext = obs.radius + losClearance + 18;
      const side = obs.radius + losClearance + 14;
      const candidates = [
        { x: obs.ax - ux * ext + px * side, y: obs.ay - uy * ext + py * side },
        { x: obs.ax - ux * ext - px * side, y: obs.ay - uy * ext - py * side },
        { x: obs.bx + ux * ext + px * side, y: obs.by + uy * ext + py * side },
        { x: obs.bx + ux * ext - px * side, y: obs.by + uy * ext - py * side },
      ];

      for (let c = 0; c < candidates.length; c++) {
        const pt = candidates[c];
        if (pt.x < 24 || pt.x > arenaWidth - 24 || pt.y < 24 || pt.y > arenaHeight - 24) {
          continue;
        }
        // Reject waypoint if it sits inside any obstacle's clearance envelope
        let insideObs = false;
        for (let o = 0; o < obstacles.length; o++) {
          const other = obstacles[o];
          const minR = other.radius + losClearance + 4;
          const cp = closestPointOnSegment(pt.x, pt.y, other.ax, other.ay, other.bx, other.by);
          if (cp.distSq < minR * minR) {
            insideObs = true;
            break;
          }
        }
        if (!insideObs) {
          waypoints.push(pt);
        }
      }
    }
  }

  // Nodes: [0 .. wpCount-1] = waypoints, [wpCount .. total-1] = towers
  const wpCount = waypoints.length;
  const totalNodes = wpCount + towers.length;
  const nodes = new Array(totalNodes);
  for (let i = 0; i < wpCount; i++) nodes[i] = waypoints[i];
  const towerNodeById = new Map();
  for (let i = 0; i < towers.length; i++) {
    nodes[wpCount + i] = { x: towers[i].x, y: towers[i].y };
    towerNodeById.set(towers[i].id, wpCount + i);
  }

  // Pairwise shortest distances + nextHop matrix via Floyd-Warshall
  const dist = new Array(totalNodes);
  const nextHop = new Array(totalNodes);
  for (let i = 0; i < totalNodes; i++) {
    dist[i] = new Float64Array(totalNodes);
    dist[i].fill(Infinity);
    dist[i][i] = 0;
    nextHop[i] = new Int16Array(totalNodes);
    nextHop[i].fill(-1);
    nextHop[i][i] = i;
  }

  for (let i = 0; i < totalNodes; i++) {
    for (let j = i + 1; j < totalNodes; j++) {
      const a = nodes[i];
      const b = nodes[j];
      if (!findBlockingObstacle(a.x, a.y, b.x, b.y, obstacles, losClearance)) {
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        dist[i][j] = d;
        dist[j][i] = d;
        nextHop[i][j] = j;
        nextHop[j][i] = i;
      }
    }
  }

  for (let k = 0; k < totalNodes; k++) {
    const dk = dist[k];
    for (let i = 0; i < totalNodes; i++) {
      const di = dist[i];
      const dik = di[k];
      if (dik === Infinity) continue;
      for (let j = 0; j < totalNodes; j++) {
        const alt = dik + dk[j];
        if (alt < di[j]) {
          di[j] = alt;
          nextHop[i][j] = nextHop[i][k];
        }
      }
    }
  }

  return {
    losClearance,
    waypoints,
    wpCount,
    dist,
    nextHop,
    towerNodeById,
  };
}

/**
 * Computes a clean, oscillation-proof steer target by committing to a waypoint
 * and advancing monotonically along the precomputed Floyd-Warshall nextHop chain.
 */
function getTransitAimPoint(troop, targetTower, obstacles, navGraph) {
  const tx = targetTower.x + troop.spreadX;
  const ty = targetTower.y + troop.spreadY;

  if (!obstacles || obstacles.length === 0 || !navGraph || navGraph.waypoints.length === 0) {
    troop._navWpIdx = -1;
    return { x: tx, y: ty };
  }

  if (troop._navTargetId !== targetTower.id) {
    troop._navTargetId = targetTower.id;
    troop._navWpIdx = -1;
  }

  const losClearance = navGraph.losClearance;

  // 1. Direct line-of-sight to target tower always wins immediately
  const directBlocker = findBlockingObstacle(
    troop.x,
    troop.y,
    targetTower.x,
    targetTower.y,
    obstacles,
    losClearance
  );
  if (!directBlocker) {
    troop._navWpIdx = -1;
    return { x: tx, y: ty };
  }

  const targetNodeIdx = navGraph.towerNodeById.get(targetTower.id);
  const waypoints = navGraph.waypoints;
  const wpCount = navGraph.wpCount;
  const distMatrix = navGraph.dist;
  const nextHop = navGraph.nextHop;
  const reachSq = 28 * 28;

  // 2. If already committed to a waypoint, advance monotonically when reached
  if (troop._navWpIdx >= 0 && troop._navWpIdx < wpCount) {
    const curWp = waypoints[troop._navWpIdx];
    const cdx = curWp.x - troop.x;
    const cdy = curWp.y - troop.y;
    if (cdx * cdx + cdy * cdy <= reachSq) {
      const nxt = targetNodeIdx !== undefined ? nextHop[troop._navWpIdx][targetNodeIdx] : -1;
      if (nxt >= 0 && nxt < wpCount) {
        troop._navWpIdx = nxt;
        return waypoints[nxt];
      }
      // Next hop is the target tower itself (or no further hop)
      troop._navWpIdx = -1;
      return { x: tx, y: ty };
    }
    // Keep flying smoothly to our committed waypoint unless blocked by an obstacle
    if (!findBlockingObstacle(troop.x, troop.y, curWp.x, curWp.y, obstacles, losClearance - 2)) {
      return curWp;
    }
  }

  // 3. Pick and commit the optimal visible waypoint
  const bias = troop.orbitDir * 2.5;
  let bestVisibleIdx = -1;
  let bestVisibleCost = Infinity;
  let bestFallbackIdx = -1;
  let bestFallbackCost = Infinity;

  for (let i = 0; i < wpCount; i++) {
    const wp = waypoints[i];
    const dx = wp.x - troop.x;
    const dy = wp.y - troop.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < 18 * 18) continue;

    const remaining =
      targetNodeIdx !== undefined
        ? distMatrix[i][targetNodeIdx]
        : Math.hypot(targetTower.x - wp.x, targetTower.y - wp.y);
    if (!Number.isFinite(remaining)) continue;

    const totalCost = Math.sqrt(dSq) + remaining + (i % 2 === 0 ? bias : -bias);

    if (totalCost < bestFallbackCost) {
      bestFallbackCost = totalCost;
      bestFallbackIdx = i;
    }

    if (
      totalCost < bestVisibleCost &&
      !findBlockingObstacle(troop.x, troop.y, wp.x, wp.y, obstacles, losClearance - 2)
    ) {
      bestVisibleCost = totalCost;
      bestVisibleIdx = i;
    }
  }

  if (bestVisibleIdx >= 0) {
    troop._navWpIdx = bestVisibleIdx;
    return waypoints[bestVisibleIdx];
  }

  // Fallback if pushed tight against a wall corner: slide tangentially toward bestFallback
  if (bestFallbackIdx >= 0) {
    troop._navWpIdx = bestFallbackIdx;
    const bestFallback = waypoints[bestFallbackIdx];
    const cp = closestPointOnSegment(
      troop.x,
      troop.y,
      directBlocker.ax,
      directBlocker.ay,
      directBlocker.bx,
      directBlocker.by
    );
    const nx = troop.x - cp.x;
    const ny = troop.y - cp.y;
    const nLen = Math.hypot(nx, ny) || 1;
    const unx = nx / nLen;
    const uny = ny / nLen;
    const t1x = -uny;
    const t1y = unx;
    const toFbX = bestFallback.x - troop.x;
    const toFbY = bestFallback.y - troop.y;
    const sign = t1x * toFbX + t1y * toFbY >= 0 ? 1 : -1;
    return {
      x: troop.x + (t1x * sign * 50 + unx * 18),
      y: troop.y + (t1y * sign * 50 + uny * 18),
    };
  }

  return { x: tx, y: ty };
}

/**
 * Updates positions, ages, zone tags & velocities of all troops for one fixed step.
 */
export function stepSteering(sim, spatialHash, dt) {
  const { troops, towersById, obstacles, zones } = sim;
  const arenaWidth = sim.arenaWidth || SIM_CONFIG.arenaWidth;
  const arenaHeight = sim.arenaHeight || SIM_CONFIG.arenaHeight;

  if (!sim._navGraph && obstacles && obstacles.length > 0) {
    sim._navGraph = buildNavGraph(obstacles, sim.towers, arenaWidth, arenaHeight);
  }
  const navGraph = sim._navGraph || null;

  const {
    troopRadius,
    orbitMaxRadius,
    orbitAngularSpeed,
    transitSpeed,
    defenderInterceptSpeed,
    defenderAggroRadius,
    separationRadius,
    separationStrength,
    captureZoneRadius,
    overdriveSpeedMult,
  } = SIM_CONFIG;

  const sepSq = separationRadius * separationRadius;
  const aggroSq = defenderAggroRadius * defenderAggroRadius;
  const contestZoneR = captureZoneRadius + 16;
  const contestZoneSq = contestZoneR * contestZoneR;

  // Pre-scan incoming attackers near each tower:
  // 1) So orbiting defenders lean in to intercept
  // 2) So contesting enemy troops inside a capture zone converge on each other (fixing P0 3-way deadlock)
  const nearestAttackerByTower = new Map();
  const contestingTransitByTower = new Map();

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

    if (dSq <= contestZoneSq) {
      let list = contestingTransitByTower.get(target.id);
      if (!list) {
        list = [];
        contestingTransitByTower.set(target.id, list);
      }
      list.push(tr);
    }
  }

  const orangeSpeedMult = RESONANCE_ZONES.orange.speedMult;
  const purpleSpeedMult = RESONANCE_ZONES.purple.speedMult;

  for (let i = 0; i < troops.length; i++) {
    const tr = troops[i];
    if (!tr.alive) continue;

    tr.age = (tr.age || 0) + dt;

    // Detect active Chromatic Resonance Zones overlapping this troop
    let zoneSpeedMult = 1.0;
    let inZone = null;
    if (zones && zones.length > 0) {
      for (let z = 0; z < zones.length; z++) {
        const zone = zones[z];
        const zdx = tr.x - zone.x;
        const zdy = tr.y - zone.y;
        if (zdx * zdx + zdy * zdy <= zone.radius * zone.radius) {
          if (zone.type === 'orange') {
            zoneSpeedMult *= orangeSpeedMult;
            inZone = 'orange';
          } else if (zone.type === 'purple') {
            zoneSpeedMult *= purpleSpeedMult;
            if (!inZone) inZone = 'purple';
          } else if (zone.type === 'green') {
            if (!inZone) inZone = 'green';
          }
        }
      }
    }
    tr.inZone = inZone;

    const factionOverdrive =
      tr.owner !== 'neutral' && sim.momentum?.[tr.owner]?.overdriveLeft > 0
        ? overdriveSpeedMult
        : 1.0;

    let desiredVx = 0;
    let desiredVy = 0;
    let sepScale = 1.0;

    if (tr.state === 'orbiting') {
      const home = towersById.get(tr.towerId);
      if (home) {
        const attacker = nearestAttackerByTower.get(home.id);
        if (attacker) {
          const adx = attacker.x - tr.x;
          const ady = attacker.y - tr.y;
          const adist = Math.hypot(adx, ady) || 1;
          const defSpeed = defenderInterceptSpeed * factionOverdrive * zoneSpeedMult;
          desiredVx = (adx / adist) * defSpeed;
          desiredVy = (ady / adist) * defSpeed;
        } else {
          tr.orbitAngle += orbitAngularSpeed * tr.orbitDir * tr.orbitSpeedScale * dt;
          const desiredX = home.x + Math.cos(tr.orbitAngle) * tr.orbitRadius;
          const desiredY = home.y + Math.sin(tr.orbitAngle) * tr.orbitRadius;
          const dx = desiredX - tr.x;
          const dy = desiredY - tr.y;
          desiredVx = dx * 4.2;
          desiredVy = dy * 4.2;
          const speed = Math.hypot(desiredVx, desiredVy);
          if (speed > 115) {
            desiredVx = (desiredVx / speed) * 115;
            desiredVy = (desiredVy / speed) * 115;
          }
        }
      }
    } else {
      const target = towersById.get(tr.targetTowerId);
      if (target) {
        const effectiveSpeed =
          transitSpeed * (tr.speedBoost || 1.0) * factionOverdrive * zoneSpeedMult;

        let aimX;
        let aimY;

        const tdx = tr.x - target.x;
        const tdy = tr.y - target.y;
        const tDistSq = tdx * tdx + tdy * tdy;

        if (target.owner !== tr.owner && tDistSq <= contestZoneSq) {
          // Inside enemy capture zone: zero lateral spread and actively engage opposing contesters
          tr.spreadX = 0;
          tr.spreadY = 0;
          sepScale = 0.25;

          const contesters = contestingTransitByTower.get(target.id);
          let nearestOpp = null;
          let nearestOppSq = Infinity;
          if (contesters && contesters.length > 1) {
            for (let c = 0; c < contesters.length; c++) {
              const other = contesters[c];
              if (!other.alive || other.owner === tr.owner) continue;
              const odx = other.x - tr.x;
              const ody = other.y - tr.y;
              const odSq = odx * odx + ody * ody;
              if (odSq < nearestOppSq) {
                nearestOppSq = odSq;
                nearestOpp = other;
              }
            }
          }

          if (nearestOpp) {
            aimX = nearestOpp.x;
            aimY = nearestOpp.y;
          } else {
            aimX = target.x;
            aimY = target.y;
          }
        } else {
          const aim = getTransitAimPoint(tr, target, obstacles, navGraph);
          aimX = aim.x;
          aimY = aim.y;
        }

        const dx = aimX - tr.x;
        const dy = aimY - tr.y;
        const dist = Math.hypot(dx, dy) || 1;
        desiredVx = (dx / dist) * effectiveSpeed;
        desiredVy = (dy / dist) * effectiveSpeed;
      }
    }

    // Soft same-team separation via spatial hash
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

    const vx = desiredVx + pushX * separationStrength * sepScale;
    const vy = desiredVy + pushY * separationStrength * sepScale;

    const blend = tr.state === 'transit' ? 0.30 : 0.22;
    tr.vx += (vx - tr.vx) * blend;
    tr.vy += (vy - tr.vy) * blend;

    tr.x += tr.vx * dt;
    tr.y += tr.vy * dt;

    // Keep orbiting defenders strictly tethered to their home tower's defense band
    if (tr.state === 'orbiting') {
      const home = towersById.get(tr.towerId);
      if (home) {
        const dx = tr.x - home.x;
        const dy = tr.y - home.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const minR = home.radius + troopRadius + 3;
        const hasAttacker = nearestAttackerByTower.has(home.id);
        // Always clamp maxR so defenders leaning toward attackers never drift away from home
        const maxR = hasAttacker ? home.radius + 48 : orbitMaxRadius + 14;
        if (dist < minR) {
          tr.x = home.x + (dx / dist) * minR;
          tr.y = home.y + (dy / dist) * minR;
        } else if (dist > maxR) {
          tr.x = home.x + (dx / dist) * maxR;
          tr.y = home.y + (dy / dist) * maxR;
        }
      }
    } else {
      // Transit troops smoothly skirt non-target towers
      for (let tIdx = 0; tIdx < sim.towers.length; tIdx++) {
        const tower = sim.towers[tIdx];
        if (tower.id === tr.targetTowerId) continue;
        const dx = tr.x - tower.x;
        const dy = tr.y - tower.y;
        const minClear = tower.radius + troopRadius + 3;
        const dSq = dx * dx + dy * dy;
        if (dSq > 0.001 && dSq < minClear * minClear) {
          const d = Math.sqrt(dSq);
          tr.x = tower.x + (dx / d) * minClear;
          tr.y = tower.y + (dy / d) * minClear;
        }
      }
    }

    // Hard capsule push-out so no troop ever overlaps a monolith barrier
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

    // Clamp cleanly inside widescreen logical arena bounds
    const pad = troopRadius + 4;
    if (tr.x < pad) tr.x = pad;
    else if (tr.x > arenaWidth - pad) tr.x = arenaWidth - pad;
    if (tr.y < pad) tr.y = pad;
    else if (tr.y > arenaHeight - pad) tr.y = arenaHeight - pad;
  }
}

export function randomOrbitParams(rng = Math.random, towerRadius = SIM_CONFIG.towerRadius) {
  const minR = Math.max(SIM_CONFIG.orbitMinRadius, towerRadius + SIM_CONFIG.troopRadius + 4);
  const maxR = Math.max(SIM_CONFIG.orbitMaxRadius, minR + 22);
  return {
    orbitAngle: rng() * Math.PI * 2,
    orbitRadius: minR + rng() * (maxR - minR),
    orbitDir: rng() < 0.5 ? 1 : -1,
    orbitSpeedScale: 0.75 + rng() * 0.5,
  };
}
