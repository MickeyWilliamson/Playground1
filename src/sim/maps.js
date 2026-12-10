/**
 * Primal Color — 3 Symmetric v1 Maps (Rule of 3s)
 * All coordinates live in the 1000x1000 logical arena centered at (500, 500)
 * with exact 3-fold rotational symmetry so all 3 factions start on equal footing.
 *
 * Slot indices for starting towers:
 *   0 = Human player (bottom vertex, 90 deg — thumb-friendly on mobile & desktop)
 *   1 = CPU 1 (top-right vertex, -30 deg)
 *   2 = CPU 2 (top-left vertex, -150 deg)
 */

const CX = 500;
const CY = 500;

function polar(radius, deg) {
  const rad = (deg * Math.PI) / 180;
  return {
    x: Math.round(CX + Math.cos(rad) * radius),
    y: Math.round(CY + Math.sin(rad) * radius),
  };
}

/**
 * Builds a capsule obstacle centered at polar(radius, angleDeg),
 * oriented tangentially (perpendicular to the radial vector) with half-length `halfLen`.
 */
function radialCapsule(id, radius, angleDeg, halfLen, capsuleRadius) {
  const center = polar(radius, angleDeg);
  const tangentRad = ((angleDeg + 90) * Math.PI) / 180;
  const dx = Math.cos(tangentRad);
  const dy = Math.sin(tangentRad);
  const ax = Math.round(center.x - dx * halfLen);
  const ay = Math.round(center.y - dy * halfLen);
  const bx = Math.round(center.x + dx * halfLen);
  const by = Math.round(center.y + dy * halfLen);

  // Waypoints slightly past each rounded endcap for stuck-free obstacle routing
  const wpOffset = capsuleRadius + 30;
  return {
    id,
    ax,
    ay,
    bx,
    by,
    radius: capsuleRadius,
    waypoints: [
      { x: ax - dx * wpOffset, y: ay - dy * wpOffset },
      { x: bx + dx * wpOffset, y: by + dy * wpOffset },
    ],
  };
}

const START_ANGLES = [90, -30, -150];
const ALT_ANGLES = [-90, 30, 150];

export const MAPS = [
  {
    id: 'classic_hex',
    name: 'Classic Hex',
    subtitle: '6 Towers · Open Arena',
    difficultyTag: 'Open',
    towers: [
      // 3 symmetric player/CPU starts
      ...START_ANGLES.map((deg, idx) => ({
        ...polar(305, deg),
        slot: idx,
      })),
      // 3 alternating neutrals
      ...ALT_ANGLES.map((deg) => ({
        ...polar(260, deg),
        slot: null,
      })),
    ],
    obstacles: [],
  },
  {
    id: 'prism_core',
    name: 'Prism Core',
    subtitle: '9 Towers · Center Clash',
    difficultyTag: 'Dynamic',
    towers: [
      // 3 outer starts
      ...START_ANGLES.map((deg, idx) => ({
        ...polar(355, deg),
        slot: idx,
      })),
      // 3 outer-flank neutrals
      ...ALT_ANGLES.map((deg) => ({
        ...polar(305, deg),
        slot: null,
      })),
      // 3 tight inner-triangle neutrals
      ...START_ANGLES.map((deg) => ({
        ...polar(116, deg),
        slot: null,
      })),
    ],
    obstacles: [],
  },
  {
    id: 'memphis_maze',
    name: 'Memphis Maze',
    subtitle: '9 Towers · 3 Barriers',
    difficultyTag: 'Tactical',
    towers: [
      // 3 outer starts
      ...START_ANGLES.map((deg, idx) => ({
        ...polar(355, deg),
        slot: idx,
      })),
      // 3 outer-flank neutrals
      ...ALT_ANGLES.map((deg) => ({
        ...polar(335, deg),
        slot: null,
      })),
      // 3 inner triangle neutrals
      ...ALT_ANGLES.map((deg) => ({
        ...polar(128, deg),
        slot: null,
      })),
    ],
    obstacles: START_ANGLES.map((deg, idx) =>
      radialCapsule(`wall_${idx}`, 232, deg, 66, 15)
    ),
  },
];

export function getMapById(mapId) {
  return MAPS.find((m) => m.id === mapId) || MAPS[0];
}
