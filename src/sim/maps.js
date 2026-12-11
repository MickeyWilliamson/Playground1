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

const W = SIM_CONFIG.arenaWidth; // 1600
const H = SIM_CONFIG.arenaHeight; // 960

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
 * Preserves canonical Euclidean geometry across all orientations; portrait
 * viewports use pure rigid -90° camera rotation so tower relative positions,
 * travel times, and tactical balance never shift when rotating the screen.
 */
export function projectMapForLayout(mapDef) {
  return mapDef;
}

