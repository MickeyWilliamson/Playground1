/**
 * Primal Color 2.0 — Pure Headless Fixed-Timestep Game Simulation (60 Hz)
 *
 * Completely decoupled from Canvas/DOM/Audio so it can be unit-tested in Node.js.
 * Implements:
 * - 3 Geometric Tower Archetypes (Forge / Prism / Bastion) × 3 Evolution Tiers
 * - Prism Chromatic Beam Turret & +18% launch speed boost
 * - Secondary-Color Chromatic Resonance Zones (Orange Surge / Green Ward / Purple Vortex)
 * - Per-Faction Momentum & Prism Overdrive (fair across player & AI)
 * - Persistent Supply / Rally Lines
 */

import {
  COLORS,
  FACTIONS,
  RESONANCE_ZONES,
  SIM_CONFIG,
  TOWER_ARCHETYPES,
  getMixColor,
  getSecondaryId,
  getTowerTierConfig,
} from '../config.js';
import {
  adaptMapForMode,
  createSeededRng,
  generateRandomMap,
  getMapById,
  projectMapForLayout,
} from './maps.js';
import { SpatialHash, getTowerShieldInterval, resolveTroopCombat } from './combat.js';
import { buildNavGraph, randomOrbitParams, stepSteering } from './steering.js';
import { AIController, assignCpuPersonalities } from './ai.js';

export class GameSim {
  constructor(options = {}) {
    this.seed = options.seed ? String(options.seed) : null;
    this.rng = options.rng || (this.seed ? createSeededRng(`sim-${this.seed}`) : Math.random);
    this.mode = options.mode === '1v1' ? '1v1' : '3way';
    this.playerFaction = FACTIONS.includes(options.playerFaction)
      ? options.playerFaction
      : 'red';
    this.difficultyId = options.difficulty || 'normal';
    this.layout = options.layout === 'portrait' ? 'portrait' : 'landscape';

    let rawMap = options.mapDef || null;
    if (!rawMap) {
      if (options.mapId === 'random') {
        rawMap = generateRandomMap(this.seed || 'PRIMAL1', this.mode);
      } else {
        rawMap = getMapById(options.mapId || 'classic_triad');
      }
    }
    this.baseMapDef = adaptMapForMode(rawMap, this.mode);
    this.mapDef = projectMapForLayout(this.baseMapDef, this.layout);
    this.aiControlsPlayer = Boolean(options.aiControlsPlayer);
    this.disableAi = Boolean(options.disableAi);
    this.suppressEndConditions = Boolean(options.suppressEndConditions);

    this.arenaWidth = this.mapDef.arenaWidth || SIM_CONFIG.arenaWidth;
    this.arenaHeight = this.mapDef.arenaHeight || SIM_CONFIG.arenaHeight;

    this.isMultiplayer = Boolean(options.isMultiplayer);
    this.remoteCommandHandler =
      typeof options.remoteCommandHandler === 'function' ? options.remoteCommandHandler : null;

    // Assign primary colors to slots (supports explicit slotFactions for multiplayer sync)
    if (
      Array.isArray(options.slotFactions) &&
      options.slotFactions.length >= 2 &&
      FACTIONS.includes(options.slotFactions[0]) &&
      FACTIONS.includes(options.slotFactions[1])
    ) {
      const f0 = options.slotFactions[0];
      const f1 = options.slotFactions[1];
      const f2 =
        options.slotFactions[2] && FACTIONS.includes(options.slotFactions[2])
          ? options.slotFactions[2]
          : FACTIONS.find((f) => f !== f0 && f !== f1);
      this.slotFactions = [f0, f1, f2];
    } else {
      const otherFactions = FACTIONS.filter((f) => f !== this.playerFaction);
      let orderedOthers = otherFactions;
      if (this.mode === '1v1') {
        if (options.rivalFaction && otherFactions.includes(options.rivalFaction)) {
          orderedOthers = [
            options.rivalFaction,
            otherFactions.find((f) => f !== options.rivalFaction),
          ];
        } else if (this.rng() < 0.5) {
          orderedOthers = [otherFactions[1], otherFactions[0]];
        }
      }
      this.slotFactions = [this.playerFaction, orderedOthers[0], orderedOthers[1]];
    }

    this.activeFactions =
      this.mode === '1v1' ? [this.slotFactions[0], this.slotFactions[1]] : [...this.slotFactions];

    const rawHumans = Array.isArray(options.humanFactions)
      ? options.humanFactions.filter((f) => this.activeFactions.includes(f))
      : this.aiControlsPlayer
        ? []
        : [this.playerFaction];
    this.humanFactions = new Set(rawHumans);

    const aiPool = this.aiControlsPlayer
      ? [...this.activeFactions]
      : this.activeFactions.filter((f) => !this.humanFactions.has(f));
    this.cpuPersonalities = assignCpuPersonalities(aiPool, this.rng);

    this.ai =
      this.disableAi || aiPool.length === 0
        ? null
        : new AIController(this.difficultyId, this.cpuPersonalities, this.rng);
    this.spatialHash = new SpatialHash(SIM_CONFIG.spatialCellSize);

    this.nextTroopId = 1;
    this.nextZoneId = 1;
    this.nextBeamId = 1;
    this.elapsed = 0;
    this.status = 'playing'; // 'playing' | 'victory' | 'defeat'
    this.winnerFaction = null;
    this.eliminatedFactions = new Set();

    this.stats = {
      wavesSentByPlayer: 0,
      capturesByPlayer: 0,
      totalCaptures: 0,
      clashes: 0,
      upgradesByPlayer: 0,
      totalUpgrades: 0,
      overdrivesByPlayer: 0,
      totalOverdrives: 0,
      beamsFired: 0,
      zonesSpawned: 0,
    };

    this.momentum = {};
    for (let i = 0; i < FACTIONS.length; i++) {
      this.momentum[FACTIONS[i]] = {
        value: 0,
        overdriveLeft: 0,
        cooldownLeft: 0,
        lastGainAt: -999,
        lastCaptureAt: -999,
      };
    }

    this.events = [];
    this.obstacles = this.mapDef.obstacles || [];
    this.towers = [];
    this.towersById = new Map();
    this.troops = [];
    this.zones = [];
    this.beams = [];
    this._clashHistory = [];
    this._navGraph = null;

    this._initMap();
    if (this.obstacles.length > 0) {
      this._navGraph = buildNavGraph(this.obstacles, this.towers, this.arenaWidth, this.arenaHeight);
    }
  }

  /**
   * Records viewport orientation metadata without altering simulation geometry;
   * screen rotation is handled via pure rigid 90° camera rotation in the renderer
   * so tower relative positions and travel distances never shift mid-match.
   */
  setLayoutMode(newLayout) {
    const normalized = newLayout === 'portrait' ? 'portrait' : 'landscape';
    if (normalized === this.layout) return false;
    this.layout = normalized;
    return true;
  }

  get worldWidth() {
    return this.arenaWidth;
  }

  get worldHeight() {
    return this.arenaHeight;
  }

  get resonanceZones() {
    return this.zones;
  }

  _applyTowerTierStats(tower) {
    const arch = TOWER_ARCHETYPES[tower.archetype] || TOWER_ARCHETYPES.forge;
    const tierCfg = getTowerTierConfig(tower.archetype, tower.tier);
    tower.radius = arch.radius;
    tower.spawnInterval = tierCfg.spawnInterval;
    tower.softCap = tierCfg.softCap;
    tower.spawnCap = tierCfg.softCap;
    tower.upgradeCost = tierCfg.upgradeCost;
  }

  _syncTowerUpgradeFlags() {
    const reserve = SIM_CONFIG.upgradeMinReserve;
    for (let i = 0; i < this.towers.length; i++) {
      const t = this.towers[i];
      t.canUpgrade =
        t.owner !== 'neutral' &&
        t.tier < SIM_CONFIG.maxTier &&
        t.upgradeCost != null &&
        t.garrison >= t.upgradeCost + reserve;
    }
  }

  _initMap() {
    this.mapDef.towers.forEach((tDef, index) => {
      const owner = tDef.slot !== null && tDef.slot !== undefined ? this.slotFactions[tDef.slot] : 'neutral';
      const archetype = TOWER_ARCHETYPES[tDef.archetype] ? tDef.archetype : 'forge';
      const tier = Math.max(1, Math.min(SIM_CONFIG.maxTier, tDef.startTier || 1));
      const startCount =
        typeof tDef.startTroops === 'number'
          ? tDef.startTroops
          : owner === 'neutral'
            ? SIM_CONFIG.startingNeutralTroops
            : SIM_CONFIG.startingPlayerTroops;

      const tower = {
        id: index,
        x: tDef.x,
        y: tDef.y,
        owner,
        archetype,
        tier,
        radius: TOWER_ARCHETYPES[archetype].radius,
        garrison: 0,
        spawnTimer: 0,
        spawnInterval: SIM_CONFIG.spawnInterval,
        softCap: SIM_CONFIG.softSpawnCap,
        spawnCap: SIM_CONFIG.softSpawnCap,
        upgradeCost: null,
        canUpgrade: false,
        rallyTargetId: null,
        rallyTimer: 0,
        beamCooldownTimer: 0,
        defenseHitCounter: 0,
        shieldFlash: 0,
        captureFlash: 0,
        upgradeFlash: 0,
        hitRecoil: 0,
        contestColor: null,
        contestAmount: 0,
      };
      this._applyTowerTierStats(tower);

      this.towers.push(tower);
      this.towersById.set(tower.id, tower);

      for (let i = 0; i < startCount; i++) {
        this._spawnTroopAtTower(tower);
      }
      tower.garrison = startCount;
    });

    this._syncTowerUpgradeFlags();

    // Pre-mark any primary faction not present on this map (e.g. 2-faction tutorial arena)
    const initialSummary = this.getFactionSummary();
    for (let i = 0; i < FACTIONS.length; i++) {
      const fac = FACTIONS[i];
      if (initialSummary[fac].towers === 0 && initialSummary[fac].troops === 0) {
        this.eliminatedFactions.add(fac);
      }
    }
  }

  emit(event) {
    this.events.push(event);
  }

  drainEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  /**
   * Grants `count` orbiting garrison troops directly to `towerId` (used for scripted tutorial beats).
   */
  grantTroops(towerId, count) {
    const tower = this.towersById.get(towerId);
    if (!tower || !Number.isFinite(count) || count <= 0) return 0;
    const n = Math.floor(count);
    for (let i = 0; i < n; i++) {
      this._spawnTroopAtTower(tower);
    }
    this._recountGarrisons();
    return n;
  }

  _spawnTroopAtTower(tower) {
    const orbit = randomOrbitParams(this.rng, tower.radius);
    const x = tower.x + Math.cos(orbit.orbitAngle) * orbit.orbitRadius;
    const y = tower.y + Math.sin(orbit.orbitAngle) * orbit.orbitRadius;
    const troop = {
      id: this.nextTroopId++,
      owner: tower.owner,
      state: 'orbiting', // 'orbiting' | 'transit'
      towerId: tower.id,
      targetTowerId: null,
      x,
      y,
      vx: 0,
      vy: 0,
      spreadX: 0,
      spreadY: 0,
      orbitAngle: orbit.orbitAngle,
      orbitRadius: orbit.orbitRadius,
      orbitDir: orbit.orbitDir,
      orbitSpeedScale: orbit.orbitSpeedScale,
      speedBoost: 1.0,
      age: 0,
      inZone: null,
      alive: true,
    };
    this.troops.push(troop);
    return troop;
  }

  /**
   * Adds Momentum to a primary faction and triggers Prism Overdrive at 100.
   */
  addMomentum(faction, amount) {
    if (!faction || faction === 'neutral' || amount <= 0) return;
    const m = this.momentum[faction];
    if (!m || m.overdriveLeft > 0 || m.cooldownLeft > 0) return;

    m.value = Math.min(SIM_CONFIG.momentumMax, m.value + amount);
    m.lastGainAt = this.elapsed;

    if (m.value >= SIM_CONFIG.momentumMax) {
      m.overdriveLeft = SIM_CONFIG.overdriveDuration;
      m.value = SIM_CONFIG.momentumMax;
      this.stats.totalOverdrives += 1;
      if (faction === this.playerFaction) {
        this.stats.overdrivesByPlayer += 1;
      }
      this.emit({
        type: 'overdrive_start',
        faction,
        duration: SIM_CONFIG.overdriveDuration,
      });
    }
  }

  /**
   * Records a primary-vs-primary clash for Chromatic Resonance Zone spawning.
   * 6 clashes of the same secondary type within 115 units over 3.5s spawn a zone.
   */
  recordPrimaryClash(x, y, secondaryType) {
    if (!secondaryType || !RESONANCE_ZONES[secondaryType]) return;

    const now = this.elapsed;
    this._clashHistory.push({ x, y, type: secondaryType, t: now });

    const windowSec = SIM_CONFIG.zoneClashWindow;
    const clusterR = SIM_CONFIG.zoneClashClusterRadius;
    const clusterRSq = clusterR * clusterR;
    const threshold = SIM_CONFIG.zoneClashThreshold;

    let count = 0;
    let sumX = 0;
    let sumY = 0;
    for (let i = this._clashHistory.length - 1; i >= 0; i--) {
      const c = this._clashHistory[i];
      if (now - c.t > windowSec) break;
      if (c.type !== secondaryType) continue;
      const dx = c.x - x;
      const dy = c.y - y;
      if (dx * dx + dy * dy <= clusterRSq) {
        count += 1;
        sumX += c.x;
        sumY += c.y;
      }
    }

    if (count >= threshold) {
      const cx = sumX / count;
      const cy = sumY / count;
      if (this.spawnResonanceZone(secondaryType, cx, cy, SIM_CONFIG.zoneDuration)) {
        // Consume nearby clashes of this type so a single skirmish doesn't double-trigger
        this._clashHistory = this._clashHistory.filter((c) => {
          if (c.type !== secondaryType) return true;
          const dx = c.x - cx;
          const dy = c.y - cy;
          return dx * dx + dy * dy > clusterRSq;
        });
      }
    }
  }

  /**
   * Attempts to spawn a Chromatic Resonance Zone respecting max active count & min spacing.
   */
  spawnResonanceZone(type, x, y, duration = SIM_CONFIG.zoneDuration, forceReplace = false) {
    const cfg = RESONANCE_ZONES[type];
    if (!cfg) return false;

    const minSpacingSq = SIM_CONFIG.zoneMinSpacing * SIM_CONFIG.zoneMinSpacing;
    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i];
      const dx = z.x - x;
      const dy = z.y - y;
      if (dx * dx + dy * dy < minSpacingSq) {
        if (z.type === type) {
          // Refresh existing same-color zone subtly rather than stacking
          z.life = Math.min(z.maxLife, Math.max(z.life, duration * 0.85));
        }
        return false;
      }
    }

    if (this.zones.length >= SIM_CONFIG.zoneMaxActive) {
      if (!forceReplace) return false;
      // Drop the zone with the least remaining life
      let oldestIdx = 0;
      for (let i = 1; i < this.zones.length; i++) {
        if (this.zones[i].life < this.zones[oldestIdx].life) oldestIdx = i;
      }
      this.zones.splice(oldestIdx, 1);
    }

    const zone = {
      id: this.nextZoneId++,
      type,
      color: cfg.color,
      x,
      y,
      radius: cfg.radius || SIM_CONFIG.zoneRadius,
      life: duration,
      maxLife: duration,
      dominantFaction: null,
      siphonTimer: 0,
      deflectCounter: 0,
    };
    this.zones.push(zone);
    this.stats.zonesSpawned += 1;

    this.emit({
      type: 'zone_spawn',
      zoneId: zone.id,
      zoneType: type,
      color: zone.color,
      label: cfg.shortLabel,
      x: zone.x,
      y: zone.y,
      radius: zone.radius,
      duration,
    });
    return true;
  }

  /**
   * Checks whether `faction` can currently upgrade `towerId`.
   */
  canUpgradeTower(faction, towerId) {
    if (this.status !== 'playing') return false;
    if (!faction || faction === 'neutral') return false;
    const tower = this.towersById.get(towerId);
    if (!tower || tower.owner !== faction) return false;
    if (tower.tier >= SIM_CONFIG.maxTier || tower.upgradeCost == null) return false;

    // Count live orbiting defenders directly to guarantee reserve invariant
    let liveGarrison = 0;
    for (let i = 0; i < this.troops.length; i++) {
      const tr = this.troops[i];
      if (tr.alive && tr.state === 'orbiting' && tr.towerId === tower.id && tr.owner === faction) {
        liveGarrison += 1;
      }
    }
    return liveGarrison >= tower.upgradeCost + SIM_CONFIG.upgradeMinReserve;
  }

  /**
   * Spends orbiting garrison troops to upgrade a friendly tower to the next Tier (1->2->3).
   */
  upgradeTower(faction, towerId) {
    if (!this.canUpgradeTower(faction, towerId)) return false;
    if (this.remoteCommandHandler && faction === this.playerFaction) {
      this.remoteCommandHandler({ type: 'upgrade', towerId });
      return true;
    }
    const tower = this.towersById.get(towerId);
    const cost = tower.upgradeCost;

    // Collect live orbiting defenders of this tower
    const garrisonTroops = [];
    for (let i = 0; i < this.troops.length; i++) {
      const tr = this.troops[i];
      if (tr.alive && tr.state === 'orbiting' && tr.towerId === tower.id && tr.owner === faction) {
        garrisonTroops.push(tr);
      }
    }
    if (garrisonTroops.length < cost + SIM_CONFIG.upgradeMinReserve) return false;

    for (let i = 0; i < cost; i++) {
      garrisonTroops[i].alive = false;
    }

    tower.tier += 1;
    this._applyTowerTierStats(tower);
    tower.upgradeFlash = 1.0;
    tower.hitRecoil = 0.55;

    this.stats.totalUpgrades += 1;
    if (faction === this.playerFaction) {
      this.stats.upgradesByPlayer += 1;
    }

    this.addMomentum(faction, SIM_CONFIG.momentumUpgrade);
    this._recountGarrisons();

    this.emit({
      type: 'upgrade',
      towerId: tower.id,
      faction,
      archetype: tower.archetype,
      tier: tower.tier,
      cost,
      x: tower.x,
      y: tower.y,
    });
    return true;
  }

  /**
   * Sets or clears a persistent Supply / Rally line from `sourceId` to `targetId`.
   */
  setRally(faction, sourceId, targetId) {
    if (this.status !== 'playing') return false;
    const source = this.towersById.get(sourceId);
    if (!source || source.owner !== faction) return false;

    if (this.remoteCommandHandler && faction === this.playerFaction) {
      const normalizedTarget = targetId == null || targetId === sourceId ? null : targetId;
      this.remoteCommandHandler({ type: 'rally', sourceId, targetId: normalizedTarget });
      return true;
    }

    if (targetId == null || targetId === sourceId) {
      const hadRally = source.rallyTargetId != null;
      source.rallyTargetId = null;
      source.rallyTimer = 0;
      if (hadRally) {
        this.emit({
          type: 'rally_set',
          faction,
          sourceId: source.id,
          targetId: null,
          sourceX: source.x,
          sourceY: source.y,
        });
      }
      return true;
    }

    const target = this.towersById.get(targetId);
    if (!target) return false;

    source.rallyTargetId = target.id;
    source.rallyTimer = 0;

    this.emit({
      type: 'rally_set',
      faction,
      sourceId: source.id,
      targetId: target.id,
      sourceX: source.x,
      sourceY: source.y,
      targetX: target.x,
      targetY: target.y,
    });
    return true;
  }

  /**
   * Clears all persistent Supply / Rally lines belonging to `faction`.
   */
  clearAllRallies(faction) {
    if (this.remoteCommandHandler && faction === this.playerFaction) {
      this.remoteCommandHandler({ type: 'clear_rallies' });
      return;
    }
    for (let i = 0; i < this.towers.length; i++) {
      const t = this.towers[i];
      if (t.owner === faction && t.rallyTargetId != null) {
        t.rallyTargetId = null;
        t.rallyTimer = 0;
      }
    }
  }

  /**
   * Dispatches `sendFraction` of orbiting garrison from each source tower owned by `faction`
   * toward `targetTowerId`. Returns total number of troops dispatched.
   */
  dispatchWave(
    faction,
    sourceTowerIds,
    targetTowerId,
    sendFraction = SIM_CONFIG.sendFraction,
    options = {}
  ) {
    if (this.status !== 'playing') return 0;
    const target = this.towersById.get(targetTowerId);
    if (!target) return 0;

    const frac = Math.max(0.05, Math.min(1.0, Number(sendFraction) || SIM_CONFIG.sendFraction));
    const minReserve = Math.max(0, Number(options.minReserve) || 0);
    const isRally = Boolean(options.isRally);

    let totalLaunched = 0;
    const uniqueSources = [...new Set(sourceTowerIds)];

    if (this.remoteCommandHandler && faction === this.playerFaction) {
      const validIds = [];
      let estimated = 0;
      for (let s = 0; s < uniqueSources.length; s++) {
        const srcId = uniqueSources[s];
        if (srcId === targetTowerId) continue;
        const source = this.towersById.get(srcId);
        if (!source || source.owner !== faction || source.garrison <= minReserve) continue;
        validIds.push(srcId);
        const rawCount =
          frac >= 0.999 ? source.garrison : Math.max(1, Math.floor(source.garrison * frac));
        estimated += Math.min(rawCount, source.garrison - minReserve);
      }
      if (validIds.length > 0 && estimated > 0) {
        this.remoteCommandHandler({
          type: 'launch',
          sourceIds: validIds,
          targetId: targetTowerId,
          fraction: frac,
        });
      }
      return estimated;
    }

    for (let s = 0; s < uniqueSources.length; s++) {
      const srcId = uniqueSources[s];
      if (srcId === targetTowerId) continue;
      const source = this.towersById.get(srcId);
      if (!source || source.owner !== faction) continue;

      const garrisonTroops = [];
      for (let i = 0; i < this.troops.length; i++) {
        const tr = this.troops[i];
        if (tr.alive && tr.state === 'orbiting' && tr.towerId === srcId && tr.owner === faction) {
          garrisonTroops.push(tr);
        }
      }
      if (garrisonTroops.length <= minReserve) continue;

      const rawCount =
        frac >= 0.999 ? garrisonTroops.length : Math.max(1, Math.floor(garrisonTroops.length * frac));
      const maxAllowed = garrisonTroops.length - minReserve;
      const sendCount = Math.min(rawCount, maxAllowed);
      if (sendCount <= 0) continue;

      // Launch troops closest to the target first for snappy feel
      garrisonTroops.sort((a, b) => {
        const da = (a.x - target.x) ** 2 + (a.y - target.y) ** 2;
        const db = (b.x - target.x) ** 2 + (b.y - target.y) ** 2;
        return da - db;
      });

      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const dist = Math.hypot(dx, dy) || 1;
      const perpX = -dy / dist;
      const perpY = dx / dist;

      const launchSpeedMult =
        source.archetype === 'prism' ? TOWER_ARCHETYPES.prism.launchSpeedMult : 1.0;

      for (let i = 0; i < sendCount; i++) {
        const tr = garrisonTroops[i];
        tr.state = 'transit';
        tr.towerId = null;
        tr.targetTowerId = target.id;
        tr.speedBoost = launchSpeedMult;
        const lateral = (this.rng() - 0.5) * 2 * SIM_CONFIG.transitSpread;
        tr.spreadX = perpX * lateral;
        tr.spreadY = perpY * lateral;
      }

      source.hitRecoil = Math.min(1, source.hitRecoil + 0.30);

      totalLaunched += sendCount;
      this.emit({
        type: 'launch',
        faction,
        sourceId: source.id,
        targetId: target.id,
        sourceX: source.x,
        sourceY: source.y,
        targetX: target.x,
        targetY: target.y,
        count: sendCount,
        sendFraction: frac,
        chainLength: uniqueSources.length,
        isRally,
        fromPrism: source.archetype === 'prism',
      });
    }

    if (totalLaunched > 0 && faction === this.playerFaction && !isRally) {
      this.stats.wavesSentByPlayer += 1;
    }

    this._recountGarrisons();
    return totalLaunched;
  }

  /**
   * Advances simulation by one fixed step (default 1/60s).
   */
  step(dt = SIM_CONFIG.fixedDt) {
    if (this.status !== 'playing') return;

    this.elapsed += dt;

    // 1. Momentum & Prism Overdrive decay/cooldowns
    this._stepMomentum(dt);

    // 2. AI tactical thinking
    if (!this.disableAi && this.ai) {
      this.ai.step(this, dt);
    }

    // 3. Persistent Supply / Rally auto-dispatch
    this._stepRallies(dt);

    // 4. Rebuild spatial hash grid for fast O(N) separation
    this.spatialHash.clear();
    for (let i = 0; i < this.troops.length; i++) {
      const tr = this.troops[i];
      if (tr.alive) this.spatialHash.insert(tr);
    }

    // 5. Troop steering, visibility-graph obstacle routing, capture-zone convergence & zone speeds
    stepSteering(this, this.spatialHash, dt);

    // 6. Rebuild spatial hash after movement & resolve 1-for-1 troop combat
    this.spatialHash.clear();
    for (let i = 0; i < this.troops.length; i++) {
      const tr = this.troops[i];
      if (tr.alive) this.spatialHash.insert(tr);
    }
    resolveTroopCombat(this, this.spatialHash);

    // 7. Prism Chromatic Beam turrets
    this._stepPrismBeams(dt);

    // 8. Resolve tower arrivals, core siege hits, and 3-way capture logic
    this._resolveTowerArrivalsAndCaptures(dt);

    // 9. Compact dead troops
    let writeIdx = 0;
    for (let i = 0; i < this.troops.length; i++) {
      if (this.troops[i].alive) {
        this.troops[writeIdx++] = this.troops[i];
      }
    }
    this.troops.length = writeIdx;

    // 10. Step active Chromatic Resonance Zones (decay + Purple siphon)
    this._stepZones(dt);

    // 11. Recount garrisons & run archetype/tier/Green/Overdrive auto-spawning
    this._recountGarrisons();
    this._stepTowerSpawning(dt);
    this._syncTowerUpgradeFlags();

    // 12. Check eliminations & victory/defeat
    this._checkEndConditions();
  }

  _stepMomentum(dt) {
    for (let i = 0; i < FACTIONS.length; i++) {
      const fac = FACTIONS[i];
      const m = this.momentum[fac];
      if (m.overdriveLeft > 0) {
        m.overdriveLeft = Math.max(0, m.overdriveLeft - dt);
        m.value = (m.overdriveLeft / SIM_CONFIG.overdriveDuration) * SIM_CONFIG.momentumMax;
        if (m.overdriveLeft === 0) {
          m.cooldownLeft = SIM_CONFIG.overdriveCooldown;
          m.value = 0;
          this.emit({ type: 'overdrive_end', faction: fac });
        }
      } else if (m.cooldownLeft > 0) {
        m.cooldownLeft = Math.max(0, m.cooldownLeft - dt);
      } else if (m.value > 0 && this.elapsed - m.lastGainAt >= SIM_CONFIG.momentumDecayDelay) {
        m.value = Math.max(0, m.value - SIM_CONFIG.momentumDecayRate * dt);
      }
    }
  }

  _stepRallies(dt) {
    for (let i = 0; i < this.towers.length; i++) {
      const tower = this.towers[i];
      if (tower.owner === 'neutral' || tower.rallyTargetId == null) {
        tower.rallyTimer = 0;
        continue;
      }
      if (tower.rallyTargetId === tower.id || !this.towersById.has(tower.rallyTargetId)) {
        tower.rallyTargetId = null;
        tower.rallyTimer = 0;
        continue;
      }

      tower.rallyTimer += dt;
      if (tower.rallyTimer >= SIM_CONFIG.rallyInterval) {
        tower.rallyTimer -= SIM_CONFIG.rallyInterval;
        if (tower.garrison >= SIM_CONFIG.rallyMinGarrison) {
          this.dispatchWave(
            tower.owner,
            [tower.id],
            tower.rallyTargetId,
            SIM_CONFIG.rallySendFraction,
            { isRally: true, minReserve: SIM_CONFIG.rallyMinReserve }
          );
        }
      }
    }
  }

  _stepPrismBeams(dt) {
    // Decay existing beam visuals
    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= dt;
      if (this.beams[i].life <= 0) {
        this.beams.splice(i, 1);
      }
    }

    for (let i = 0; i < this.towers.length; i++) {
      const tower = this.towers[i];
      if (tower.archetype !== 'prism' || tower.owner === 'neutral') continue;

      if (tower.beamCooldownTimer > 0) {
        tower.beamCooldownTimer = Math.max(0, tower.beamCooldownTimer - dt);
      }
      if (tower.beamCooldownTimer > 0) continue;

      const tierCfg = getTowerTierConfig('prism', tower.tier);
      const rangeSq = tierCfg.beamRange * tierCfg.beamRange;

      let victim = null;
      let bestDistSq = rangeSq;
      for (let j = 0; j < this.troops.length; j++) {
        const tr = this.troops[j];
        if (!tr.alive || tr.state !== 'transit' || tr.owner === tower.owner) continue;
        const dx = tr.x - tower.x;
        const dy = tr.y - tower.y;
        const dSq = dx * dx + dy * dy;
        if (dSq <= bestDistSq) {
          bestDistSq = dSq;
          victim = tr;
        }
      }

      if (victim) {
        victim.alive = false;
        tower.beamCooldownTimer = tierCfg.beamCooldown;
        tower.hitRecoil = Math.min(1, tower.hitRecoil + 0.18);

        const color = COLORS[tower.owner] || COLORS.white;
        const mixColor = getMixColor(tower.owner, victim.owner);
        const secondaryType = getSecondaryId(tower.owner, victim.owner);

        this.beams.push({
          id: this.nextBeamId++,
          towerId: tower.id,
          owner: tower.owner,
          fromX: tower.x,
          fromY: tower.y,
          toX: victim.x,
          toY: victim.y,
          color,
          mixColor,
          life: SIM_CONFIG.beamDuration,
          maxLife: SIM_CONFIG.beamDuration,
        });

        if (victim.owner !== 'neutral') {
          this.addMomentum(tower.owner, SIM_CONFIG.momentumClashKill);
        }
        if (secondaryType) {
          this.recordPrimaryClash(victim.x, victim.y, secondaryType);
        }

        this.stats.beamsFired += 1;
        this.stats.clashes += 1;

        this.emit({
          type: 'beam',
          towerId: tower.id,
          owner: tower.owner,
          victimOwner: victim.owner,
          fromX: tower.x,
          fromY: tower.y,
          toX: victim.x,
          toY: victim.y,
          x: victim.x,
          y: victim.y,
          color,
          mixColor,
        });
      }
    }
  }

  _stepZones(dt) {
    // Prune stale clash history
    const cutoff = this.elapsed - SIM_CONFIG.zoneClashWindow;
    if (this._clashHistory.length > 0 && this._clashHistory[0].t < cutoff) {
      let firstValid = 0;
      while (firstValid < this._clashHistory.length && this._clashHistory[firstValid].t < cutoff) {
        firstValid++;
      }
      if (firstValid > 0) this._clashHistory.splice(0, firstValid);
    }

    const siphonInterval = RESONANCE_ZONES.purple.siphonInterval;

    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.life -= dt;
      if (z.life <= 0) {
        this.zones.splice(i, 1);
        continue;
      }

      if (z.type === 'purple') {
        const rSq = z.radius * z.radius;
        const counts = { red: 0, yellow: 0, blue: 0 };
        for (let j = 0; j < this.troops.length; j++) {
          const tr = this.troops[j];
          if (!tr.alive || tr.owner === 'neutral') continue;
          const dx = tr.x - z.x;
          const dy = tr.y - z.y;
          if (dx * dx + dy * dy <= rSq) {
            counts[tr.owner] += 1;
          }
        }

        let dom = null;
        let domCount = 0;
        let tied = false;
        for (let f = 0; f < FACTIONS.length; f++) {
          const fac = FACTIONS[f];
          if (counts[fac] > domCount) {
            domCount = counts[fac];
            dom = fac;
            tied = false;
          } else if (counts[fac] === domCount && domCount > 0) {
            tied = true;
          }
        }
        if (tied) {
          dom = counts[z.dominantFaction] === domCount ? z.dominantFaction : null;
        }
        z.dominantFaction = domCount > 0 ? dom : null;

        if (z.dominantFaction) {
          z.siphonTimer += dt;
          if (z.siphonTimer >= siphonInterval) {
            z.siphonTimer -= siphonInterval;
            // Siphon +1 bonus troop to nearest tower owned by dominantFaction
            let nearest = null;
            let nearestSq = Infinity;
            for (let t = 0; t < this.towers.length; t++) {
              const tw = this.towers[t];
              if (tw.owner !== z.dominantFaction) continue;
              const dx = tw.x - z.x;
              const dy = tw.y - z.y;
              const dSq = dx * dx + dy * dy;
              if (dSq < nearestSq) {
                nearestSq = dSq;
                nearest = tw;
              }
            }
            if (nearest) {
              this._spawnTroopAtTower(nearest);
              nearest.garrison += 1;
              this.emit({
                type: 'zone_siphon',
                zoneId: z.id,
                faction: z.dominantFaction,
                towerId: nearest.id,
                fromX: z.x,
                fromY: z.y,
                toX: nearest.x,
                toY: nearest.y,
                color: COLORS.purple,
              });
            }
          }
        } else {
          z.siphonTimer = 0;
        }
      }
    }
  }

  _recountGarrisons() {
    for (let i = 0; i < this.towers.length; i++) {
      this.towers[i].garrison = 0;
    }
    for (let i = 0; i < this.troops.length; i++) {
      const tr = this.troops[i];
      if (tr.alive && tr.state === 'orbiting' && tr.towerId != null) {
        const tower = this.towersById.get(tr.towerId);
        if (tower && tower.owner === tr.owner) {
          tower.garrison += 1;
        }
      }
    }
    this._syncTowerUpgradeFlags();
  }

  _resolveTowerArrivalsAndCaptures(dt) {
    const friendlyArriveR = SIM_CONFIG.orbitMaxRadius + 6;
    const friendlyArriveSq = friendlyArriveR * friendlyArriveR;
    const captureZoneSq = SIM_CONFIG.captureZoneRadius * SIM_CONFIG.captureZoneRadius;

    // 1. Index live orbiting defenders per tower (strictly enforcing tower.owner === tr.owner)
    const defendersByTower = new Map();
    for (let i = 0; i < this.troops.length; i++) {
      const tr = this.troops[i];
      if (tr.alive && tr.state === 'orbiting' && tr.towerId != null) {
        const tower = this.towersById.get(tr.towerId);
        if (!tower || tower.owner !== tr.owner) continue;
        let list = defendersByTower.get(tr.towerId);
        if (!list) {
          list = [];
          defendersByTower.set(tr.towerId, list);
        }
        list.push(tr);
      }
    }

    // 2. First resolve friendly reinforcements & opposing core siege hits
    const coreTouchers = new Map(); // towerId -> Array<troop>

    for (let i = 0; i < this.troops.length; i++) {
      const tr = this.troops[i];
      if (!tr.alive || tr.state !== 'transit' || tr.targetTowerId == null) continue;
      const target = this.towersById.get(tr.targetTowerId);
      if (!target) continue;

      const dx = tr.x - target.x;
      const dy = tr.y - target.y;
      const dSq = dx * dx + dy * dy;

      if (tr.owner === target.owner) {
        // Friendly reinforcement arrives smoothly into orbit (allowed to overflow softCap)
        if (dSq <= friendlyArriveSq) {
          const orbit = randomOrbitParams(this.rng, target.radius);
          tr.state = 'orbiting';
          tr.towerId = target.id;
          tr.targetTowerId = null;
          tr.speedBoost = 1.0;
          tr.orbitAngle = Math.atan2(dy, dx);
          tr.orbitRadius = orbit.orbitRadius;
          tr.orbitDir = orbit.orbitDir;
          tr.orbitSpeedScale = orbit.orbitSpeedScale;
        }
        continue;
      }

      const coreArriveR = target.radius + SIM_CONFIG.troopRadius + 5;
      const coreArriveSq = coreArriveR * coreArriveR;

      if (dSq <= coreArriveSq) {
        const defenders = defendersByTower.get(target.id);
        if (defenders && defenders.length > 0) {
          let defender = null;
          while (defenders.length > 0) {
            const candidate = defenders.pop();
            if (candidate.alive) {
              defender = candidate;
              break;
            }
          }
          if (defender) {
            target.defenseHitCounter += 1;
            const shieldInterval = getTowerShieldInterval(this, target);
            const shielded = target.defenseHitCounter % shieldInterval === 0;
            tr.alive = false;
            target.hitRecoil = Math.min(1, target.hitRecoil + 0.30);

            if (shielded) {
              defenders.push(defender);
              target.shieldFlash = 1.0;
              this.emit({
                type: 'shield',
                towerId: target.id,
                x: target.x,
                y: target.y,
                owner: target.owner,
              });
            } else {
              defender.alive = false;
              if (defender.owner !== 'neutral' && tr.owner !== 'neutral') {
                this.addMomentum(tr.owner, SIM_CONFIG.momentumClashKill);
              }
            }

            if (target.owner !== 'neutral' && tr.owner !== 'neutral') {
              this.addMomentum(target.owner, SIM_CONFIG.momentumClashKill);
            }

            const secondaryType = getSecondaryId(tr.owner, target.owner);
            if (secondaryType) {
              this.recordPrimaryClash(tr.x, tr.y, secondaryType);
            }

            this.stats.clashes += 1;
            this.emit({
              type: 'clash',
              x: tr.x,
              y: tr.y,
              colorA: tr.owner,
              colorB: target.owner,
              mixColor: getMixColor(tr.owner, target.owner),
              secondaryType,
              shielded,
              deflected: false,
            });
            continue;
          }
        }

        // Zero live defenders remain — candidate for capture!
        let touchers = coreTouchers.get(target.id);
        if (!touchers) {
          touchers = [];
          coreTouchers.set(target.id, touchers);
        }
        touchers.push(tr);
      }
    }

    // 3. Populate attackersInZone ONLY from troops still tr.alive AFTER core siege resolution
    //    (Fixes QA P1 dead-attacker poisoning bug!)
    const attackersInZone = new Map(); // towerId -> Map<faction, count>
    for (let i = 0; i < this.troops.length; i++) {
      const tr = this.troops[i];
      if (!tr.alive || tr.state !== 'transit' || tr.targetTowerId == null) continue;
      const target = this.towersById.get(tr.targetTowerId);
      if (!target || target.owner === tr.owner) continue;
      const dx = tr.x - target.x;
      const dy = tr.y - target.y;
      if (dx * dx + dy * dy <= captureZoneSq) {
        let facMap = attackersInZone.get(target.id);
        if (!facMap) {
          facMap = new Map();
          attackersInZone.set(target.id, facMap);
        }
        facMap.set(tr.owner, (facMap.get(tr.owner) || 0) + 1);
      }
    }

    // 4. Evaluate captures, flashes, recoil decay & color-blending rings per tower
    for (let i = 0; i < this.towers.length; i++) {
      const tower = this.towers[i];
      tower.shieldFlash = Math.max(0, tower.shieldFlash - dt * 3.4);
      tower.captureFlash = Math.max(0, tower.captureFlash - dt * 2.2);
      tower.upgradeFlash = Math.max(0, tower.upgradeFlash - dt * 2.0);
      tower.hitRecoil = Math.max(0, tower.hitRecoil - dt * 5.0);

      const defenders = defendersByTower.get(tower.id);
      const liveDefenders = defenders ? defenders.filter((d) => d.alive).length : 0;
      const zoneFactions = attackersInZone.get(tower.id);
      const touchers = coreTouchers.get(tower.id);

      // Visual color blending during siege
      if (zoneFactions && zoneFactions.size > 0) {
        let topFaction = null;
        let topCount = 0;
        for (const [fac, cnt] of zoneFactions.entries()) {
          if (cnt > topCount) {
            topCount = cnt;
            topFaction = fac;
          }
        }
        tower.contestColor = getMixColor(tower.owner, topFaction);
        const pressure = topCount / Math.max(1, liveDefenders + topCount);
        tower.contestAmount +=
          (Math.min(1, pressure * 1.15) - tower.contestAmount) * Math.min(1, dt * 8);
      } else {
        tower.contestAmount = Math.max(0, tower.contestAmount - dt * 3.2);
        if (tower.contestAmount === 0) tower.contestColor = null;
      }

      // Capture rule: 0 live defenders AND only ONE live attacking color inside capture zone
      if (liveDefenders === 0 && touchers && touchers.length > 0) {
        const distinctColors = new Set();
        if (zoneFactions) {
          for (const fac of zoneFactions.keys()) {
            distinctColors.add(fac);
          }
        }
        const liveTouchers = [];
        for (let k = 0; k < touchers.length; k++) {
          if (touchers[k].alive) {
            distinctColors.add(touchers[k].owner);
            liveTouchers.push(touchers[k]);
          }
        }

        if (distinctColors.size === 1 && liveTouchers.length > 0) {
          const newOwner = [...distinctColors][0];
          const oldOwner = tower.owner;

          tower.owner = newOwner;
          tower.tier = Math.max(1, tower.tier - 1); // Drops 1 tier on capture
          this._applyTowerTierStats(tower);

          tower.rallyTargetId = null; // Auto-clears outgoing rally on capture
          tower.rallyTimer = 0;
          tower.beamCooldownTimer = 0;
          tower.defenseHitCounter = 0;
          tower.spawnTimer = 0;
          tower.captureFlash = 1.0;
          tower.hitRecoil = 0.70;
          tower.contestAmount = 0;
          tower.contestColor = null;

          // Convert arriving troops of the capturing color into orbiting defenders
          for (let k = 0; k < liveTouchers.length; k++) {
            const tr = liveTouchers[k];
            if (!tr.alive || tr.owner !== newOwner) continue;
            const orbit = randomOrbitParams(this.rng, tower.radius);
            tr.state = 'orbiting';
            tr.towerId = tower.id;
            tr.targetTowerId = null;
            tr.speedBoost = 1.0;
            tr.orbitAngle = Math.atan2(tr.y - tower.y, tr.x - tower.x);
            tr.orbitRadius = orbit.orbitRadius;
            tr.orbitDir = orbit.orbitDir;
            tr.orbitSpeedScale = orbit.orbitSpeedScale;
          }

          this.stats.totalCaptures += 1;
          if (newOwner === this.playerFaction) {
            this.stats.capturesByPlayer += 1;
          }

          // Momentum reward (neutral +28, enemy +42, rapid capture streak <10s +15)
          if (newOwner !== 'neutral') {
            const m = this.momentum[newOwner];
            let gain =
              oldOwner === 'neutral'
                ? SIM_CONFIG.momentumNeutralCapture
                : SIM_CONFIG.momentumEnemyCapture;
            if (m && this.elapsed - m.lastCaptureAt < SIM_CONFIG.momentumStreakWindow) {
              gain += SIM_CONFIG.momentumStreakBonus;
            }
            if (m) m.lastCaptureAt = this.elapsed;
            this.addMomentum(newOwner, gain);
          }

          // Immediate Chromatic Resonance bloom (7.5s) on primary-vs-primary capture
          const captureSecondary = getSecondaryId(oldOwner, newOwner);
          if (captureSecondary) {
            this.spawnResonanceZone(
              captureSecondary,
              tower.x,
              tower.y,
              SIM_CONFIG.zoneCaptureDuration,
              true
            );
          }

          this.emit({
            type: 'capture',
            towerId: tower.id,
            x: tower.x,
            y: tower.y,
            oldOwner,
            newOwner,
            archetype: tower.archetype,
            tier: tower.tier,
            mixColor: getMixColor(oldOwner, newOwner),
          });
        }
      }
    }
  }

  _stepTowerSpawning(dt) {
    const greenMult = RESONANCE_ZONES.green.spawnRateMult; // 1.25
    const odMult = SIM_CONFIG.overdriveSpawnMult; // 1.40

    for (let i = 0; i < this.towers.length; i++) {
      const tower = this.towers[i];
      if (tower.owner === 'neutral') continue;
      if (tower.garrison >= tower.softCap) {
        tower.spawnTimer = 0;
        continue;
      }

      let rateMult = 1.0;
      if (this.momentum[tower.owner]?.overdriveLeft > 0) {
        rateMult *= odMult;
      }

      // Check overlapping Green ("Verdant Ward") Resonance Zone (+25% spawn speed)
      if (this.zones.length > 0) {
        for (let z = 0; z < this.zones.length; z++) {
          const zone = this.zones[z];
          if (zone.type !== 'green') continue;
          const dx = tower.x - zone.x;
          const dy = tower.y - zone.y;
          const reach = zone.radius + tower.radius * 0.5;
          if (dx * dx + dy * dy <= reach * reach) {
            rateMult *= greenMult;
            break;
          }
        }
      }

      tower.spawnTimer += dt * rateMult;
      while (tower.spawnTimer >= tower.spawnInterval && tower.garrison < tower.softCap) {
        tower.spawnTimer -= tower.spawnInterval;
        this._spawnTroopAtTower(tower);
        tower.garrison += 1;
      }
    }
  }

  getFactionSummary() {
    const summary = {
      red: { towers: 0, troops: 0 },
      yellow: { towers: 0, troops: 0 },
      blue: { towers: 0, troops: 0 },
      neutral: { towers: 0, troops: 0 },
    };
    for (let i = 0; i < this.towers.length; i++) {
      summary[this.towers[i].owner].towers += 1;
    }
    for (let i = 0; i < this.troops.length; i++) {
      if (this.troops[i].alive) {
        summary[this.troops[i].owner].troops += 1;
      }
    }
    return summary;
  }

  /**
   * Computes 0–3 star match rating on victory based on par time & difficulty.
   */
  computeStars() {
    if (this.status !== 'victory') return 0;
    const par = this.mapDef?.parTimeSec || 160;
    if (this.difficultyId === 'hard' || this.elapsed <= par * 0.72) {
      return 3;
    }
    if (this.elapsed <= par) {
      return 2;
    }
    return 1;
  }

  _checkEndConditions() {
    if (this.suppressEndConditions) return;
    const summary = this.getFactionSummary();
    const aliveFactions = [];

    for (let i = 0; i < FACTIONS.length; i++) {
      const fac = FACTIONS[i];
      const info = summary[fac];
      const isAlive = info.towers > 0 || info.troops > 0;
      if (isAlive) {
        aliveFactions.push(fac);
      } else if (!this.eliminatedFactions.has(fac)) {
        this.eliminatedFactions.add(fac);
        this.emit({ type: 'eliminated', faction: fac });
      }
    }

    const playerAlive = aliveFactions.includes(this.playerFaction);
    const aliveEnemies = aliveFactions.filter((f) => f !== this.playerFaction);

    if (this.aiControlsPlayer || this.isMultiplayer) {
      // In attract mode & online multiplayer, play through until <= 1 faction remains
      if (aliveFactions.length <= 1) {
        this.winnerFaction = aliveFactions.length === 1 ? aliveFactions[0] : null;
        this.status = this.winnerFaction === this.playerFaction ? 'victory' : 'defeat';
        this.emit({
          type: 'game_over',
          status: this.status,
          winner: this.winnerFaction,
          stars: this.status === 'victory' ? this.computeStars() : 0,
        });
      }
      return;
    }

    if (!playerAlive) {
      this.status = 'defeat';
      this.winnerFaction = aliveFactions.length === 1 ? aliveFactions[0] : null;
      this.emit({
        type: 'game_over',
        status: 'defeat',
        winner: this.winnerFaction,
        stars: 0,
      });
    } else if (aliveEnemies.length === 0) {
      this.status = 'victory';
      this.winnerFaction = this.playerFaction;
      this.emit({
        type: 'game_over',
        status: 'victory',
        winner: this.playerFaction,
        stars: this.computeStars(),
      });
    }
  }

  /**
   * Hands a disconnected human player's faction over to AI mid-match on the Host.
   */
  handOverFactionToAi(faction) {
    if (!FACTIONS.includes(faction)) return false;
    this.humanFactions.delete(faction);
    if (!this.ai) {
      this.cpuPersonalities[faction] = 'balanced';
      this.ai = new AIController(this.difficultyId, { [faction]: 'balanced' }, this.rng);
    } else {
      this.cpuPersonalities[faction] = 'balanced';
      this.ai.addFaction(faction, 'balanced');
    }
    return true;
  }

  /**
   * Converts a Guest's synchronized GameSim into a live local match vs CPU
   * if the Host disconnects mid-match and the Guest chooses to continue playing.
   */
  convertToLocalVsAi() {
    this.remoteCommandHandler = null;
    this.isMultiplayer = false;
    this.disableAi = false;
    this.suppressEndConditions = false;
    this.humanFactions = new Set([this.playerFaction]);

    const cpuPool = this.activeFactions.filter(
      (f) => f !== this.playerFaction && !this.eliminatedFactions.has(f)
    );
    this.cpuPersonalities = assignCpuPersonalities(cpuPool, this.rng);
    this.ai =
      cpuPool.length > 0
        ? new AIController(this.difficultyId, this.cpuPersonalities, this.rng)
        : null;
    this._recountGarrisons();
  }

  /**
   * Produces a compact JSON-friendly authoritative snapshot for ~20 Hz streaming
   * from Host to Guests.
   */
  exportSnapshot(events = []) {
    const fCode = (f) => (f === 'red' ? 0 : f === 'yellow' ? 1 : f === 'blue' ? 2 : 3);
    const zCode = (t) => (t === 'orange' ? 0 : t === 'green' ? 1 : 2);
    const r1 = (n) => Math.round(n * 10) / 10;
    const r2 = (n) => Math.round(n * 100) / 100;

    const tw = [];
    for (let i = 0; i < this.towers.length; i++) {
      const t = this.towers[i];
      tw.push([
        t.id,
        fCode(t.owner),
        t.tier,
        t.garrison,
        t.rallyTargetId == null ? -1 : t.rallyTargetId,
        r2(t.shieldFlash),
        r2(t.captureFlash),
        r2(t.upgradeFlash),
        r2(t.hitRecoil),
        t.contestColor ? fCode(t.contestColor) : -1,
        r2(t.contestAmount || 0),
        t.canUpgrade ? 1 : 0,
      ]);
    }

    const tr = [];
    for (let i = 0; i < this.troops.length; i++) {
      const u = this.troops[i];
      if (!u.alive) continue;
      tr.push([
        u.id,
        fCode(u.owner),
        r1(u.x),
        r1(u.y),
        r1(u.vx),
        r1(u.vy),
        u.state === 'orbiting' ? 0 : 1,
        u.state === 'orbiting' ? (u.towerId ?? -1) : (u.targetTowerId ?? -1),
      ]);
    }

    const zn = [];
    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i];
      zn.push([
        z.id,
        zCode(z.type),
        r1(z.x),
        r1(z.y),
        Math.round(z.radius),
        r2(z.life),
        r2(z.maxLife),
        z.dominantFaction ? fCode(z.dominantFaction) : -1,
      ]);
    }

    const bm = [];
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      bm.push([
        b.id,
        fCode(b.owner),
        r1(b.x1),
        r1(b.y1),
        r1(b.x2),
        r1(b.y2),
        r2(b.life),
        r2(b.maxLife),
      ]);
    }

    const mo = [
      r1(this.momentum.red?.value || 0),
      r2(this.momentum.red?.overdriveLeft || 0),
      r1(this.momentum.yellow?.value || 0),
      r2(this.momentum.yellow?.overdriveLeft || 0),
      r1(this.momentum.blue?.value || 0),
      r2(this.momentum.blue?.overdriveLeft || 0),
    ];

    const elim = [];
    for (const f of this.eliminatedFactions) {
      elim.push(fCode(f));
    }

    return {
      el: r2(this.elapsed),
      st: this.status === 'playing' ? 0 : 1,
      wn: this.winnerFaction ? fCode(this.winnerFaction) : -1,
      elims: elim,
      tw,
      tr,
      zn,
      bm,
      mo,
      ev: events,
    };
  }

  /**
   * Applies an authoritative Host snapshot onto a Guest's local GameSim instance,
   * preserving smooth interpolation targets for troops between 20 Hz updates.
   */
  applySnapshot(snap) {
    if (!snap || typeof snap !== 'object') return [];
    const decodeFac = (c) => (c === 0 ? 'red' : c === 1 ? 'yellow' : c === 2 ? 'blue' : 'neutral');
    const decodeZone = (c) => (c === 0 ? 'orange' : c === 1 ? 'green' : 'purple');

    this.elapsed = Number(snap.el) || this.elapsed;

    if (Array.isArray(snap.elims)) {
      this.eliminatedFactions.clear();
      for (let i = 0; i < snap.elims.length; i++) {
        const f = decodeFac(snap.elims[i]);
        if (f !== 'neutral') this.eliminatedFactions.add(f);
      }
    }

    if (Array.isArray(snap.tw)) {
      for (let i = 0; i < snap.tw.length; i++) {
        const row = snap.tw[i];
        const tower = this.towersById.get(row[0]);
        if (!tower) continue;
        tower.owner = decodeFac(row[1]);
        const nextTier = row[2] || 1;
        if (tower.tier !== nextTier) {
          tower.tier = nextTier;
          this._applyTowerTierStats(tower);
        }
        tower.garrison = row[3] || 0;
        tower.rallyTargetId = row[4] >= 0 ? row[4] : null;
        tower.shieldFlash = row[5] || 0;
        tower.captureFlash = row[6] || 0;
        tower.upgradeFlash = row[7] || 0;
        tower.hitRecoil = row[8] || 0;
        tower.contestColor = row[9] >= 0 ? decodeFac(row[9]) : null;
        tower.contestAmount = row[10] || 0;
        tower.canUpgrade = Boolean(row[11]);
      }
    }

    // Reconcile live troops with smooth visual interpolation targets
    const prevById = new Map();
    for (let i = 0; i < this.troops.length; i++) {
      prevById.set(this.troops[i].id, this.troops[i]);
    }
    const nextTroops = [];
    if (Array.isArray(snap.tr)) {
      for (let i = 0; i < snap.tr.length; i++) {
        const row = snap.tr[i];
        const id = row[0];
        const owner = decodeFac(row[1]);
        const tx = row[2];
        const ty = row[3];
        const vx = row[4];
        const vy = row[5];
        const state = row[6] === 0 ? 'orbiting' : 'transit';
        const refId = row[7] >= 0 ? row[7] : null;
        const prev = prevById.get(id);
        if (prev) {
          prev.owner = owner;
          prev.vx = vx;
          prev.vy = vy;
          prev.state = state;
          prev.towerId = state === 'orbiting' ? refId : null;
          prev.targetTowerId = state === 'transit' ? refId : null;
          prev.alive = true;
          prev._netX = tx;
          prev._netY = ty;
          // Snap immediately if far (e.g. tab resumed), else smoothly converge in stepGuestVisuals
          if (Math.hypot(tx - prev.x, ty - prev.y) > 95) {
            prev.x = tx;
            prev.y = ty;
          }
          nextTroops.push(prev);
        } else {
          nextTroops.push({
            id,
            owner,
            x: tx,
            y: ty,
            _netX: tx,
            _netY: ty,
            vx,
            vy,
            state,
            towerId: state === 'orbiting' ? refId : null,
            targetTowerId: state === 'transit' ? refId : null,
            alive: true,
            radius: SIM_CONFIG.troopRadius,
            orbitRadius: 46,
            orbitAngle: 0,
            orbitSpeed: 1.5,
            orbitDir: 1,
            launchSpeedMult: 1.0,
            waypoints: null,
            waypointIdx: 0,
          });
        }
      }
    }
    this.troops = nextTroops;

    if (Array.isArray(snap.zn)) {
      this.zones = snap.zn.map((row) => {
        const type = decodeZone(row[1]);
        return {
          id: row[0],
          type,
          color: RESONANCE_ZONES[type]?.color || '#ffffff',
          x: row[2],
          y: row[3],
          radius: row[4],
          life: row[5],
          maxLife: row[6],
          dominantFaction: row[7] >= 0 ? decodeFac(row[7]) : null,
        };
      });
    }

    if (Array.isArray(snap.bm)) {
      this.beams = snap.bm.map((row) => ({
        id: row[0],
        owner: decodeFac(row[1]),
        x1: row[2],
        y1: row[3],
        x2: row[4],
        y2: row[5],
        life: row[6],
        maxLife: row[7],
      }));
    }

    if (Array.isArray(snap.mo) && snap.mo.length >= 6) {
      this.momentum.red.value = snap.mo[0];
      this.momentum.red.overdriveLeft = snap.mo[1];
      this.momentum.yellow.value = snap.mo[2];
      this.momentum.yellow.overdriveLeft = snap.mo[3];
      this.momentum.blue.value = snap.mo[4];
      this.momentum.blue.overdriveLeft = snap.mo[5];
    }

    const events = Array.isArray(snap.ev) ? snap.ev.map((e) => ({ ...e })) : [];
    if (snap.st === 1 && this.status === 'playing') {
      this.winnerFaction = snap.wn >= 0 ? decodeFac(snap.wn) : null;
      this.status = this.winnerFaction === this.playerFaction ? 'victory' : 'defeat';
      let foundGameOver = false;
      for (let i = 0; i < events.length; i++) {
        if (events[i].type === 'game_over') {
          events[i].status = this.status;
          events[i].winner = this.winnerFaction;
          foundGameOver = true;
        }
      }
      if (!foundGameOver) {
        events.push({
          type: 'game_over',
          status: this.status,
          winner: this.winnerFaction,
          stars: 0,
        });
      }
    }

    return events;
  }

  /**
   * Smoothly dead-reckons & interpolates troop positions and decays visual timers
   * on Guest clients at 60fps between 20 Hz authoritative Host snapshots.
   */
  stepGuestVisuals(dt) {
    const safeDt = Math.min(0.05, Math.max(0, dt || 0));
    const blend = Math.min(1, safeDt * 18);

    for (let i = 0; i < this.troops.length; i++) {
      const u = this.troops[i];
      if (!u.alive) continue;
      if (typeof u._netX === 'number' && typeof u._netY === 'number') {
        u._netX += u.vx * safeDt;
        u._netY += u.vy * safeDt;
        u.x += (u._netX - u.x) * blend;
        u.y += (u._netY - u.y) * blend;
      } else {
        u.x += u.vx * safeDt;
        u.y += u.vy * safeDt;
      }
    }

    for (let i = 0; i < this.towers.length; i++) {
      const t = this.towers[i];
      if (t.shieldFlash > 0) t.shieldFlash = Math.max(0, t.shieldFlash - safeDt * 2.5);
      if (t.captureFlash > 0) t.captureFlash = Math.max(0, t.captureFlash - safeDt * 1.9);
      if (t.upgradeFlash > 0) t.upgradeFlash = Math.max(0, t.upgradeFlash - safeDt * 1.6);
      if (t.hitRecoil > 0) t.hitRecoil = Math.max(0, t.hitRecoil - safeDt * 4.5);
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= safeDt;
      if (this.beams[i].life <= 0) this.beams.splice(i, 1);
    }

    for (let i = this.zones.length - 1; i >= 0; i--) {
      this.zones[i].life = Math.max(0, this.zones[i].life - safeDt);
    }
  }
}
