/**
 * Primal Color 2.0 — Fair-Economy Smarter Tactical AI
 *
 * Zero economic cheating: all factions share identical spawn intervals, upgrade costs,
 * shield intervals, and Momentum/Overdrive rules.
 *
 * 2.0 Tactical Upgrades:
 * - Archetype & Tier-aware attack cost calculations (exact shield + spawn math)
 * - Safe-tower Tier 2 / Tier 3 upgrading on Normal & Hard driven by personality
 * - Chromatic Resonance Zone awareness (Purple siphon pressure, Orange speed lanes, Green wards)
 * - Overdrive tempo burst (-25% think interval & bolder pushes)
 * - Hard AI persistent backline -> frontline Supply Lines via sim.setRally()
 */

import {
  AI_PERSONALITIES,
  DIFFICULTY_PRESETS,
  SIM_CONFIG,
  TOWER_ARCHETYPES,
} from '../config.js';
import { getTowerShieldInterval } from './combat.js';

const PERSONALITY_IDS = Object.keys(AI_PERSONALITIES);

export function assignCpuPersonalities(cpuFactions, rng = Math.random) {
  const pool = [...PERSONALITY_IDS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const map = {};
  cpuFactions.forEach((faction, idx) => {
    map[faction] = pool[idx % pool.length];
  });
  return map;
}

export class AIController {
  constructor(difficultyId = 'normal', cpuPersonalities = {}, rng = Math.random) {
    this.difficulty = DIFFICULTY_PRESETS[difficultyId] || DIFFICULTY_PRESETS.normal;
    this.personalities = cpuPersonalities;
    this.rng = rng;
    this.timers = {};

    const grace =
      typeof this.difficulty.openingGraceSec === 'number'
        ? this.difficulty.openingGraceSec
        : 0.65;
    let offset = 0;
    for (const faction of Object.keys(cpuPersonalities)) {
      this.timers[faction] = grace + offset + rng() * 0.45;
      offset += 0.35;
    }
  }

  addFaction(faction, personality = 'balanced') {
    if (!faction || faction === 'neutral') return;
    if (!this.personalities[faction]) {
      this.personalities[faction] = AI_PERSONALITIES[personality] ? personality : 'balanced';
      this.timers[faction] = 0.45 + this.rng() * 0.35;
    }
  }

  removeFaction(faction) {
    delete this.personalities[faction];
    delete this.timers[faction];
  }

  step(sim, dt) {
    if (sim.status !== 'playing') return;

    for (const faction of Object.keys(this.personalities)) {
      this.timers[faction] -= dt;
      if (this.timers[faction] <= 0) {
        const inOverdrive = (sim.momentum?.[faction]?.overdriveLeft || 0) > 0;
        const baseInterval = inOverdrive
          ? this.difficulty.thinkInterval * 0.75
          : this.difficulty.thinkInterval;
        const jitter = (this.rng() - 0.5) * 0.25 * baseInterval;
        this.timers[faction] = Math.max(0.22, baseInterval + jitter);
        this.thinkForFaction(sim, faction);
      }
    }
  }

  thinkForFaction(sim, faction) {
    const diff = this.difficulty;
    const personality = AI_PERSONALITIES[this.personalities[faction]] || AI_PERSONALITIES.balanced;
    const inOverdrive = (sim.momentum?.[faction]?.overdriveLeft || 0) > 0;

    // Respect per-difficulty hesitation chance (gracefully skip this think cycle)
    const hesitation = diff.hesitationChance || 0;
    if (hesitation > 0 && this.rng() < hesitation) {
      return;
    }

    const myTowers = sim.towers.filter((t) => t.owner === faction);
    if (myTowers.length === 0) return;

    const counts = sim.getFactionSummary();

    // Anti-leader & underdog breathing-room power calculation (towers * 38 + troops)
    const myInfo = counts[faction] || { towers: myTowers.length, troops: 0 };
    const myPower = myInfo.towers * 38 + myInfo.troops;
    const opponents = [];
    for (const [f, info] of Object.entries(counts)) {
      if (f === faction || f === 'neutral') continue;
      if (info.towers <= 0 && info.troops <= 0) continue;
      opponents.push({
        faction: f,
        towers: info.towers,
        troops: info.troops,
        power: info.towers * 38 + info.troops,
      });
    }
    opponents.sort((a, b) => b.power - a.power);

    let leaderFaction = null;
    let underdogFaction = null;
    if (opponents.length > 0) {
      const topOpp = opponents[0];
      const secondPower = opponents.length > 1 ? opponents[1].power : myPower;
      const baselinePower = Math.min(myPower, secondPower);
      if (topOpp.power >= baselinePower + 22 && (topOpp.towers >= 2 || topOpp.power >= myPower + 26)) {
        leaderFaction = topOpp.faction;
      }

      if (opponents.length >= 2) {
        const trailing = opponents[opponents.length - 1];
        const strongerRivalExists =
          topOpp.faction !== trailing.faction &&
          topOpp.power >= trailing.power + 24 &&
          topOpp.towers >= 2;
        if (trailing.towers <= 1 && strongerRivalExists) {
          underdogFaction = trailing.faction;
        }
      }
    }

    // Index incoming enemy & friendly troops per tower
    const incomingEnemy = new Map();
    const incomingFriendly = new Map();
    for (let i = 0; i < sim.troops.length; i++) {
      const tr = sim.troops[i];
      if (!tr.alive || tr.state !== 'transit' || tr.targetTowerId == null) continue;
      if (tr.owner === faction) {
        incomingFriendly.set(tr.targetTowerId, (incomingFriendly.get(tr.targetTowerId) || 0) + 1);
      } else {
        incomingEnemy.set(tr.targetTowerId, (incomingEnemy.get(tr.targetTowerId) || 0) + 1);
      }
    }

    const nonOwned = sim.towers.filter((t) => t.owner !== faction);

    // 1. Safe-tower Tier Upgrading (All tiers, gated by upgradeChance & safety margin)
    if (diff.usesUpgrades && myTowers.length >= 2) {
      const upgradeCandidates = myTowers
        .filter((t) => {
          if (!sim.canUpgradeTower(faction, t.id)) return false;
          const enemyIn = incomingEnemy.get(t.id) || 0;
          if (enemyIn > 2) return false;
          // Easy keeps +6 margin so it never over-drains while still showing upgraded Memphis towers
          const safeMargin =
            diff.id === 'easy' ? 6 : personality.id === 'defensive' ? 4 : 2;
          return t.garrison >= t.upgradeCost + safeMargin;
        })
        .map((t) => {
          const archBias = personality.upgradeArchetypeBias?.[t.archetype] || 1.0;
          const tierPrefer = t.tier === 1 ? 1.25 : 0.92; // Prioritize T1->T2 efficiency
          const nearCapBoost = t.garrison >= t.softCap * 0.72 ? 1.35 : 1.0;
          return { tower: t, score: archBias * tierPrefer * nearCapBoost };
        })
        .sort((a, b) => b.score - a.score);

      const upgradedCount = myTowers.filter((t) => t.tier >= 2).length;
      const effectiveUpgradeChance =
        upgradedCount >= Math.max(2, Math.ceil(myTowers.length * 0.45))
          ? diff.upgradeChance * 0.35
          : diff.upgradeChance;

      if (upgradeCandidates.length > 0 && this.rng() < effectiveUpgradeChance) {
        const chosen = upgradeCandidates[0].tower;
        if (sim.upgradeTower(faction, chosen.id)) {
          return;
        }
      }
    }

    // 2. Persistent Supply / Rally Line management (All tiers, gated by rallyChance)
    if (diff.usesRallies && myTowers.length >= 3 && nonOwned.length > 0) {
      const frontDist = (t) =>
        Math.min(...nonOwned.map((o) => Math.hypot(o.x - t.x, o.y - t.y)));

      // Clear rallies on threatened or frontline towers
      for (let i = 0; i < myTowers.length; i++) {
        const t = myTowers[i];
        if (t.rallyTargetId == null) continue;
        const target = sim.towersById.get(t.rallyTargetId);
        const underThreat = (incomingEnemy.get(t.id) || 0) >= 6;
        if (!target || target.owner !== faction || underThreat) {
          sim.setRally(faction, t.id, null);
        }
      }

      // Establish a clean backline -> frontline supply line if needed
      const backlineCandidates = myTowers
        .filter((t) => t.rallyTargetId == null && (incomingEnemy.get(t.id) || 0) === 0)
        .map((t) => ({ tower: t, fd: frontDist(t) }))
        .sort((a, b) => b.fd - a.fd);

      if (backlineCandidates.length > 0 && backlineCandidates[0].fd > 420) {
        const donor = backlineCandidates[0].tower;
        const donorFd = backlineCandidates[0].fd;
        const frontAllies = myTowers
          .filter(
            (a) =>
              a.id !== donor.id &&
              frontDist(a) + 140 < donorFd &&
              a.rallyTargetId !== donor.id // Avoid 2-cycle loops
          )
          .sort((a, b) => frontDist(a) - frontDist(b));

        const rallyChance = typeof diff.rallyChance === 'number' ? diff.rallyChance : 0.35;
        if (frontAllies.length > 0 && this.rng() < rallyChance) {
          sim.setRally(faction, donor.id, frontAllies[0].id);
        }
      }
    }

    // 3. Defensive threat reaction / friendly reinforcement (Normal & Hard)
    if (diff.reinforcesFriendly && myTowers.length > 1) {
      const threatened = myTowers
        .map((t) => {
          const enemyIn = incomingEnemy.get(t.id) || 0;
          const allyIn = incomingFriendly.get(t.id) || 0;
          const shieldInt = getTowerShieldInterval(sim, t);
          const shieldFactor = shieldInt / (shieldInt - 1);
          const effectiveDef = (t.garrison + allyIn) * shieldFactor;
          return { tower: t, deficit: enemyIn - effectiveDef, enemyIn };
        })
        .filter((x) => x.enemyIn >= 6 && x.deficit > -2)
        .sort((a, b) => b.deficit - a.deficit);

      if (threatened.length > 0 && this.rng() < personality.threatReactChance) {
        const target = threatened[0].tower;
        const helpers = myTowers
          .filter((t) => t.id !== target.id && t.garrison >= 10 && (incomingEnemy.get(t.id) || 0) < 4)
          .sort(
            (a, b) =>
              Math.hypot(a.x - target.x, a.y - target.y) -
              Math.hypot(b.x - target.x, b.y - target.y)
          );

        if (helpers.length > 0) {
          const chosen = helpers.slice(0, Math.min(diff.maxMultiTowers, 2)).map((t) => t.id);
          sim.dispatchWave(faction, chosen, target.id, 0.5);
          return;
        }
      }

      // Funnel capped / overflowing backline towers toward closest frontline ally
      if (nonOwned.length > 0) {
        const frontDist = (t) =>
          Math.min(...nonOwned.map((o) => Math.hypot(o.x - t.x, o.y - t.y)));

        const fatBackline = myTowers
          .filter(
            (t) =>
              t.garrison >= Math.min(personality.reinforceThreshold, t.softCap * 0.82) &&
              (incomingEnemy.get(t.id) || 0) === 0
          )
          .sort((a, b) => frontDist(b) - frontDist(a));

        if (fatBackline.length > 0) {
          const donor = fatBackline[0];
          const donorFront = frontDist(donor);
          const closerAllies = myTowers
            .filter(
              (a) =>
                a.id !== donor.id &&
                frontDist(a) + 90 < donorFront &&
                a.garrison < a.softCap + 18
            )
            .sort((a, b) => frontDist(a) - frontDist(b));

          if (closerAllies.length > 0 && this.rng() < 0.52) {
            sim.dispatchWave(faction, [donor.id], closerAllies[0].id, 0.5);
            return;
          }
        }
      }
    }

    // 4. Evaluate offensive targets (neutrals & enemy towers)
    const reserveBase = inOverdrive
      ? Math.max(8, personality.reserveThreshold - 5)
      : personality.reserveThreshold;

    const candidateSenders = myTowers.filter((t) => {
      const underAttack = (incomingEnemy.get(t.id) || 0) > t.garrison * 0.5;
      if (underAttack && personality.id !== 'aggressive') return false;
      const minGarrison =
        myTowers.length === 1 && sim.elapsed < 22
          ? Math.min(reserveBase, 12)
          : reserveBase;
      return t.garrison >= minGarrison;
    });

    if (candidateSenders.length === 0 || nonOwned.length === 0) return;

    let bestMove = null;
    let bestScore = -Infinity;

    for (let ti = 0; ti < nonOwned.length; ti++) {
      const target = nonOwned[ti];

      const sortedSenders = [...candidateSenders].sort(
        (a, b) =>
          Math.hypot(a.x - target.x, a.y - target.y) -
          Math.hypot(b.x - target.x, b.y - target.y)
      );

      const nearestSender = sortedSenders[0];
      const nearestDist = Math.hypot(nearestSender.x - target.x, nearestSender.y - target.y);
      const launchSpeed =
        SIM_CONFIG.transitSpeed *
        (nearestSender.archetype === 'prism' ? TOWER_ARCHETYPES.prism.launchSpeedMult : 1.0) *
        (inOverdrive ? SIM_CONFIG.overdriveSpeedMult : 1.0);
      const transitTime = nearestDist / launchSpeed;
      const alreadySent = incomingFriendly.get(target.id) || 0;
      const targetEnemyTraffic = incomingEnemy.get(target.id) || 0;

      // Exact defense + transit spawn math
      let needed = target.garrison;
      if (diff.accountsForDefense) {
        const shieldInt = getTowerShieldInterval(sim, target);
        const shieldMult = shieldInt / (shieldInt - 1);
        needed = Math.ceil(needed * shieldMult);
      }
      if (diff.accountsForTransitSpawn && target.owner !== 'neutral') {
        needed += Math.ceil(transitTime / (target.spawnInterval || SIM_CONFIG.spawnInterval));
      }
      if (target.owner === 'neutral' && diff.snipesDamagedNeutrals && targetEnemyTraffic > 0) {
        needed = Math.max(2, needed - Math.floor(targetEnemyTraffic * 0.6));
      }
      needed = Math.max(1, needed - alreadySent) + 2;

      // Choose send fraction (50% default; Normal/Hard may use 75% for decisive captures)
      let sendFrac = 0.5;
      const chosen = [];
      let totalSend = 0;
      for (let si = 0; si < sortedSenders.length && chosen.length < diff.maxMultiTowers; si++) {
        const s = sortedSenders[si];
        const sendAmt = Math.max(1, Math.floor(s.garrison * sendFrac));
        chosen.push(s);
        totalSend += sendAmt;
        if (totalSend >= needed) break;
      }
      if (diff.accountsForDefense && totalSend < needed && chosen.length > 0) {
        let boostedSend = 0;
        for (let ci = 0; ci < chosen.length; ci++) {
          boostedSend += Math.max(1, Math.floor(chosen[ci].garrison * 0.75));
        }
        if (boostedSend >= needed && chosen[0].garrison >= 16) {
          sendFrac = 0.75;
          totalSend = boostedSend;
        }
      }

      const maxSenderRatio = Math.max(...chosen.map((s) => s.garrison / (s.softCap || 45)));
      const canWin = totalSend >= needed;
      if (!canWin && diff.accountsForDefense && maxSenderRatio < 0.88) {
        continue;
      }

      // Compute tactical score with archetype, tier, and Chromatic Zone awareness
      let score = 110 - nearestDist * 0.095 - needed * 1.35;

      // Archetype priority (Prisms early, Bastions as anchors)
      const archBias = personality.targetArchetypeBias?.[target.archetype] || 1.0;
      score *= archBias;
      if (target.archetype === 'prism' && sim.elapsed < 60) {
        score += 14;
      }
      if (target.tier > 1) {
        score += (target.tier - 1) * 12; // Capturing upgraded towers denies enemy economy
      }

      if (target.owner === 'neutral') {
        score *= personality.neutralBias;
        if (diff.snipesDamagedNeutrals && target.garrison < SIM_CONFIG.startingNeutralTroops) {
          score += (SIM_CONFIG.startingNeutralTroops - target.garrison) * 8;
        }
      } else {
        score *= personality.enemyBias;
        if (target.owner === leaderFaction) {
          score += 26 * (diff.leaderFocusWeight || 0);
        } else if (target.owner === underdogFaction) {
          score -= 28 * (diff.underdogAvoidWeight || 0);
        }
      }

      // Chromatic Resonance Zone awareness (Normal & Hard)
      if (diff.zoneAwareness && sim.zones && sim.zones.length > 0) {
        const midX = (nearestSender.x + target.x) * 0.5;
        const midY = (nearestSender.y + target.y) * 0.5;
        for (let z = 0; z < sim.zones.length; z++) {
          const zone = sim.zones[z];
          const dTarget = Math.hypot(target.x - zone.x, target.y - zone.y);
          const dMid = Math.hypot(midX - zone.x, midY - zone.y);
          if (zone.type === 'orange' && dMid <= zone.radius + 70) {
            score += 12; // Fast strike lane through Solar Surge
          } else if (zone.type === 'purple' && (dTarget <= zone.radius + 90 || dMid <= zone.radius)) {
            score += 14; // Contest Void Vortex siphon dominance
          } else if (zone.type === 'green' && dTarget <= zone.radius + 40 && target.owner !== faction) {
            score -= 8; // Respect Verdant Ward defender advantage
          }
        }
      }

      if (canWin) score += 26;
      if (inOverdrive) score += 12;
      if (maxSenderRatio >= 0.92) score += 22;

      score += (this.rng() - 0.5) * 80 * diff.noise;

      if (score > bestScore) {
        bestScore = score;
        bestMove = {
          senderIds: chosen.map((s) => s.id),
          targetId: target.id,
          sendFraction: sendFrac,
        };
      }
    }

    if (bestMove) {
      sim.dispatchWave(faction, bestMove.senderIds, bestMove.targetId, bestMove.sendFraction);
    }
  }
}
