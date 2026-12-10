/**
 * Primal Color 2.0 — 6 Handcrafted Widescreen Arenas (1600 × 960)
 *
 * Slot indices for starting towers:
 *   0 = Human player (lower-center — thumb-friendly on desktop & 90°-rotated mobile portrait)
 *   1 = CPU 1 (upper-right)
 *   2 = CPU 2 (upper-left)
 *
 * Every tower specifies an archetype ('forge' | 'prism' | 'bastion') and every
 * capsule barrier maintains generous clearance from all tower orbit rings so
 * waves route smoothly without ever snagging.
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

function ellipsePoint(cx, cy, rx, ry, deg) {
  const rad = (deg * Math.PI) / 180;
  return {
    x: Math.round(cx + Math.cos(rad) * rx),
    y: Math.round(cy + Math.sin(rad) * ry),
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
      // 3 symmetric primary starts (Forges)
      { x: 800, y: 825, slot: 0, archetype: 'forge' },
      { x: 1210, y: 175, slot: 1, archetype: 'forge' },
      { x: 390, y: 175, slot: 2, archetype: 'forge' },

      // 3 mid-ring natural expansion Forges
      { x: 800, y: 165, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 1140, y: 680, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 460, y: 680, slot: null, archetype: 'forge', startTroops: 10 },

      // 2 widescreen wing Prisms
      { x: 215, y: 455, slot: null, archetype: 'prism', startTroops: 10 },
      { x: 1385, y: 455, slot: null, archetype: 'prism', startTroops: 10 },

      // 1 central fortified Bastion
      { x: 800, y: 415, slot: null, archetype: 'bastion', startTroops: 14 },
    ],
    obstacles: [],
  },

  {
    id: 'prism_nexus',
    name: 'Prism Nexus',
    subtitle: '12 Towers · Laser Center',
    difficultyTag: 'Dynamic',
    parTimeSec: 160,
    arenaWidth: W,
    arenaHeight: H,
    towers: [
      // 3 primary starts
      { x: 800, y: 830, slot: 0, archetype: 'forge' },
      { x: 1345, y: 190, slot: 1, archetype: 'forge' },
      { x: 255, y: 190, slot: 2, archetype: 'forge' },

      // Triple-Prism laser nexus at the heart of the arena
      { x: 800, y: 585, slot: null, archetype: 'prism', startTroops: 11 },
      { x: 945, y: 385, slot: null, archetype: 'prism', startTroops: 11 },
      { x: 655, y: 385, slot: null, archetype: 'prism', startTroops: 11 },

      // 2 far-flank Bastion anchors
      { x: 175, y: 485, slot: null, archetype: 'bastion', startTroops: 14 },
      { x: 1425, y: 485, slot: null, archetype: 'bastion', startTroops: 14 },

      // 4 mid-lane Forges
      { x: 615, y: 165, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 985, y: 165, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 425, y: 735, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 1175, y: 735, slot: null, archetype: 'forge', startTroops: 10 },
    ],
    obstacles: [],
  },

  {
    id: 'memphis_labyrinth',
    name: 'Memphis Labyrinth',
    subtitle: '11 Towers · 4 Barriers',
    difficultyTag: 'Tactical',
    parTimeSec: 175,
    arenaWidth: W,
    arenaHeight: H,
    towers: [
      // 3 primary starts
      { x: 800, y: 830, slot: 0, archetype: 'forge' },
      { x: 1355, y: 175, slot: 1, archetype: 'forge' },
      { x: 245, y: 175, slot: 2, archetype: 'forge' },

      // 3 protected Prisms
      { x: 525, y: 445, slot: null, archetype: 'prism', startTroops: 11 },
      { x: 1075, y: 445, slot: null, archetype: 'prism', startTroops: 11 },
      { x: 800, y: 165, slot: null, archetype: 'prism', startTroops: 11 },

      // 2 wing Bastions
      { x: 185, y: 535, slot: null, archetype: 'bastion', startTroops: 13 },
      { x: 1415, y: 535, slot: null, archetype: 'bastion', startTroops: 13 },

      // 3 Forges
      { x: 800, y: 485, slot: null, archetype: 'forge', startTroops: 12 },
      { x: 445, y: 765, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 1155, y: 765, slot: null, archetype: 'forge', startTroops: 10 },
    ],
    obstacles: [
      makeCapsule('lab_ul', 325, 345, 425, 255, 15),
      makeCapsule('lab_ur', 1275, 345, 1175, 255, 15),
      makeCapsule('lab_ll', 580, 655, 675, 595, 15),
      makeCapsule('lab_lr', 1020, 655, 925, 595, 15),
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
      // 3 primary starts
      { x: 800, y: 835, slot: 0, archetype: 'forge' },
      { x: 1355, y: 185, slot: 1, archetype: 'forge' },
      { x: 245, y: 185, slot: 2, archetype: 'forge' },

      // Barrier-framed center Prism
      { x: 800, y: 435, slot: null, archetype: 'prism', startTroops: 12 },

      // 2 fortified wing Bastions
      { x: 215, y: 515, slot: null, archetype: 'bastion', startTroops: 12 },
      { x: 1385, y: 515, slot: null, archetype: 'bastion', startTroops: 12 },

      // 2 upper flank Prisms
      { x: 605, y: 185, slot: null, archetype: 'prism', startTroops: 10 },
      { x: 995, y: 185, slot: null, archetype: 'prism', startTroops: 10 },

      // 2 lower support Forges
      { x: 475, y: 745, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 1125, y: 745, slot: null, archetype: 'forge', startTroops: 10 },
    ],
    obstacles: [
      makeCapsule('cit_l', 595, 395, 595, 525, 16),
      makeCapsule('cit_r', 1005, 395, 1005, 525, 16),
      makeCapsule('cit_t', 740, 305, 860, 305, 16),
      makeCapsule('cit_b', 740, 620, 860, 620, 16),
    ],
  },

  {
    id: 'solar_orbital',
    name: 'Solar Orbital',
    subtitle: '13 Towers · Supply Ring',
    difficultyTag: 'Macro',
    parTimeSec: 185,
    arenaWidth: W,
    arenaHeight: H,
    towers: [
      // 9 outer orbital ring towers (balanced 3-faction spacing)
      { ...ellipsePoint(800, 480, 615, 350, 90), slot: 0, archetype: 'forge' },
      { ...ellipsePoint(800, 480, 615, 350, -38), slot: 1, archetype: 'forge' },
      { ...ellipsePoint(800, 480, 615, 350, -142), slot: 2, archetype: 'forge' },
      { ...ellipsePoint(800, 480, 615, 350, 60), slot: null, archetype: 'prism', startTroops: 10 },
      { ...ellipsePoint(800, 480, 615, 350, 120), slot: null, archetype: 'prism', startTroops: 10 },
      { ...ellipsePoint(800, 480, 615, 350, 10), slot: null, archetype: 'bastion', startTroops: 13 },
      { ...ellipsePoint(800, 480, 615, 350, 170), slot: null, archetype: 'bastion', startTroops: 13 },
      { ...ellipsePoint(800, 480, 615, 350, -70), slot: null, archetype: 'forge', startTroops: 10 },
      { ...ellipsePoint(800, 480, 615, 350, -110), slot: null, archetype: 'forge', startTroops: 10 },

      // 3 inner satellite towers
      { x: 800, y: 295, slot: null, archetype: 'prism', startTroops: 11 },
      { x: 1055, y: 580, slot: null, archetype: 'forge', startTroops: 11 },
      { x: 545, y: 580, slot: null, archetype: 'forge', startTroops: 11 },

      // Central orbital core Bastion
      { x: 800, y: 480, slot: null, archetype: 'bastion', startTroops: 15 },
    ],
    obstacles: [
      makeCapsule('orb_b', 745, 665, 855, 665, 15),
      makeCapsule('orb_r', 1055, 330, 1105, 425, 15),
      makeCapsule('orb_l', 545, 330, 495, 425, 15),
    ],
  },

  {
    id: 'primal_chaos',
    name: 'Primal Chaos',
    subtitle: '15 Towers · All-Out Clash',
    difficultyTag: 'Epic',
    parTimeSec: 210,
    arenaWidth: W,
    arenaHeight: H,
    towers: [
      // 3 primary starts
      { x: 800, y: 835, slot: 0, archetype: 'forge' },
      { x: 1305, y: 175, slot: 1, archetype: 'forge' },
      { x: 295, y: 175, slot: 2, archetype: 'forge' },

      // Center Bastion & Top Prism
      { x: 800, y: 475, slot: null, archetype: 'bastion', startTroops: 15 },
      { x: 800, y: 155, slot: null, archetype: 'prism', startTroops: 11 },

      // Far wing Prisms
      { x: 165, y: 500, slot: null, archetype: 'prism', startTroops: 10 },
      { x: 1435, y: 500, slot: null, archetype: 'prism', startTroops: 10 },

      // Lower corner Bastions
      { x: 275, y: 790, slot: null, archetype: 'bastion', startTroops: 13 },
      { x: 1325, y: 790, slot: null, archetype: 'bastion', startTroops: 13 },

      // Upper-mid Forges
      { x: 515, y: 225, slot: null, archetype: 'forge', startTroops: 10 },
      { x: 1085, y: 225, slot: null, archetype: 'forge', startTroops: 10 },

      // Mid-inner Forges
      { x: 475, y: 485, slot: null, archetype: 'forge', startTroops: 11 },
      { x: 1125, y: 485, slot: null, archetype: 'forge', startTroops: 11 },

      // Lower-mid Prisms
      { x: 555, y: 715, slot: null, archetype: 'prism', startTroops: 11 },
      { x: 1045, y: 715, slot: null, archetype: 'prism', startTroops: 11 },
    ],
    obstacles: [
      makeCapsule('ch_ul_in', 630, 355, 705, 295, 15),
      makeCapsule('ch_ur_in', 970, 355, 895, 295, 15),
      makeCapsule('ch_ul_out', 310, 365, 370, 295, 15),
      makeCapsule('ch_ur_out', 1290, 365, 1230, 295, 15),
    ],
  },
];

export function getMapById(mapId) {
  return MAPS.find((m) => m.id === mapId) || MAPS[0];
}
