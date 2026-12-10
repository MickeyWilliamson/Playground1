/**
 * Primal Color — Central Configuration & Palette
 * All gameplay tuning constants and Memphis RYB colors live here so balancing
 * or porting to another engine (e.g., Godot) is clean and deterministic.
 */

export const FACTIONS = ['red', 'yellow', 'blue'];

export const COLORS = {
  red: '#FF2D2D',
  yellow: '#FFE600',
  blue: '#007FFF',
  neutral: '#808080',
  orange: '#FF9500',
  green: '#32CD32',
  purple: '#CC00CC',
  black: '#000000',
  white: '#FFFFFF',
  gray: '#808080',
  obstacleFill: '#555555',
  obstacleStroke: '#FFFFFF',
};

export const FACTION_LABELS = {
  red: 'Red',
  yellow: 'Yellow',
  blue: 'Blue',
  neutral: 'Neutral',
};

/**
 * Classic RYB color mixing lookup for combat clashes & tower blending.
 */
export function getMixColor(factionA, factionB) {
  if (factionA === factionB) return COLORS[factionA] || COLORS.white;
  const pair = [factionA, factionB].sort().join('+');
  switch (pair) {
    case 'red+yellow':
      return COLORS.orange;
    case 'blue+yellow':
      return COLORS.green;
    case 'blue+red':
      return COLORS.purple;
    default:
      // Primary vs neutral
      if (factionA === 'neutral') return COLORS[factionB] || COLORS.white;
      if (factionB === 'neutral') return COLORS[factionA] || COLORS.white;
      return COLORS.white;
  }
}

export const SIM_CONFIG = {
  // Fixed-timestep simulation rate (Hz)
  fixedHz: 60,
  fixedDt: 1 / 60,

  // Logical square arena (1:1 aspect ratio, fits both desktop & mobile)
  arenaSize: 1000,
  safeMargin: 110,

  // Tower geometry & economy
  towerRadius: 38,
  towerHitRadius: 56, // Touch-friendly hit zone (towerRadius * ~1.47)
  captureZoneRadius: 62, // Tower radius + 24 for 3-way contest detection
  startingPlayerTroops: 12,
  startingNeutralTroops: 10,
  spawnInterval: 1.25, // Seconds per troop (0.8 troops/sec, identical across all factions & difficulties)
  softSpawnCap: 50, // Auto-spawn pauses at 50; friendly reinforcements can overflow
  defenseShieldInterval: 5, // Every 5th enemy hit on an orbiting defender is absorbed (+20% defense bonus)

  // Wave dispatch
  sendFraction: 0.5, // Instant 50% wave send per drag

  // Troop geometry & movement
  troopRadius: 6,
  collisionDistance: 13.5, // troopRadius * 2.25
  orbitMinRadius: 47,
  orbitMaxRadius: 68,
  orbitAngularSpeed: 0.62, // rad/sec gentle donut drift
  transitSpeed: 145, // logical units/sec
  defenderInterceptSpeed: 105, // Defenders shift slightly toward nearby attackers
  defenderAggroRadius: 88, // Distance from tower center at which defenders lean in to meet attackers
  separationRadius: 15,
  separationStrength: 130,
  transitSpread: 18, // Slight lateral formation spread on launch

  // Spatial hash grid cell size
  spatialCellSize: 22,
};

export const DIFFICULTY_PRESETS = {
  easy: {
    id: 'easy',
    label: 'Easy',
    thinkInterval: 2.2,
    accountsForDefense: false,
    accountsForTransitSpawn: false,
    snipesDamagedNeutrals: false,
    reinforcesFriendly: false,
    maxMultiTowers: 1,
    leaderFocusWeight: 0.0,
    noise: 0.35,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    thinkInterval: 1.2,
    accountsForDefense: true,
    accountsForTransitSpawn: false,
    snipesDamagedNeutrals: true,
    reinforcesFriendly: true,
    maxMultiTowers: 2,
    leaderFocusWeight: 0.25,
    noise: 0.12,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    thinkInterval: 0.65,
    accountsForDefense: true,
    accountsForTransitSpawn: true,
    snipesDamagedNeutrals: true,
    reinforcesFriendly: true,
    maxMultiTowers: 4,
    leaderFocusWeight: 0.5,
    noise: 0.03,
  },
};

export const AI_PERSONALITIES = {
  aggressive: {
    id: 'aggressive',
    label: 'Aggressive',
    reserveThreshold: 14,
    enemyBias: 1.35,
    neutralBias: 0.95,
    reinforceThreshold: 44,
    threatReactChance: 0.45,
  },
  defensive: {
    id: 'defensive',
    label: 'Defensive',
    reserveThreshold: 23,
    enemyBias: 0.85,
    neutralBias: 1.25,
    reinforceThreshold: 34,
    threatReactChance: 0.95,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    reserveThreshold: 18,
    enemyBias: 1.1,
    neutralBias: 1.15,
    reinforceThreshold: 40,
    threatReactChance: 0.7,
  },
};
