/**
 * Primal Color — Fair-Economy Tactical AI
 *
 * All difficulties share identical spawn rates (zero economic cheating).
 * Difficulty controls decision cadence, defense-bonus math, neutral sniping,
 * friendly reinforcement, multi-tower coordination, and anti-leader awareness.
 *
 * At match start, the two CPU opponents receive two DISTINCT random personalities
 * from { aggressive, defensive, balanced } to keep 3-way FFA matches dynamic.
 */

import {
  AI_PERSONALITIES,
  DIFFICULTY_PRESETS,
  SIM_CONFIG,
} from '../config.js';

const PERSONALITY_IDS = Object.keys(AI_PERSONALITIES);

export function assignCpuPersonalities(cpuFactions, rng = Math.random) {
  const pool = [...PERSONALITY_IDS];
  // Fisher-Yates shuffle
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

    // Stagger initial think times slightly so both CPUs don't fire on the exact same frame
    let offset = 0.65;
    for (const faction of Object.keys(cpuPersonalities)) {
      this.timers[faction] = offset + rng() * 0.45;
      offset += 0.35;
    }
  }

  step(sim, dt) {
    if (sim.status !== 'playing') return;

    for (const faction of Object.keys(this.personalities)) {
      this.timers[faction] -= dt;
      if (this.timers[faction] <= 0) {
        const jitter = (this.rng() - 0.5) * 0.25 * this.difficulty.thinkInterval;
        this.timers[faction] = Math.max(0.25, this.difficulty.thinkInterval + jitter);
        this.thinkForFaction(sim, faction);
      }
    }
  }

  thinkForFaction(sim, faction) {
    const diff = this.difficulty;
    const personality = AI_PERSONALITIES[this.personalities[faction]] || AI_PERSONALITIES.balanced;

    const myTowers = sim.towers.filter((t) => t.owner === faction);
    if (myTowers.length === 0) return;

    const counts = sim.getFactionSummary();

    // Identify the current map leader among opponents (for anti-kingmaking on Normal/Hard)
    let leaderFaction = null;
    let leaderScore = -1;
    for (const [f, info] of Object.entries(counts)) {
      if (f === faction || f === 'neutral') continue;
      const score = info.towers * 35 + info.troops;
      if (score > leaderScore) {
        leaderScore = score;
        leaderFaction = f;
      }
    }

    // Estimate incoming enemy & friendly troops per tower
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

    // 1. Defensive threat reaction / friendly reinforcement (Normal & Hard)
    if (diff.reinforcesFriendly && myTowers.length > 1) {
      // Check if a friendly tower is under heavy enemy attack
      const threatened = myTowers
        .map((t) => {
          const enemyIn = incomingEnemy.get(t.id) || 0;
          const allyIn = incomingFriendly.get(t.id) || 0;
          const effectiveDef = (t.garrison + allyIn) * 1.2;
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
          sim.dispatchWave(faction, chosen, target.id);
          return;
        }
      }

      // Funnel capped / overflowing backline towers toward the closest front-line friendly tower
      const nonOwned = sim.towers.filter((t) => t.owner !== faction);
      if (nonOwned.length > 0) {
        const frontDist = (t) =>
          Math.min(...nonOwned.map((o) => Math.hypot(o.x - t.x, o.y - t.y)));

        const fatBackline = myTowers
          .filter(
            (t) =>
              t.garrison >= personality.reinforceThreshold &&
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
                frontDist(a) + 70 < donorFront &&
                a.garrison < SIM_CONFIG.softSpawnCap + 18
            )
            .sort((a, b) => frontDist(a) - frontDist(b));

          if (closerAllies.length > 0 && this.rng() < 0.55) {
            sim.dispatchWave(faction, [donor.id], closerAllies[0].id);
            return;
          }
        }
      }
    }

    // 2. Evaluate offensive targets (neutrals & enemy towers)
    const candidateSenders = myTowers.filter((t) => {
      const underAttack = (incomingEnemy.get(t.id) || 0) > t.garrison * 0.5;
      if (underAttack && personality.id !== 'aggressive') return false;
      // Can always send if above reserve threshold, or if we have only 1 tower and are near early neutral capture
      const minGarrison =
        myTowers.length === 1 && sim.elapsed < 22
          ? Math.min(personality.reserveThreshold, 14)
          : personality.reserveThreshold;
      return t.garrison >= minGarrison;
    });

    if (candidateSenders.length === 0) return;

    const targets = sim.towers.filter((t) => t.owner !== faction);
    if (targets.length === 0) return;

    let bestMove = null;
    let bestScore = -Infinity;

    for (let ti = 0; ti < targets.length; ti++) {
      const target = targets[ti];

      // Sort candidate senders by proximity to this target
      const sortedSenders = [...candidateSenders].sort(
        (a, b) =>
          Math.hypot(a.x - target.x, a.y - target.y) -
          Math.hypot(b.x - target.x, b.y - target.y)
      );

      // Estimate how many troops are needed to capture this target
      const nearestDist = Math.hypot(
        sortedSenders[0].x - target.x,
        sortedSenders[0].y - target.y
      );
      const transitTime = nearestDist / SIM_CONFIG.transitSpeed;
      const alreadySent = incomingFriendly.get(target.id) || 0;
      const targetEnemyTraffic = incomingEnemy.get(target.id) || 0;

      let needed = target.garrison;
      if (diff.accountsForDefense) {
        needed = Math.ceil(needed * 1.22);
      }
      if (diff.accountsForTransitSpawn && target.owner !== 'neutral') {
        needed += Math.ceil(transitTime / SIM_CONFIG.spawnInterval);
      }
      // If another enemy is currently attacking a neutral, it may be weakened soon
      if (target.owner === 'neutral' && diff.snipesDamagedNeutrals && targetEnemyTraffic > 0) {
        needed = Math.max(2, needed - Math.floor(targetEnemyTraffic * 0.6));
      }
      needed = Math.max(1, needed - alreadySent) + 2;

      // Assemble 1..maxMultiTowers senders until we meet the required wave size
      const chosen = [];
      let totalSend = 0;
      for (let si = 0; si < sortedSenders.length && chosen.length < diff.maxMultiTowers; si++) {
        const s = sortedSenders[si];
        const sendAmt = Math.max(1, Math.floor(s.garrison * SIM_CONFIG.sendFraction));
        chosen.push(s);
        totalSend += sendAmt;
        if (totalSend >= needed) break;
      }

      // Skip hopeless attacks on Normal/Hard unless tower is overflowing near cap
      const maxSenderGarrison = Math.max(...chosen.map((s) => s.garrison));
      const canWin = totalSend >= needed;
      if (!canWin && diff.accountsForDefense && maxSenderGarrison < SIM_CONFIG.softSpawnCap - 4) {
        continue;
      }

      // Compute tactical score
      let score = 100 - nearestDist * 0.14 - needed * 1.4;

      if (target.owner === 'neutral') {
        score *= personality.neutralBias;
        // High priority for weakened neutrals on Normal/Hard
        if (diff.snipesDamagedNeutrals && target.garrison < SIM_CONFIG.startingNeutralTroops) {
          score += (SIM_CONFIG.startingNeutralTroops - target.garrison) * 8;
        }
      } else {
        score *= personality.enemyBias;
        if (target.owner === leaderFaction) {
          score += 26 * diff.leaderFocusWeight;
        }
      }

      if (canWin) {
        score += 25;
      }
      if (maxSenderGarrison >= SIM_CONFIG.softSpawnCap) {
        score += 20; // Strongly encourage spending capped towers
      }

      // Apply slight difficulty-controlled noise
      score += (this.rng() - 0.5) * 80 * diff.noise;

      if (score > bestScore) {
        bestScore = score;
        bestMove = {
          senderIds: chosen.map((s) => s.id),
          targetId: target.id,
        };
      }
    }

    if (bestMove) {
      sim.dispatchWave(faction, bestMove.senderIds, bestMove.targetId);
    }
  }
}
