/**
 * Primal Color 2.0 — Central Configuration, Luminous RYB Palette & Balance Tables
 * Single source of truth shared by simulation, AI, renderer, input, and audio.
 */

export const APP_VERSION = '3.4';

export const FEEDBACK_CONFIG = {
  apiPath: '/api/feedback',
  workerApiUrl: 'https://primal-color.mickw18.workers.dev/api/feedback',
  githubRepo: 'MickeyWilliamson/PrimalColor',
  minMessageLength: 5,
  maxMessageLength: 1500,
};

export const MODE_LABELS = {
  '3way': { short: '1v1v1', full: '1v1v1', lobby: '1v1v1' },
  '1v1': { short: 'DUEL', full: '1v1 Duel', lobby: '1v1 DUEL' },
};

export const FACTIONS = ['red', 'yellow', 'blue'];

export const COLORS = {
  red: '#FF3347',
  yellow: '#FFD91A',
  blue: '#1A8CFF',
  neutral: '#6E788C',
  orange: '#FF8A00',
  green: '#22E57A',
  purple: '#C83DFF',
  black: '#05070E',
  white: '#FFFFFF',
  gray: '#6E788C',
  obstacleFill: '#1E2436',
  obstacleStroke: '#9EA8BD',
};

export const FACTION_COLORS = {
  red: {
    core: '#FF3347',
    hi: '#FF8A95',
    deep: '#9E0B22',
    glow: 'rgba(255,51,71,0.42)',
  },
  yellow: {
    core: '#FFD91A',
    hi: '#FFF5A8',
    deep: '#A67C00',
    glow: 'rgba(255,217,26,0.38)',
  },
  blue: {
    core: '#1A8CFF',
    hi: '#8FD1FF',
    deep: '#00429E',
    glow: 'rgba(26,140,255,0.42)',
  },
  neutral: {
    core: '#6E788C',
    hi: '#A6B1C7',
    deep: '#2B3140',
    glow: 'rgba(166,177,199,0.28)',
  },
  orange: {
    core: '#FF8A00',
    hi: '#FFB84D',
    deep: '#9E4B00',
    glow: 'rgba(255,138,0,0.42)',
  },
  green: {
    core: '#22E57A',
    hi: '#7DFFBA',
    deep: '#0B7A3E',
    glow: 'rgba(34,229,122,0.40)',
  },
  purple: {
    core: '#C83DFF',
    hi: '#E899FF',
    deep: '#6A0B9E',
    glow: 'rgba(200,61,255,0.42)',
  },
};

export const FACTION_LABELS = {
  red: 'Red',
  yellow: 'Yellow',
  blue: 'Blue',
  neutral: 'Neutral',
};

/**
 * Returns the RYB secondary color ID ('orange' | 'green' | 'purple') for two
 * distinct primary factions, or null if either is neutral or both match.
 */
export function getSecondaryId(factionA, factionB) {
  if (!factionA || !factionB || factionA === factionB) return null;
  if (factionA === 'neutral' || factionB === 'neutral') return null;
  const pair = factionA < factionB ? `${factionA}+${factionB}` : `${factionB}+${factionA}`;
  switch (pair) {
    case 'red+yellow':
      return 'orange';
    case 'blue+yellow':
      return 'green';
    case 'blue+red':
      return 'purple';
    default:
      return null;
  }
}

/**
 * Classic RYB color mixing lookup for combat clashes, capture blooms & beams.
 */
export function getMixColor(factionA, factionB) {
  if (factionA === factionB) return COLORS[factionA] || COLORS.white;
  const secondary = getSecondaryId(factionA, factionB);
  if (secondary) return COLORS[secondary];
  if (factionA === 'neutral') return COLORS[factionB] || COLORS.white;
  if (factionB === 'neutral') return COLORS[factionA] || COLORS.white;
  return COLORS.white;
}

/**
 * 3 Geometric Tower Archetypes × 3 Evolution Tiers (Rule of 3s).
 */
export const TOWER_ARCHETYPES = {
  forge: {
    id: 'forge',
    label: 'Forge',
    roleTag: 'BALANCED',
    shape: 'circle',
    radius: 38,
    launchSpeedMult: 1.0,
    tiers: [
      { tier: 1, spawnInterval: 1.20, softCap: 45, shieldInterval: 5, upgradeCost: 14 },
      { tier: 2, spawnInterval: 0.92, softCap: 65, shieldInterval: 5, upgradeCost: 24 },
      { tier: 3, spawnInterval: 0.70, softCap: 90, shieldInterval: 4, upgradeCost: null },
    ],
  },
  prism: {
    id: 'prism',
    label: 'Prism',
    roleTag: 'LASER · +18% SPD',
    shape: 'triangle',
    radius: 39,
    launchSpeedMult: 1.18,
    tiers: [
      {
        tier: 1,
        spawnInterval: 0.95,
        softCap: 35,
        shieldInterval: 8,
        beamRange: 170,
        beamCooldown: 1.85,
        upgradeCost: 14,
      },
      {
        tier: 2,
        spawnInterval: 0.74,
        softCap: 50,
        shieldInterval: 7,
        beamRange: 195,
        beamCooldown: 1.35,
        upgradeCost: 24,
      },
      {
        tier: 3,
        spawnInterval: 0.58,
        softCap: 68,
        shieldInterval: 6,
        beamRange: 220,
        beamCooldown: 0.95,
        upgradeCost: null,
      },
    ],
  },
  bastion: {
    id: 'bastion',
    label: 'Bastion',
    roleTag: 'BLOCKS 1/3 HITS · HIGH MAX',
    shape: 'square',
    radius: 40,
    launchSpeedMult: 1.0,
    tiers: [
      { tier: 1, spawnInterval: 1.55, softCap: 65, shieldInterval: 3, upgradeCost: 16 },
      { tier: 2, spawnInterval: 1.22, softCap: 95, shieldInterval: 3, upgradeCost: 26 },
      { tier: 3, spawnInterval: 0.96, softCap: 130, shieldInterval: 2, upgradeCost: null },
    ],
  },
};

export function getTowerTierConfig(archetypeId, tier = 1) {
  const arch = TOWER_ARCHETYPES[archetypeId] || TOWER_ARCHETYPES.forge;
  const idx = Math.max(0, Math.min(arch.tiers.length - 1, (tier || 1) - 1));
  return arch.tiers[idx];
}

/**
 * Secondary-Color Chromatic Resonance Zones spawned by sustained clashes or captures.
 */
export const RESONANCE_ZONES = {
  orange: {
    id: 'orange',
    label: 'Solar Surge',
    shortLabel: 'SOLAR SURGE',
    effectLabel: '+45% SPEED',
    color: COLORS.orange,
    speedMult: 1.45,
    radius: 120,
    duration: 9.0,
    captureDuration: 7.5,
  },
  green: {
    id: 'green',
    label: 'Verdant Ward',
    shortLabel: 'VERDANT WARD',
    effectLabel: 'SHIELD 1/3 · +25% SPAWN',
    color: COLORS.green,
    deflectInterval: 3,
    spawnRateMult: 1.25,
    radius: 120,
    duration: 9.0,
    captureDuration: 7.5,
  },
  purple: {
    id: 'purple',
    label: 'Void Vortex',
    shortLabel: 'VOID VORTEX',
    effectLabel: '-22% SLOW · +1 SIPHON',
    color: COLORS.purple,
    speedMult: 0.78,
    siphonInterval: 1.45,
    radius: 120,
    duration: 9.0,
    captureDuration: 7.5,
  },
};

export const SIM_CONFIG = {
  // Fixed-timestep simulation rate (Hz)
  fixedHz: 60,
  fixedDt: 1 / 60,

  // Logical widescreen 5:3 arena (fills desktop edge-to-edge; rotates 90 deg on portrait mobile)
  arenaWidth: 1600,
  arenaHeight: 960,
  arenaSize: 960, // Legacy short-axis reference
  safeMargin: 120,

  // Tower geometry & economy defaults
  towerRadius: 38,
  towerHitRadius: 58,
  dragSnapRadius: 84, // Generous magnetic lock radius for drag target acquisition
  captureZoneRadius: 64,
  startingPlayerTroops: 14,
  startingNeutralTroops: 10,
  spawnInterval: 1.20,
  softSpawnCap: 45,
  defenseShieldInterval: 5,

  // Upgrades
  maxTier: 3,
  upgradeMinReserve: 2, // Must retain at least 2 defenders after spending upgrade cost

  // Wave dispatch & send fractions
  sendFraction: 0.5,
  sendFractions: [0.5, 0.75, 1.0],

  // Persistent Supply / Rally lines
  rallySendFraction: 0.35,
  rallyInterval: 2.3,
  rallyMinGarrison: 10,
  rallyMinReserve: 5,
  rallyHoldTime: 0.55,

  // Chromatic Resonance Zone trigger thresholds
  zoneRadius: 120,
  zoneDuration: 9.0,
  zoneCaptureDuration: 7.5,
  zoneClashThreshold: 6,
  zoneClashClusterRadius: 115,
  zoneClashWindow: 3.5,
  zoneMaxActive: 4,
  zoneMinSpacing: 145,

  // Prism Beam visual lifetime
  beamDuration: 0.28,

  // Momentum & Prism Overdrive (identical across player & AI)
  momentumMax: 100,
  momentumNeutralCapture: 20,
  momentumEnemyCapture: 34,
  momentumStreakBonus: 15,
  momentumStreakWindow: 10.0,
  momentumUpgrade: 15,
  momentumClashKill: 0.5,
  momentumDecayDelay: 4.0,
  momentumDecayRate: 3.5,
  overdriveDuration: 6.5,
  overdriveCooldown: 9.0,
  overdriveSpawnMult: 1.28,
  overdriveSpeedMult: 1.22,

  // Troop geometry & movement
  troopRadius: 6,
  collisionDistance: 13.5,
  orbitMinRadius: 48,
  orbitMaxRadius: 70,
  orbitAngularSpeed: 0.62,
  transitSpeed: 154,
  defenderInterceptSpeed: 110,
  defenderAggroRadius: 88,
  separationRadius: 15,
  separationStrength: 130,
  transitSpread: 18,

  // Spatial hash grid cell size
  spatialCellSize: 24,
};

export const DIFFICULTY_PRESETS = {
  easy: {
    id: 'easy',
    label: 'Easy',
    openingGraceSec: 5.0,
    thinkInterval: 3.8,
    hesitationChance: 0.28,
    accountsForDefense: false,
    accountsForTransitSpawn: false,
    snipesDamagedNeutrals: false,
    reinforcesFriendly: false,
    usesUpgrades: true,
    upgradeChance: 0.12,
    usesRallies: true,
    rallyChance: 0.15,
    zoneAwareness: false,
    maxMultiTowers: 1,
    leaderFocusWeight: 0.38,
    underdogAvoidWeight: 0.32,
    noise: 0.46,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    openingGraceSec: 2.0,
    thinkInterval: 1.45,
    hesitationChance: 0.08,
    accountsForDefense: true,
    accountsForTransitSpawn: false,
    snipesDamagedNeutrals: true,
    reinforcesFriendly: true,
    usesUpgrades: true,
    upgradeChance: 0.52,
    usesRallies: true,
    rallyChance: 0.35,
    zoneAwareness: true,
    maxMultiTowers: 2,
    leaderFocusWeight: 0.42,
    underdogAvoidWeight: 0.22,
    noise: 0.16,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    openingGraceSec: 0.8,
    thinkInterval: 0.68,
    hesitationChance: 0.0,
    accountsForDefense: true,
    accountsForTransitSpawn: true,
    snipesDamagedNeutrals: true,
    reinforcesFriendly: true,
    usesUpgrades: true,
    upgradeChance: 0.85,
    usesRallies: true,
    rallyChance: 0.70,
    zoneAwareness: true,
    maxMultiTowers: 4,
    leaderFocusWeight: 0.55,
    underdogAvoidWeight: 0.12,
    noise: 0.04,
  },
};

export const AI_PERSONALITIES = {
  aggressive: {
    id: 'aggressive',
    label: 'Aggressive',
    reserveThreshold: 13,
    enemyBias: 1.35,
    neutralBias: 0.95,
    reinforceThreshold: 44,
    threatReactChance: 0.45,
    upgradeArchetypeBias: { prism: 1.45, forge: 1.0, bastion: 0.7 },
    targetArchetypeBias: { prism: 1.28, forge: 1.05, bastion: 0.88 },
  },
  defensive: {
    id: 'defensive',
    label: 'Defensive',
    reserveThreshold: 21,
    enemyBias: 0.85,
    neutralBias: 1.25,
    reinforceThreshold: 34,
    threatReactChance: 0.95,
    upgradeArchetypeBias: { bastion: 1.55, forge: 1.15, prism: 0.85 },
    targetArchetypeBias: { bastion: 1.25, forge: 1.05, prism: 1.0 },
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    reserveThreshold: 17,
    enemyBias: 1.10,
    neutralBias: 1.15,
    reinforceThreshold: 38,
    threatReactChance: 0.72,
    upgradeArchetypeBias: { forge: 1.2, prism: 1.15, bastion: 1.15 },
    targetArchetypeBias: { prism: 1.15, bastion: 1.1, forge: 1.05 },
  },
};
