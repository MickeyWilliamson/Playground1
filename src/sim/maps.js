/**
 * Primal Color 2.3 — 6 Handcrafted Dual-Orientation Arenas (1600 × 960)
 *
 * Designed for pure rigid 90° camera rotation (zero tower relocation or distance distortion):
 *   - Desktop & Landscape Mobile (0°): Slot 0 (Player) on Left-Center advancing right;
 *     Rivals widely split across Top-Right & Bottom-Right.
 *   - Portrait Mobile (-90° rigid rotation): Slot 0 (Player) at Bottom-Center thumb zone
 *     advancing upward; Rivals widely split across Top-Left & Top-Right.
 *
 * Every map guarantees wide 3-faction base separation (>= 670 units), generous pairwise
 * tower spacing (>= 230 units), and snag-free obstacle navigation.
 */

import { SIM_CONFIG } from '../config.js';
import { buildNavGraph } from './steering.js';

const W = SIM_CONFIG.arenaWidth; // 1600
const H = SIM_CONFIG.arenaHeight; // 960

/**
 * Deterministic string-seeded PRNG (FNV-1a hash + Mulberry32).
 * Guarantees identical Daily Challenges and shared Challenge Link arenas across devices.
 */
export function createSeededRng(seedInput = '') {
  const str = String(seedInput || 'primal-color');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  let a = h || 0x9e3779b9;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRandomSeedCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function getTodayDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyChallengeConfig(dateKey = getTodayDateKey()) {
  const rng = createSeededRng(`primal-daily-v3-${dateKey}`);
  const [yy, mm, dd] = dateKey.split('-').map(Number);
  const utcDay = Date.UTC(yy || 2026, (mm || 1) - 1, dd || 1);
  const epoch = Date.UTC(2026, 11, 1); // Dec 1, 2026
  const dayNumber = Math.max(1, Math.floor((utcDay - epoch) / 86400000) + 1);
  const weekday = new Date(utcDay).getUTCDay(); // 0=Sun, 6=Sat

  // 2 days a week are 1v1 Duel challenges, 5 days are 3-Way FFA
  const mode = weekday === 2 || weekday === 5 ? '1v1' : '3way';
  const difficulty = weekday === 0 || weekday === 6 ? 'hard' : 'normal';

  // Mix handcrafted arenas + fresh procedural Random Arenas
  const pool = [...MAPS.map((m) => m.id), 'random', 'random'];
  const mapId = pool[Math.floor(rng() * pool.length)];
  const seed = `D${dateKey.replace(/-/g, '')}`;
  const labelMap = mapId === 'random' ? 'Daily Procedural Arena' : getMapById(mapId).name;

  return {
    dateKey,
    dayNumber,
    mode,
    difficulty,
    mapId,
    seed,
    title: `Daily #${dayNumber}`,
    mapLabel: labelMap,
  };
}

/**
 * Builds a capsule obstacle from (ax, ay) to (bx, by) with radius `radius`
 * and precomputed endcap waypoints safely outside obstacle + troop clearance.
 */
function makeCapsule(id, ax, ay, bx, by, radius = 15) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const wpOffset = radius + SIM_CONFIG.troopRadius + 28;
  return {
    id,
    ax: Math.round(ax),
    ay: Math.round(ay),
    bx: Math.round(bx),
    by: Math.round(by),
    radius,
    waypoints: [
      { x: Math.round(ax - ux * wpOffset), y: Math.round(ay - uy * wpOffset) },
      { x: Math.round(bx + ux * wpOffset), y: Math.round(by + uy * wpOffset) },
    ],
  };
}

export const MAPS = [
  {
    id: 'classic_triad',
    name: 'Classic Triad',
    subtitle: '9 Towers · Open Starter',
    difficultyTag: 'Starter',
    parTimeSec: 140,
    arenaWidth: W,
    arenaHeight: H,
    towers: [
      // 3 widely spaced primary starts (Rivals 700u apart, Player 1030u from both)
      { x: 210, y: 480, slot: 0, archetype: 'forge' },
      { x: 1180, y: 130, slot: 1, archetype: 'forge' },
      { x: 1180, y: 830, slot: 2, archetype: 'forge' },

      // 2 player-side natural expansion Forges
      { x: 470, y: 215, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 470, y: 745, slot: null, archetype: 'forge', startTroops: 10 },

      // 2 outer mid-flank Prisms
      { x: 840, y: 155, slot: null, archetype: 'prism', startTroops: 10 },
      { x: 840, y: 805, slot: null, archetype: 'prism', startTroops: 10 },

      // 1 central fortified Bastion
      { x: 760, y: 480, slot: null, archetype: 'bastion', startTroops: 14 },

      // 1 far-apex contested Forge between both rivals
      { x: 1410, y: 480, slot: null, archetype: 'forge', startTroops: 10 },
    ],
    obstacles: [],
  },

  {
    id: 'prism_nexus',
    name: 'Prism Nexus',
    subtitle: '11 Towers · Laser Core',
    difficultyTag: 'Dynamic',
    parTimeSec: 160,
    arenaWidth: W,
    arenaHeight: H,
    towers: [
      // 3 widely spaced primary starts (Rivals 680u apart)
      { x: 185, y: 480, slot: 0, archetype: 'forge' },
      { x: 1320, y: 140, slot: 1, archetype: 'forge' },
      { x: 1320, y: 820, slot: 2, archetype: 'forge' },

      // Spacious equilateral Triple-Prism laser core (325u sides)
      { x: 625, y: 480, slot: null, archetype: 'prism', startTroops: 11 },
      { x: 920, y: 315, slot: null, archetype: 'prism', startTroops: 11 },
      { x: 920, y: 645, slot: null, archetype: 'prism', startTroops: 11 },

      // 2 outer flank Bastion anchors
      { x: 740, y: 125, slot: null, archetype: 'bastion', startTroops: 14 },
      { x: 740, y: 835, slot: null, archetype: 'bastion', startTroops: 14 },

      // 2 player flank Forges + 1 far-apex Forge
      { x: 405, y: 215, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 405, y: 745, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 1425, y: 480, slot: null, archetype: 'forge', startTroops: 10 },
    ],
    obstacles: [],
  },

  {
    id: 'memphis_labyrinth',
    name: 'Chromatic Maze',
    subtitle: '11 Towers · 4 Barriers',
    difficultyTag: 'Tactical',
    parTimeSec: 175,
    arenaWidth: W,
    arenaHeight: H,
    towers: [
      // 3 widely spaced primary starts (Rivals 690u apart)
      { x: 195, y: 480, slot: 0, archetype: 'forge' },
      { x: 1295, y: 135, slot: 1, archetype: 'forge' },
      { x: 1295, y: 825, slot: 2, archetype: 'forge' },

      // Central Forge + Far-Apex Prism
      { x: 800, y: 480, slot: null, archetype: 'forge', startTroops: 12 },
      { x: 1415, y: 480, slot: null, archetype: 'prism', startTroops: 11 },

      // 2 protected inner-flank Prisms
      { x: 645, y: 225, slot: null, archetype: 'prism', startTroops: 11 },
      { x: 645, y: 735, slot: null, archetype: 'prism', startTroops: 11 },

      // 2 forward Bastions
      { x: 985, y: 155, slot: null, archetype: 'bastion', startTroops: 13 },
      { x: 985, y: 805, slot: null, archetype: 'bastion', startTroops: 13 },

      // 2 player-wing Forges
      { x: 375, y: 195, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 375, y: 765, slot: null, archetype: 'forge', startTroops: 10 },
    ],
    obstacles: [
      makeCapsule('lab_ul', 475, 365, 545, 295, 15),
      makeCapsule('lab_ll', 475, 595, 545, 665, 15),
      makeCapsule('lab_ur', 1055, 345, 1135, 275, 15),
      makeCapsule('lab_lr', 1055, 615, 1135, 685, 15),
    ],
  },

  {
    id: 'citadel_crossfire',
    name: 'Citadel Crossfire',
    subtitle: '10 Towers · Fortified Core',
    difficultyTag: 'Siege',
    parTimeSec: 165,
    arenaWidth: W,
    arenaHeight: H,
    towers: [
      // 3 widely spaced primary starts (Rivals 690u apart)
      { x: 185, y: 480, slot: 0, archetype: 'forge' },
      { x: 1320, y: 135, slot: 1, archetype: 'forge' },
      { x: 1320, y: 825, slot: 2, archetype: 'forge' },

      // Barrier-framed Central Siege Prism
      { x: 800, y: 480, slot: null, archetype: 'prism', startTroops: 12 },

      // 2 outer wing Bastions
      { x: 800, y: 130, slot: null, archetype: 'bastion', startTroops: 13 },
      { x: 800, y: 830, slot: null, archetype: 'bastion', startTroops: 13 },

      // 2 player-side support Forges
      { x: 435, y: 245, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 435, y: 715, slot: null, archetype: 'forge', startTroops: 10 },

      // 2 rival-side flank Prisms
      { x: 1145, y: 315, slot: null, archetype: 'prism', startTroops: 10 },
      { x: 1145, y: 645, slot: null, archetype: 'prism', startTroops: 10 },
    ],
    obstacles: [
      makeCapsule('cit_l', 610, 415, 610, 545, 16),
      makeCapsule('cit_r', 990, 415, 990, 545, 16),
      makeCapsule('cit_t', 735, 300, 865, 300, 16),
      makeCapsule('cit_b', 735, 660, 865, 660, 16),
    ],
  },

  {
    id: 'solar_orbital',
    name: 'Solar Orbital',
    subtitle: '12 Towers · Supply Ring',
    difficultyTag: 'Macro',
    parTimeSec: 185,
    arenaWidth: W,
    arenaHeight: H,
    towers: [
      // 3 balanced primary starts on the outer orbital ring (Rivals 670u apart)
      { x: 185, y: 480, slot: 0, archetype: 'forge' },
      { x: 1195, y: 145, slot: 1, archetype: 'forge' },
      { x: 1195, y: 815, slot: 2, archetype: 'forge' },

      // 5 evenly spaced outer ring neutral nodes
      { x: 475, y: 185, slot: null, archetype: 'prism', startTroops: 10 },
      { x: 475, y: 775, slot: null, archetype: 'prism', startTroops: 10 },
      { x: 835, y: 125, slot: null, archetype: 'bastion', startTroops: 13 },
      { x: 835, y: 835, slot: null, archetype: 'bastion', startTroops: 13 },
      { x: 1425, y: 480, slot: null, archetype: 'forge', startTroops: 11 },

      // 3 inner orbital satellite towers
      { x: 545, y: 480, slot: null, archetype: 'forge', startTroops: 11 },
      { x: 985, y: 315, slot: null, archetype: 'prism', startTroops: 11 },
      { x: 985, y: 645, slot: null, archetype: 'prism', startTroops: 11 },

      // Central orbital core Bastion
      { x: 800, y: 480, slot: null, archetype: 'bastion', startTroops: 15 },
    ],
    obstacles: [
      makeCapsule('orb_l', 365, 420, 365, 540, 15),
      makeCapsule('orb_ur', 1075, 225, 1145, 290, 15),
      makeCapsule('orb_lr', 1075, 735, 1145, 670, 15),
    ],
  },

  {
    id: 'primal_chaos',
    name: 'Primal Chaos',
    subtitle: '13 Towers · All-Out Clash',
    difficultyTag: 'Epic',
    parTimeSec: 205,
    arenaWidth: W,
    arenaHeight: H,
    towers: [
      // 3 widely spaced primary starts (Rivals 690u apart)
      { x: 175, y: 480, slot: 0, archetype: 'forge' },
      { x: 1345, y: 135, slot: 1, archetype: 'forge' },
      { x: 1345, y: 825, slot: 2, archetype: 'forge' },

      // Center Bastion & Far Apex Prism
      { x: 800, y: 480, slot: null, archetype: 'bastion', startTroops: 15 },
      { x: 1440, y: 480, slot: null, archetype: 'prism', startTroops: 11 },

      // 2 rear-flank Bastions (high-value corner anchors)
      { x: 245, y: 160, slot: null, archetype: 'bastion', startTroops: 13 },
      { x: 245, y: 800, slot: null, archetype: 'bastion', startTroops: 13 },

      // 2 early-mid Forges
      { x: 500, y: 315, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 500, y: 645, slot: null, archetype: 'forge', startTroops: 10 },

      // 2 outer-mid Prisms
      { x: 800, y: 140, slot: null, archetype: 'prism', startTroops: 11 },
      { x: 800, y: 820, slot: null, archetype: 'prism', startTroops: 11 },

      // 2 late-mid Forges
      { x: 1100, y: 315, slot: null, archetype: 'forge', startTroops: 11 },
      { x: 1100, y: 645, slot: null, archetype: 'forge', startTroops: 11 },
    ],
    obstacles: [
      makeCapsule('ch_ul', 630, 225, 695, 295, 15),
      makeCapsule('ch_ll', 630, 735, 695, 665, 15),
      makeCapsule('ch_ur', 970, 225, 905, 295, 15),
      makeCapsule('ch_lr', 970, 735, 905, 665, 15),
    ],
  },
];

export function getMapById(mapId) {
  return MAPS.find((m) => m.id === mapId) || MAPS[0];
}

/**
 * Adapts any canonical 1600x960 arena for '1v1' Duel mode with 100% mirror
 * symmetry (Slot 0 at left-center, Slot 1 at right-center, former corner rival
 * bases converted into symmetric neutral expansion Forges).
 */
export function adaptMapForMode(mapDef, mode = '3way') {
  if (!mapDef || mode !== '1v1') {
    return mapDef;
  }

  // Already a native 1v1 map (e.g. generated directly for 1v1)
  const hasSlot2 = (mapDef.towers || []).some((t) => t.slot === 2);
  if (!hasSlot2) {
    return mapDef;
  }

  const towers = (mapDef.towers || []).map((t) => ({ ...t }));
  let apexIdx = -1;
  let bestApexDist = Infinity;
  for (let i = 0; i < towers.length; i++) {
    const t = towers[i];
    if (t.x >= 1340 && Math.abs(t.y - 480) <= 60) {
      const d = Math.hypot(t.x - 1415, t.y - 480);
      if (d < bestApexDist) {
        bestApexDist = d;
        apexIdx = i;
      }
    }
  }

  // Convert both right-side corner rival starts (slots 1 & 2) into neutral Forges
  for (let i = 0; i < towers.length; i++) {
    if (towers[i].slot === 1 || towers[i].slot === 2) {
      towers[i].slot = null;
      towers[i].startTroops = 10;
    }
  }

  if (apexIdx >= 0) {
    towers[apexIdx].slot = 1;
    towers[apexIdx].archetype = 'forge';
    delete towers[apexIdx].startTroops;
  } else {
    // Citadel Crossfire has no apex tower — add symmetric rival base at right-center
    towers.push({ x: 1415, y: 480, slot: 1, archetype: 'forge' });
  }

  return {
    ...mapDef,
    towers,
  };
}

function pointToSegDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

/**
 * Generates a balanced, mirror-symmetric, NavGraph-verified dual-orientation
 * procedural arena (1600×960) for either '3way' FFA or '1v1' Duel.
 */
export function generateRandomMap(seedStr = makeRandomSeedCode(), mode = '3way') {
  const safeMode = mode === '1v1' ? '1v1' : '3way';
  const safeSeed = String(seedStr || 'PRIMAL1');
  const rng = createSeededRng(`map-${safeMode}-${safeSeed}`);

  const towers = [];
  if (safeMode === '1v1') {
    towers.push({ x: 185, y: 480, slot: 0, archetype: 'forge' });
    towers.push({ x: 1415, y: 480, slot: 1, archetype: 'forge' });
  } else {
    const rivalX = Math.round(1235 + rng() * 95);
    const rivalYOff = Math.round(335 + rng() * 20); // 670-710 apart
    towers.push({ x: 190, y: 480, slot: 0, archetype: 'forge' });
    towers.push({ x: rivalX, y: 480 - rivalYOff, slot: 1, archetype: 'forge' });
    towers.push({ x: rivalX, y: 480 + rivalYOff, slot: 2, archetype: 'forge' });
  }

  const minSep = 245;
  const isClear = (x, y) => {
    if (x < 175 || x > W - 175 || y < 125 || y > H - 125) return false;
    for (let i = 0; i < towers.length; i++) {
      if (Math.hypot(towers[i].x - x, towers[i].y - y) < minSep) return false;
    }
    return true;
  };

  const archPool = ['forge', 'prism', 'bastion'];
  const pickArch = (prefer = null) => {
    if (prefer && rng() < 0.55) return prefer;
    const r = rng();
    if (r < 0.42) return 'forge';
    if (r < 0.74) return 'prism';
    return 'bastion';
  };
  const troopsFor = (arch, isCenter = false) => {
    if (arch === 'bastion') return isCenter ? 15 : 13;
    if (arch === 'prism') return 10 + (rng() < 0.45 ? 1 : 0);
    return isCenter ? 12 : 10;
  };

  // Optional central landmark (85% of maps)
  if (rng() < 0.85) {
    const cArch = pickArch('bastion');
    towers.push({ x: 800, y: 480, slot: null, archetype: cArch, startTroops: troopsFor(cArch, true) });
  }

  // Optional far-apex anchor in 3-way (70% of maps)
  if (safeMode === '3way' && rng() < 0.7 && isClear(1425, 480)) {
    const aArch = pickArch('forge');
    towers.push({ x: 1425, y: 480, slot: null, archetype: aArch, startTroops: troopsFor(aArch) });
  }

  // Add mirror-symmetric neutral pairs across horizontal midline y = 480
  // For 1v1, ALSO mirror left-right around x = 800 for 100% four-way symmetry!
  const targetPairs = safeMode === '1v1' ? 2 + Math.floor(rng() * 2) : 3 + Math.floor(rng() * 2);
  let pairsAdded = 0;
  for (let attempt = 0; attempt < 90 && pairsAdded < targetPairs; attempt++) {
    const arch = pickArch();
    const startTroops = troopsFor(arch);

    if (safeMode === '1v1') {
      const dx = Math.round(145 + rng() * 440);
      const dy = Math.round(165 + rng() * 190);
      const pts = [
        { x: 800 - dx, y: 480 - dy },
        { x: 800 - dx, y: 480 + dy },
        { x: 800 + dx, y: 480 - dy },
        { x: 800 + dx, y: 480 + dy },
      ];
      let ok = true;
      for (let a = 0; a < pts.length && ok; a++) {
        if (!isClear(pts[a].x, pts[a].y)) ok = false;
        for (let b = a + 1; b < pts.length && ok; b++) {
          if (Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y) < minSep) ok = false;
        }
      }
      if (ok) {
        for (const p of pts) {
          towers.push({ x: p.x, y: p.y, slot: null, archetype: arch, startTroops });
        }
        pairsAdded++;
      }
    } else {
      const x = Math.round(355 + rng() * 880);
      const dy = Math.round(165 + rng() * 195);
      const p1 = { x, y: 480 - dy };
      const p2 = { x, y: 480 + dy };
      if (dy * 2 >= minSep && isClear(p1.x, p1.y) && isClear(p2.x, p2.y)) {
        towers.push({ x: p1.x, y: p1.y, slot: null, archetype: arch, startTroops });
        towers.push({ x: p2.x, y: p2.y, slot: null, archetype: arch, startTroops });
        pairsAdded++;
      }
    }
  }

  // Optionally add 1 symmetric midfield pair on centerline y = 480 for 1v1 if room
  if (safeMode === '1v1' && towers.length <= 10) {
    const midOff = Math.round(270 + rng() * 120);
    if (isClear(800 - midOff, 480) && isClear(800 + midOff, 480)) {
      const arch = pickArch('prism');
      const st = troopsFor(arch);
      towers.push({ x: 800 - midOff, y: 480, slot: null, archetype: arch, startTroops: st });
      towers.push({ x: 800 + midOff, y: 480, slot: null, archetype: arch, startTroops: st });
    }
  }

  // Optional 2-4 symmetric capsule barriers (verified >=110u from all towers & 100% navigable!)
  let obstacles = [];
  if (rng() < 0.68) {
    const wantFour = rng() < 0.5;
    const minWallClear = 112;
    const candidates = [];

    for (let attempt = 0; attempt < 36 && candidates.length < (wantFour ? 2 : 1); attempt++) {
      const cx = Math.round(470 + rng() * (safeMode === '1v1' ? 240 : 620));
      const cyOff = Math.round(135 + rng() * 195);
      const halfLen = Math.round(42 + rng() * 24);
      const ang = (rng() - 0.5) * Math.PI * 0.9;
      const dx = Math.cos(ang) * halfLen;
      const dy = Math.sin(ang) * halfLen;

      const pair = [
        makeCapsule(`rnd_a_${candidates.length}`, cx - dx, 480 - cyOff - dy, cx + dx, 480 - cyOff + dy, 15),
        makeCapsule(`rnd_b_${candidates.length}`, cx - dx, 480 + cyOff + dy, cx + dx, 480 + cyOff - dy, 15),
      ];
      if (safeMode === '1v1' && Math.abs(cx - 800) > 130) {
        const mx = 1600 - cx;
        pair.push(
          makeCapsule(`rnd_c_${candidates.length}`, mx + dx, 480 - cyOff - dy, mx - dx, 480 - cyOff + dy, 15),
          makeCapsule(`rnd_d_${candidates.length}`, mx + dx, 480 + cyOff + dy, mx - dx, 480 + cyOff - dy, 15)
        );
      }

      let valid = true;
      for (const wall of pair) {
        if (
          wall.ax < 140 || wall.ax > W - 140 || wall.bx < 140 || wall.bx > W - 140 ||
          wall.ay < 110 || wall.ay > H - 110 || wall.by < 110 || wall.by > H - 110
        ) {
          valid = false;
          break;
        }
        for (const t of towers) {
          if (pointToSegDist(t.x, t.y, wall.ax, wall.ay, wall.bx, wall.by) - wall.radius < minWallClear) {
            valid = false;
            break;
          }
        }
        if (!valid) break;
        for (const existing of obstacles) {
          const dMid = Math.hypot(
            (wall.ax + wall.bx - existing.ax - existing.bx) * 0.5,
            (wall.ay + wall.by - existing.ay - existing.by) * 0.5
          );
          if (dMid < 140) {
            valid = false;
            break;
          }
        }
        if (!valid) break;
      }

      if (valid) {
        candidates.push(pair);
        obstacles.push(...pair);
        if (obstacles.length >= 4) break;
      }
    }

    // Verify 100% NavGraph all-pairs reachability; drop obstacles if anything is ever sealed off
    if (obstacles.length > 0) {
      const towersWithIds = towers.map((t, idx) => ({ ...t, id: idx }));
      const graph = buildNavGraph(obstacles, towersWithIds, W, H);
      let unreachable = false;
      for (let i = 0; i < towersWithIds.length && !unreachable; i++) {
        for (let j = i + 1; j < towersWithIds.length; j++) {
          const ni = graph.towerNodeById.get(i);
          const nj = graph.towerNodeById.get(j);
          if (!Number.isFinite(graph.dist[ni][nj])) {
            unreachable = true;
            break;
          }
        }
      }
      if (unreachable) {
        obstacles = [];
      }
    }
  }

  return {
    id: 'random',
    name: `Random · ${safeSeed}`,
    seed: safeSeed,
    subtitle: `${towers.length} Towers · ${obstacles.length > 0 ? `${obstacles.length} Barriers` : 'Open Arena'}`,
    difficultyTag: 'Seeded',
    parTimeSec: 165,
    arenaWidth: W,
    arenaHeight: H,
    towers,
    obstacles,
  };
}

/**
 * Preserves canonical Euclidean geometry across all orientations; portrait
 * viewports use pure rigid -90° camera rotation so tower relative positions,
 * travel times, and tactical balance never shift when rotating the screen.
 */
export function projectMapForLayout(mapDef) {
  return mapDef;
}

