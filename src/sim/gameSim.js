/**
 * Primal Color — Pure Headless Fixed-Timestep Game Simulation (60 Hz)
 *
 * Completely decoupled from Canvas/DOM/Audio so it can be unit-tested in Node.js
 * and ported directly to Godot or another engine if desired.
 */

import { FACTIONS, SIM_CONFIG, getMixColor } from '../config.js';
import { getMapById } from './maps.js';
import { SpatialHash, resolveTroopCombat } from './combat.js';
import { stepSteering, randomOrbitParams } from './steering.js';
import { AIController, assignCpuPersonalities } from './ai.js';

export class GameSim {
  constructor(options = {}) {
    this.rng = options.rng || Math.random;
    this.playerFaction = FACTIONS.includes(options.playerFaction)
      ? options.playerFaction
      : 'red';
    this.difficultyId = options.difficulty || 'normal';
    this.mapDef = getMapById(options.mapId || 'classic_hex');
    this.aiControlsPlayer = Boolean(options.aiControlsPlayer); // Useful for headless AI-vs-AI testing

    // Assign the two remaining primary colors to the two CPU slots
    const cpuFactions = FACTIONS.filter((f) => f !== this.playerFaction);
    this.slotFactions = [this.playerFaction, cpuFactions[0], cpuFactions[1]];
    this.cpuPersonalities = assignCpuPersonalities(
      this.aiControlsPlayer ? FACTIONS : cpuFactions,
      this.rng
    );

    this.ai = new AIController(this.difficultyId, this.cpuPersonalities, this.rng);
    this.spatialHash = new SpatialHash(SIM_CONFIG.spatialCellSize);

    this.nextTroopId = 1;
    this.elapsed = 0;
    this.status = 'playing'; // 'playing' | 'victory' | 'defeat'
    this.winnerFaction = null;
    this.eliminatedFactions = new Set();

    this.stats = {
      wavesSentByPlayer: 0,
      capturesByPlayer: 0,
      totalCaptures: 0,
      clashes: 0,
    };

    this.events = [];
    this.obstacles = this.mapDef.obstacles;
    this.towers = [];
    this.towersById = new Map();
    this.troops = [];

    this._initMap();
  }

  _initMap() {
    this.mapDef.towers.forEach((tDef, index) => {
      const owner = tDef.slot !== null ? this.slotFactions[tDef.slot] : 'neutral';
      const startCount =
        owner === 'neutral'
          ? SIM_CONFIG.startingNeutralTroops
          : SIM_CONFIG.startingPlayerTroops;

      const tower = {
        id: index,
        x: tDef.x,
        y: tDef.y,
        owner,
        garrison: 0,
        spawnTimer: 0,
        defenseHitCounter: 0,
        shieldFlash: 0,
        captureFlash: 0,
        contestColor: null,
        contestAmount: 0,
      };
      this.towers.push(tower);
      this.towersById.set(tower.id, tower);

      for (let i = 0; i < startCount; i++) {
        this._spawnTroopAtTower(tower);
      }
      tower.garrison = startCount;
    });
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

  _spawnTroopAtTower(tower) {
    const orbit = randomOrbitParams(this.rng);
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
      alive: true,
    };
    this.troops.push(troop);
    return troop;
  }

  /**
   * Dispatches 50% of orbiting garrison from each source tower owned by `faction`
   * toward `targetTowerId`. Returns total number of troops dispatched.
   */
  dispatchWave(faction, sourceTowerIds, targetTowerId) {
    if (this.status !== 'playing') return 0;
    const target = this.towersById.get(targetTowerId);
    if (!target) return 0;

    let totalLaunched = 0;
    const uniqueSources = [...new Set(sourceTowerIds)];

    for (let s = 0; s < uniqueSources.length; s++) {
      const srcId = uniqueSources[s];
      if (srcId === targetTowerId) continue;
      const source = this.towersById.get(srcId);
      if (!source || source.owner !== faction) continue;

      // Gather orbiting troops belonging to this source tower
      const garrisonTroops = [];
      for (let i = 0; i < this.troops.length; i++) {
        const tr = this.troops[i];
        if (tr.alive && tr.state === 'orbiting' && tr.towerId === srcId && tr.owner === faction) {
          garrisonTroops.push(tr);
        }
      }
      if (garrisonTroops.length === 0) continue;

      const sendCount = Math.max(1, Math.floor(garrisonTroops.length * SIM_CONFIG.sendFraction));

      // Prefer launching the troops already closest to the target direction so waves feel instant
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

      for (let i = 0; i < sendCount; i++) {
        const tr = garrisonTroops[i];
        tr.state = 'transit';
        tr.towerId = null;
        tr.targetTowerId = target.id;
        const lateral = (this.rng() - 0.5) * 2 * SIM_CONFIG.transitSpread;
        tr.spreadX = perpX * lateral;
        tr.spreadY = perpY * lateral;
      }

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
        chainLength: uniqueSources.length,
      });
    }

    if (totalLaunched > 0 && faction === this.playerFaction) {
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

    // 1. AI thinking
    this.ai.step(this, dt);

    // 2. Rebuild spatial hash grid for fast O(N) separation & combat
    this.spatialHash.clear();
    for (let i = 0; i < this.troops.length; i++) {
      const tr = this.troops[i];
      if (tr.alive) this.spatialHash.insert(tr);
    }

    // 3. Troop steering & movement
    stepSteering(this, this.spatialHash, dt);

    // 4. Rebuild spatial hash after movement & resolve 1-for-1 troop combat
    this.spatialHash.clear();
    for (let i = 0; i < this.troops.length; i++) {
      const tr = this.troops[i];
      if (tr.alive) this.spatialHash.insert(tr);
    }
    resolveTroopCombat(this, this.spatialHash);

    // 5. Resolve tower arrivals, core siege hits, and 3-way capture logic
    this._resolveTowerArrivalsAndCaptures(dt);

    // 6. Compact dead troops
    let writeIdx = 0;
    for (let i = 0; i < this.troops.length; i++) {
      if (this.troops[i].alive) {
        this.troops[writeIdx++] = this.troops[i];
      }
    }
    this.troops.length = writeIdx;

    // 7. Recount garrisons & run auto-spawning (soft cap 50, no neutral regen)
    this._recountGarrisons();
    this._stepTowerSpawning(dt);

    // 8. Check eliminations & victory/defeat
    this._checkEndConditions();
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
  }

  _resolveTowerArrivalsAndCaptures(dt) {
    const coreArriveR = SIM_CONFIG.towerRadius + SIM_CONFIG.troopRadius + 5;
    const coreArriveSq = coreArriveR * coreArriveR;
    const friendlyArriveR = SIM_CONFIG.orbitMaxRadius + 4;
    const friendlyArriveSq = friendlyArriveR * friendlyArriveR;
    const captureZoneSq = SIM_CONFIG.captureZoneRadius * SIM_CONFIG.captureZoneRadius;

    // Index live orbiting defenders per tower for direct core siege resolution
    const defendersByTower = new Map();
    for (let i = 0; i < this.troops.length; i++) {
      const tr = this.troops[i];
      if (tr.alive && tr.state === 'orbiting' && tr.towerId != null) {
        let list = defendersByTower.get(tr.towerId);
        if (!list) {
          list = [];
          defendersByTower.set(tr.towerId, list);
        }
        list.push(tr);
      }
    }

    // Track opposing attacking factions currently inside each tower's capture zone
    const attackersInZone = new Map(); // towerId -> Map<faction, count>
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
        // Friendly reinforcement arrives smoothly into orbit (allowed to overflow 50 cap)
        if (dSq <= friendlyArriveSq) {
          const orbit = randomOrbitParams(this.rng);
          tr.state = 'orbiting';
          tr.towerId = target.id;
          tr.targetTowerId = null;
          tr.orbitAngle = Math.atan2(dy, dx);
          tr.orbitRadius = orbit.orbitRadius;
          tr.orbitDir = orbit.orbitDir;
          tr.orbitSpeedScale = orbit.orbitSpeedScale;
        }
        continue;
      }

      // Opposing troop near target tower
      if (dSq <= captureZoneSq) {
        let facMap = attackersInZone.get(target.id);
        if (!facMap) {
          facMap = new Map();
          attackersInZone.set(target.id, facMap);
        }
        facMap.set(tr.owner, (facMap.get(tr.owner) || 0) + 1);
      }

      // Opposing troop reaches tower core
      if (dSq <= coreArriveSq) {
        const defenders = defendersByTower.get(target.id);
        if (defenders && defenders.length > 0) {
          // Consume one defender (popping closest/last) with deterministic 20% tower shield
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
            const shielded = target.defenseHitCounter % SIM_CONFIG.defenseShieldInterval === 0;
            tr.alive = false;
            if (shielded) {
              // Defender survives! Push back into defenders pool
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
            }

            this.stats.clashes += 1;
            this.emit({
              type: 'clash',
              x: tr.x,
              y: tr.y,
              colorA: tr.owner,
              colorB: target.owner,
              mixColor: getMixColor(tr.owner, target.owner),
              shielded,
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

    // Evaluate captures & live color-blending rings per tower
    for (let i = 0; i < this.towers.length; i++) {
      const tower = this.towers[i];
      tower.shieldFlash = Math.max(0, tower.shieldFlash - dt * 3.4);
      tower.captureFlash = Math.max(0, tower.captureFlash - dt * 2.2);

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
        tower.contestAmount += (Math.min(1, pressure * 1.15) - tower.contestAmount) * Math.min(1, dt * 8);
      } else {
        tower.contestAmount = Math.max(0, tower.contestAmount - dt * 3.2);
        if (tower.contestAmount === 0) tower.contestColor = null;
      }

      // Capture rule: 0 defenders left AND only ONE attacking color inside capture zone
      if (liveDefenders === 0 && touchers && touchers.length > 0) {
        const distinctColors = new Set();
        if (zoneFactions) {
          for (const fac of zoneFactions.keys()) {
            distinctColors.add(fac);
          }
        }
        for (let k = 0; k < touchers.length; k++) {
          if (touchers[k].alive) distinctColors.add(touchers[k].owner);
        }

        if (distinctColors.size === 1) {
          const newOwner = [...distinctColors][0];
          const oldOwner = tower.owner;
          tower.owner = newOwner;
          tower.defenseHitCounter = 0;
          tower.spawnTimer = 0;
          tower.captureFlash = 1.0;
          tower.contestAmount = 0;
          tower.contestColor = null;

          // Convert arriving troops of the capturing color into orbiting defenders
          for (let k = 0; k < touchers.length; k++) {
            const tr = touchers[k];
            if (!tr.alive || tr.owner !== newOwner) continue;
            const orbit = randomOrbitParams(this.rng);
            tr.state = 'orbiting';
            tr.towerId = tower.id;
            tr.targetTowerId = null;
            tr.orbitAngle = Math.atan2(tr.y - tower.y, tr.x - tower.x);
            tr.orbitRadius = orbit.orbitRadius;
            tr.orbitDir = orbit.orbitDir;
            tr.orbitSpeedScale = orbit.orbitSpeedScale;
          }

          this.stats.totalCaptures += 1;
          if (newOwner === this.playerFaction) {
            this.stats.capturesByPlayer += 1;
          }

          this.emit({
            type: 'capture',
            towerId: tower.id,
            x: tower.x,
            y: tower.y,
            oldOwner,
            newOwner,
            mixColor: getMixColor(oldOwner, newOwner),
          });
        }
      }
    }
  }

  _stepTowerSpawning(dt) {
    for (let i = 0; i < this.towers.length; i++) {
      const tower = this.towers[i];
      // Neutral towers NEVER regenerate
      if (tower.owner === 'neutral') continue;
      // Soft cap: auto-spawning pauses at 50 (reinforcements may overflow)
      if (tower.garrison >= SIM_CONFIG.softSpawnCap) {
        tower.spawnTimer = 0;
        continue;
      }

      tower.spawnTimer += dt;
      if (tower.spawnTimer >= SIM_CONFIG.spawnInterval) {
        tower.spawnTimer -= SIM_CONFIG.spawnInterval;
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

  _checkEndConditions() {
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

    if (!playerAlive) {
      this.status = 'defeat';
      this.winnerFaction = aliveFactions.length === 1 ? aliveFactions[0] : null;
      this.emit({ type: 'game_over', status: 'defeat', winner: this.winnerFaction });
    } else if (aliveEnemies.length === 0) {
      this.status = 'victory';
      this.winnerFaction = this.playerFaction;
      this.emit({ type: 'game_over', status: 'victory', winner: this.playerFaction });
    }
  }
}
