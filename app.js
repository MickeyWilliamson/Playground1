(() => {
  'use strict';

  // --- Configuration & Visual Tokens ---
  const SHAPE_TYPES = {
    red: {
      name: 'Red Circle',
      fill: '#E24A3B',
      highlight: '#FF8476',
      inner: 'rgba(255, 255, 255, 0.34)',
      shadow: 'rgba(226, 74, 59, 0.28)',
      radius: 30,
      mass: 1.15,
      damping: 0.992,
      baseFreq: 261.63, // C4
    },
    yellow: {
      name: 'Yellow Triangle',
      fill: '#F2B807',
      highlight: '#FFE478',
      inner: 'rgba(255, 255, 255, 0.42)',
      shadow: 'rgba(222, 165, 0, 0.28)',
      radius: 28,
      mass: 0.78,
      damping: 0.994,
      baseFreq: 392.0, // G4
    },
    blue: {
      name: 'Blue Square',
      fill: '#2B6BE4',
      highlight: '#73A6FF',
      inner: 'rgba(255, 255, 255, 0.32)',
      shadow: 'rgba(43, 107, 228, 0.26)',
      radius: 31,
      mass: 1.55,
      damping: 0.985,
      baseFreq: 329.63, // E4
    },
  };

  const REACTIONS = {
    'red-yellow': { name: 'Solar Boost', combo: 'Red + Yellow', color: '#F57C20' },
    'red-blue': { name: 'Violet Orbit', combo: 'Red + Blue', color: '#8C4AE2' },
    'yellow-blue': { name: 'Emerald Bloom', combo: 'Yellow + Blue', color: '#26A66A' },
    'red-red': { name: 'Elastic Pop', combo: 'Red + Red', color: '#E24A3B' },
    'yellow-yellow': { name: 'Spark Chain', combo: 'Yellow + Yellow', color: '#F2B807' },
    'blue-blue': { name: 'Calm Tide', combo: 'Blue + Blue', color: '#2B6BE4' },
    triad: { name: 'Prism Harmony', combo: 'Red + Yellow + Blue', color: '#E24A3B' },
  };

  const MAX_SHAPES = 42;
  const MAX_PARTICLES = 240;

  // --- DOM Elements ---
  const canvas = document.getElementById('playground-canvas');
  const ctx = canvas.getContext('2d');
  const shapeCounterEl = document.getElementById('shape-counter');
  const btnGuide = document.getElementById('btn-guide');
  const guidePanel = document.getElementById('guide-panel');
  const discoveryBadge = document.getElementById('discovery-badge');
  const discoveryToast = document.getElementById('discovery-toast');
  const toastSwatch = document.getElementById('toast-swatch');
  const toastLabel = document.getElementById('toast-label');
  const onboardingHint = document.getElementById('onboarding-hint');
  const shapeBtns = Array.from(document.querySelectorAll('.shape-btn'));
  const btnTrio = document.getElementById('btn-trio');
  const btnGravity = document.getElementById('btn-gravity');
  const btnSound = document.getElementById('btn-sound');
  const iconSoundOn = document.getElementById('icon-sound-on');
  const iconSoundOff = document.getElementById('icon-sound-off');
  const btnClear = document.getElementById('btn-clear');

  // --- State ---
  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  let shapes = [];
  let particles = [];
  let rings = [];
  let activeLinks = [];
  let activeTriads = [];

  let nextId = 1;
  let selectedType = 'red';
  let gravityEnabled = false;
  let soundEnabled = true;
  let hasInteracted = false;

  const discovered = new Set();
  const pairCooldowns = new Map();
  const triadCooldowns = new Map();
  let toastTimeout = null;

  // Pointer tracking
  let draggedShape = null;
  let hoveredShape = null;
  let dragOffset = { x: 0, y: 0 };
  let pointerTrail = [];
  let lastClickTime = 0;
  let lastClickShapeId = null;

  // --- Gentle Procedural Web Audio Synth ---
  let audioCtx = null;
  let lastNoteAt = 0;

  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return null;
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration = 0.24, type = 'sine', volume = 0.08, delay = 0) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playReactionSound(key) {
    const now = performance.now();
    if (now - lastNoteAt < 90) return;
    lastNoteAt = now;

    switch (key) {
      case 'red-red':
        playTone(220, 0.18, 'triangle', 0.09);
        playTone(330, 0.14, 'sine', 0.06, 0.04);
        break;
      case 'red-yellow':
        playTone(440, 0.18, 'triangle', 0.08);
        playTone(587.33, 0.22, 'sine', 0.07, 0.05);
        playTone(880, 0.24, 'sine', 0.05, 0.1);
        break;
      case 'red-blue':
        playTone(329.63, 0.34, 'sine', 0.06);
        playTone(493.88, 0.38, 'sine', 0.05, 0.07);
        break;
      case 'yellow-blue':
        playTone(392.0, 0.35, 'sine', 0.07);
        playTone(493.88, 0.35, 'sine', 0.06, 0.06);
        playTone(587.33, 0.42, 'sine', 0.05, 0.12);
        break;
      case 'yellow-yellow':
        playTone(659.25, 0.12, 'triangle', 0.05);
        playTone(783.99, 0.14, 'sine', 0.04, 0.04);
        break;
      case 'blue-blue':
        playTone(196.0, 0.42, 'sine', 0.06);
        playTone(293.66, 0.46, 'sine', 0.05, 0.06);
        break;
      case 'triad':
        // Warm major-9th prism arpeggio
        [261.63, 329.63, 392.0, 493.88, 587.33].forEach((note, i) => {
          playTone(note, 0.48, 'sine', 0.06, i * 0.055);
        });
        break;
      default:
        break;
    }
  }

  // --- Discovery & UI Feedback ---
  function markInteracted() {
    if (!hasInteracted) {
      hasInteracted = true;
      onboardingHint.classList.add('is-hidden');
    }
  }

  function updateCounter() {
    const count = shapes.length;
    shapeCounterEl.textContent = count === 1 ? '1 shape' : `${count} shapes`;
  }

  function recordDiscovery(key) {
    if (discovered.has(key) || !REACTIONS[key]) return;
    discovered.add(key);

    discoveryBadge.textContent = `${discovered.size} / ${Object.keys(REACTIONS).length}`;
    discoveryBadge.classList.remove('pop');
    void discoveryBadge.offsetWidth;
    discoveryBadge.classList.add('pop');
    setTimeout(() => discoveryBadge.classList.remove('pop'), 260);

    const listItem = document.querySelector(`.reaction-item[data-reaction="${key}"]`);
    if (listItem) {
      listItem.classList.add('is-discovered');
    }

    const info = REACTIONS[key];
    toastSwatch.style.background =
      key === 'triad'
        ? 'conic-gradient(#E24A3B, #F2B807, #2B6BE4, #E24A3B)'
        : info.color;
    toastLabel.innerHTML = `Discovered <strong>${info.name}</strong> · ${info.combo}`;
    discoveryToast.classList.add('is-visible');

    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      discoveryToast.classList.remove('is-visible');
    }, 3000);
  }

  // --- Entities ---
  function createShape(type, x, y, vx = 0, vy = 0) {
    const spec = SHAPE_TYPES[type];
    if (shapes.length >= MAX_SHAPES) {
      const oldest = shapes.shift();
      if (oldest) spawnBurst(oldest.x, oldest.y, SHAPE_TYPES[oldest.type].fill, 7);
    }

    const shape = {
      id: nextId++,
      type,
      x,
      y,
      vx,
      vy,
      r: spec.radius,
      mass: spec.mass,
      angle: Math.random() * Math.PI * 2,
      angVel: (Math.random() - 0.5) * 0.8,
      scale: 0.15,
      scaleVel: 0,
      pulse: 0,
      supercharged: 0,
      calmTimer: 0,
      orbitTimer: 0,
      phase: Math.random() * Math.PI * 2,
      trail: [],
    };
    shapes.push(shape);
    updateCounter();
    playTone(spec.baseFreq * (0.94 + Math.random() * 0.12), 0.16, 'sine', 0.05);
    return shape;
  }

  function spawnRing(x, y, color, startR = 14, maxR = 95, lineWidth = 3, duration = 0.6) {
    rings.push({ x, y, color, startR, maxR, lineWidth, age: 0, duration });
  }

  function spawnBurst(x, y, color, count = 10, options = {}) {
    const {
      speedMin = 50,
      speedMax = 180,
      sizeMin = 2.5,
      sizeMax = 5.5,
      kind = 'dot',
      upward = 0,
      life = 0.65,
    } = options;

    for (let i = 0; i < count; i++) {
      if (particles.length >= MAX_PARTICLES) particles.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - upward,
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        color,
        kind,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 7,
        age: 0,
        life: life * (0.7 + Math.random() * 0.6),
      });
    }
  }

  function spawnTrio(cx = width * 0.5, cy = height * 0.48) {
    const spread = Math.min(width, height) * 0.13;
    const clampedSpread = Math.max(58, Math.min(105, spread));
    const types = ['red', 'yellow', 'blue'];
    types.forEach((type, idx) => {
      const a = -Math.PI / 2 + (idx * Math.PI * 2) / 3 + (Math.random() - 0.5) * 0.25;
      const x = Math.max(50, Math.min(width - 50, cx + Math.cos(a) * clampedSpread));
      const y = Math.max(90, Math.min(height - 120, cy + Math.sin(a) * clampedSpread));
      createShape(type, x, y, (Math.random() - 0.5) * 38, (Math.random() - 0.5) * 38);
    });
  }

  function popShape(shape) {
    const idx = shapes.indexOf(shape);
    if (idx === -1) return;
    shapes.splice(idx, 1);
    const spec = SHAPE_TYPES[shape.type];
    spawnBurst(shape.x, shape.y, spec.fill, 14, { speedMin: 70, speedMax: 210, sizeMax: 6 });
    spawnRing(shape.x, shape.y, spec.fill, shape.r * 0.5, shape.r * 2.1, 2.5, 0.36);
    playTone(spec.baseFreq * 1.5, 0.12, 'triangle', 0.06);
    updateCounter();
  }

  // --- Pairwise & Triad Physics + Reactions ---
  function pairKey(a, b) {
    return a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`;
  }

  function canTrigger(map, key, cooldownMs, now) {
    const prev = map.get(key) || 0;
    if (now - prev < cooldownMs) return false;
    map.set(key, now);
    return true;
  }

  function stepPhysics(dt, now) {
    activeLinks = [];
    activeTriads = [];

    const dockClearance = 104;
    const topClearance = 24;

    // 1. Update individual shapes
    for (const s of shapes) {
      const spec = SHAPE_TYPES[s.type];
      s.phase += dt * 2.6;

      // Spring pop-in scale animation
      const targetScale = s === draggedShape ? 1.09 : 1 + s.pulse * 0.16;
      const springForce = (targetScale - s.scale) * 210;
      s.scaleVel = (s.scaleVel + springForce * dt) * Math.exp(-13 * dt);
      s.scale += s.scaleVel * dt;

      s.pulse = Math.max(0, s.pulse - dt * 3.2);
      s.supercharged = Math.max(0, s.supercharged - dt);
      s.calmTimer = Math.max(0, s.calmTimer - dt);
      s.orbitTimer = Math.max(0, s.orbitTimer - dt);

      if (s === draggedShape) {
        s.angVel *= 0.92;
        s.angle += s.angVel * dt;
        continue;
      }

      // Gravity or gentle ambient drift
      if (gravityEnabled) {
        s.vy += 460 * dt;
      } else {
        // Subtle organic float so the canvas always feels subtly alive
        s.vx += Math.cos(s.phase * 0.7 + s.id) * 6 * dt;
        s.vy += Math.sin(s.phase * 0.6 + s.id * 1.3) * 6 * dt;
      }

      // Damping (extra soothing damping when freshly bloomed)
      const dampBase = s.calmTimer > 0 ? 0.94 : spec.damping;
      const damp = Math.pow(dampBase, dt * 60);
      s.vx *= damp;
      s.vy *= damp;

      // Speed cap
      const maxSpeed = s.supercharged > 0 ? 640 : 420;
      const speed = Math.hypot(s.vx, s.vy);
      if (speed > maxSpeed) {
        s.vx = (s.vx / speed) * maxSpeed;
        s.vy = (s.vy / speed) * maxSpeed;
      }

      s.x += s.vx * dt;
      s.y += s.vy * dt;

      // Yellow triangles orient smoothly toward motion unless spinning fast
      if (s.type === 'yellow' && speed > 45 && Math.abs(s.angVel) < 2.2) {
        const desired = Math.atan2(s.vy, s.vx) + Math.PI / 2;
        let diff = desired - s.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        s.angle += diff * Math.min(1, dt * 6);
      } else {
        s.angle += s.angVel * dt;
      }
      s.angVel *= Math.pow(0.97, dt * 60);

      // Trail for fast / supercharged / orbiting shapes
      if (s.supercharged > 0 || s.orbitTimer > 0 || (s.type === 'yellow' && speed > 170)) {
        s.trail.push({ x: s.x, y: s.y, supercharged: s.supercharged > 0, orbit: s.orbitTimer > 0 });
        if (s.trail.length > 14) s.trail.shift();
      } else if (s.trail.length > 0) {
        s.trail.shift();
      }

      // Boundary collisions
      const padX = s.r + 12;
      const padBottom = s.r + dockClearance;
      const padTop = s.r + topClearance;
      const bounce = s.type === 'red' ? 0.88 : s.type === 'yellow' ? 0.82 : 0.65;

      if (s.x < padX) {
        s.x = padX;
        s.vx = Math.abs(s.vx) * bounce;
      } else if (s.x > width - padX) {
        s.x = width - padX;
        s.vx = -Math.abs(s.vx) * bounce;
      }

      if (s.y < padTop) {
        s.y = padTop;
        s.vy = Math.abs(s.vy) * bounce;
      } else if (s.y > height - padBottom) {
        s.y = height - padBottom;
        s.vy = -Math.abs(s.vy) * (gravityEnabled ? bounce * 0.82 : bounce);
        if (gravityEnabled) s.vx *= 0.96;
      }
    }

    // 2. Pairwise interactions
    const bluePairs = [];

    for (let i = 0; i < shapes.length; i++) {
      for (let j = i + 1; j < shapes.length; j++) {
        const a = shapes[i];
        const b = shapes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const ny = dy / dist;
        const minDist = a.r + b.r;
        const pKey = pairKey(a, b);
        const combo = [a.type, b.type].sort().join('-');

        // --- Long-range & Mid-range field interactions ---

        // RED + BLUE: Violet Orbit (magnetic attraction + swirling tangential orbital dance)
        if (combo === 'blue-red' && dist < 210) {
          const proximity = 1 - dist / 210;
          const pull = (dist > minDist + 34 ? 190 : -110) * proximity;
          const swirl = 230 * proximity;
          // Tangential vector (-ny, nx)
          const fx = nx * pull - ny * swirl;
          const fy = ny * pull + nx * swirl;

          if (a !== draggedShape) {
            a.vx += (fx / a.mass) * dt;
            a.vy += (fy / a.mass) * dt;
          }
          if (b !== draggedShape) {
            b.vx -= (fx / b.mass) * dt;
            b.vy -= (fy / b.mass) * dt;
          }
          a.orbitTimer = 0.25;
          b.orbitTimer = 0.25;
          activeLinks.push({ type: 'orbit', a, b, strength: proximity });

          if (dist < 155 && canTrigger(pairCooldowns, `orbit-${pKey}`, 680, now)) {
            recordDiscovery('red-blue');
            playReactionSound('red-blue');
            const mx = (a.x + b.x) * 0.5;
            const my = (a.y + b.y) * 0.5;
            spawnBurst(mx, my, '#8C4AE2', 5, {
              speedMin: 18,
              speedMax: 65,
              upward: 48,
              sizeMin: 2,
              sizeMax: 4.2,
              life: 0.9,
            });
          }
        }

        // YELLOW + YELLOW: Spark Chain (golden arc + flocking alignment + lively spin)
        if (combo === 'yellow-yellow' && dist < 185) {
          const proximity = 1 - dist / 185;
          activeLinks.push({ type: 'spark', a, b, strength: proximity });

          // Velocity alignment (swarm behavior)
          const avgVx = (a.vx + b.vx) * 0.5;
          const avgVy = (a.vy + b.vy) * 0.5;
          const alignStrength = 3.2 * proximity * dt;
          if (a !== draggedShape) {
            a.vx += (avgVx - a.vx) * alignStrength;
            a.vy += (avgVy - a.vy) * alignStrength;
            a.angVel += 5 * proximity * dt;
          }
          if (b !== draggedShape) {
            b.vx += (avgVx - b.vx) * alignStrength;
            b.vy += (avgVy - b.vy) * alignStrength;
            b.angVel += 5 * proximity * dt;
          }

          if (dist < 145 && canTrigger(pairCooldowns, `spark-${pKey}`, 620, now)) {
            recordDiscovery('yellow-yellow');
            playReactionSound('yellow-yellow');
            spawnBurst((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, '#F2B807', 6, {
              speedMin: 40,
              speedMax: 130,
              sizeMin: 1.8,
              sizeMax: 3.6,
              life: 0.45,
            });
          }
        }

        // BLUE + BLUE: Calm Tide (liquid tether + gentle calming field pulling other shapes in)
        if (combo === 'blue-blue' && dist < 200) {
          const proximity = 1 - dist / 200;
          activeLinks.push({ type: 'tide', a, b, strength: proximity });
          bluePairs.push({ mx: (a.x + b.x) * 0.5, my: (a.y + b.y) * 0.5, strength: proximity });

          // Soft spring keeping paired blues peacefully near ~92px apart
          const ideal = 92;
          const spring = (dist - ideal) * 2.2;
          if (a !== draggedShape) {
            a.vx = a.vx * Math.pow(0.97, dt * 60) + nx * spring * dt;
            a.vy = a.vy * Math.pow(0.97, dt * 60) + ny * spring * dt;
          }
          if (b !== draggedShape) {
            b.vx = b.vx * Math.pow(0.97, dt * 60) - nx * spring * dt;
            b.vy = b.vy * Math.pow(0.97, dt * 60) - ny * spring * dt;
          }

          if (dist < 155 && canTrigger(pairCooldowns, `tide-${pKey}`, 850, now)) {
            recordDiscovery('blue-blue');
            playReactionSound('blue-blue');
            spawnRing((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 'rgba(43, 107, 228, 0.5)', 12, 85, 2.5, 0.78);
          }
        }

        // --- Close Contact Collisions & Reactions ---
        if (dist < minDist) {
          const overlap = minDist - dist;
          const totalMass = a.mass + b.mass;

          if (a === draggedShape && b !== draggedShape) {
            b.x += nx * overlap;
            b.y += ny * overlap;
          } else if (b === draggedShape && a !== draggedShape) {
            a.x -= nx * overlap;
            a.y -= ny * overlap;
          } else {
            a.x -= nx * overlap * (b.mass / totalMass);
            a.y -= ny * overlap * (b.mass / totalMass);
            b.x += nx * overlap * (a.mass / totalMass);
            b.y += ny * overlap * (a.mass / totalMass);
          }

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;

          const restitution = combo === 'red-red' ? 1.28 : combo === 'blue-blue' ? 0.45 : 0.82;
          if (velAlongNormal < 0) {
            const impulse = (-(1 + restitution) * velAlongNormal) / (1 / a.mass + 1 / b.mass);
            if (a !== draggedShape) {
              a.vx -= (impulse / a.mass) * nx;
              a.vy -= (impulse / a.mass) * ny;
            }
            if (b !== draggedShape) {
              b.vx += (impulse / b.mass) * nx;
              b.vy += (impulse / b.mass) * ny;
            }
          }

          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;

          // RED + RED: Elastic Pop
          if (combo === 'red-red' && canTrigger(pairCooldowns, `pop-${pKey}`, 360, now)) {
            recordDiscovery('red-red');
            playReactionSound('red-red');
            a.pulse = 1;
            b.pulse = 1;
            const kick = 155;
            if (a !== draggedShape) {
              a.vx -= nx * kick;
              a.vy -= ny * kick;
            }
            if (b !== draggedShape) {
              b.vx += nx * kick;
              b.vy += ny * kick;
            }
            spawnRing(mx, my, '#E24A3B', 14, 96, 3.4, 0.5);
            spawnBurst(mx, my, '#E24A3B', 10, { speedMin: 70, speedMax: 200 });
          }

          // RED + YELLOW: Solar Boost (Orange Flare)
          if (combo === 'red-yellow' && canTrigger(pairCooldowns, `solar-${pKey}`, 450, now)) {
            recordDiscovery('red-yellow');
            playReactionSound('red-yellow');
            const red = a.type === 'red' ? a : b;
            const yellow = a.type === 'yellow' ? a : b;
            const dirX = yellow.x - red.x;
            const dirY = yellow.y - red.y;
            const dLen = Math.hypot(dirX, dirY) || 1;

            red.pulse = 0.9;
            yellow.pulse = 1.0;
            yellow.supercharged = 1.65;
            yellow.angVel = (Math.random() < 0.5 ? -1 : 1) * 14;

            if (yellow !== draggedShape) {
              yellow.vx = (dirX / dLen) * 340 + (Math.random() - 0.5) * 60;
              yellow.vy = (dirY / dLen) * 340 + (Math.random() - 0.5) * 60;
            }
            if (red !== draggedShape) {
              red.vx -= (dirX / dLen) * 75;
              red.vy -= (dirY / dLen) * 75;
            }

            spawnRing(mx, my, '#F57C20', 16, 118, 4, 0.55);
            spawnBurst(mx, my, '#F57C20', 16, { speedMin: 90, speedMax: 260, sizeMax: 5.5 });
            spawnBurst(mx, my, '#FFE066', 8, { speedMin: 60, speedMax: 190, sizeMax: 4 });
          }

          // YELLOW + BLUE: Emerald Bloom
          if (combo === 'blue-yellow' && canTrigger(pairCooldowns, `bloom-${pKey}`, 560, now)) {
            recordDiscovery('yellow-blue');
            playReactionSound('yellow-blue');
            a.pulse = 0.85;
            b.pulse = 0.85;
            a.calmTimer = 1.3;
            b.calmTimer = 1.3;
            if (a !== draggedShape) {
              a.vx *= 0.45;
              a.vy *= 0.45;
            }
            if (b !== draggedShape) {
              b.vx *= 0.45;
              b.vy *= 0.45;
            }
            spawnRing(mx, my, '#26A66A', 18, 130, 3.2, 0.85);
            spawnRing(mx, my, 'rgba(38, 166, 106, 0.45)', 10, 88, 2, 0.65);
            spawnBurst(mx, my, '#26A66A', 12, {
              kind: 'petal',
              speedMin: 35,
              speedMax: 115,
              sizeMin: 4,
              sizeMax: 7,
              upward: 28,
              life: 1.05,
            });
          }
        }
      }
    }

    // Blue tide gentle pull on nearby non-blue shapes
    for (const pool of bluePairs) {
      for (const s of shapes) {
        if (s.type === 'blue' || s === draggedShape) continue;
        const dx = pool.mx - s.x;
        const dy = pool.my - s.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 32 && dist < 210) {
          const force = (1 - dist / 210) * 115 * pool.strength;
          s.vx += (dx / dist) * force * dt;
          s.vy += (dy / dist) * force * dt;
        }
      }
    }

    // 3. Special Triad Interaction: Red + Yellow + Blue close together -> Prism Harmony!
    const reds = shapes.filter((s) => s.type === 'red');
    const yellows = shapes.filter((s) => s.type === 'yellow');
    const blues = shapes.filter((s) => s.type === 'blue');
    const triadDist = 175;

    for (const r of reds) {
      for (const y of yellows) {
        if (Math.hypot(r.x - y.x, r.y - y.y) > triadDist) continue;
        for (const b of blues) {
          if (Math.hypot(r.x - b.x, r.y - b.y) > triadDist) continue;
          if (Math.hypot(y.x - b.x, y.y - b.y) > triadDist) continue;

          activeTriads.push({ r, y, b });
          const tKey = `${r.id}-${y.id}-${b.id}`;
          if (canTrigger(triadCooldowns, tKey, 1500, now)) {
            recordDiscovery('triad');
            playReactionSound('triad');
            r.pulse = 1;
            y.pulse = 1;
            b.pulse = 1;
            const cx = (r.x + y.x + b.x) / 3;
            const cy = (r.y + y.y + b.y) / 3;
            spawnRing(cx, cy, '#8C4AE2', 20, 150, 3.2, 0.9);
            spawnRing(cx, cy, '#F57C20', 14, 118, 2.5, 0.72);
            spawnRing(cx, cy, '#26A66A', 8, 86, 2, 0.58);

            const prismColors = ['#E24A3B', '#F57C20', '#F2B807', '#26A66A', '#2B6BE4', '#8C4AE2'];
            prismColors.forEach((col) => {
              spawnBurst(cx, cy, col, 4, {
                kind: 'confetti',
                speedMin: 65,
                speedMax: 210,
                sizeMin: 3.5,
                sizeMax: 6.5,
                life: 1.0,
              });
            });
          }
        }
      }
    }

    // 4. Update rings & particles
    for (let i = rings.length - 1; i >= 0; i--) {
      rings[i].age += dt;
      if (rings[i].age >= rings[i].duration) rings.splice(i, 1);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        particles.splice(i, 1);
        continue;
      }
      p.vx *= Math.pow(0.95, dt * 60);
      p.vy *= Math.pow(0.95, dt * 60);
      if (p.kind === 'petal' || p.kind === 'confetti') {
        p.vy += 26 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
    }
  }

  // --- Rendering ---
  function drawRoundedTriangle(cx, cy, radius) {
    const pts = [];
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      pts.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius });
    }
    const corner = radius * 0.24;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const prev = pts[(i + 2) % 3];
      const curr = pts[i];
      const next = pts[(i + 1) % 3];

      const v1x = prev.x - curr.x;
      const v1y = prev.y - curr.y;
      const l1 = Math.hypot(v1x, v1y);
      const v2x = next.x - curr.x;
      const v2y = next.y - curr.y;
      const l2 = Math.hypot(v2x, v2y);

      const p1x = curr.x + (v1x / l1) * corner;
      const p1y = curr.y + (v1y / l1) * corner;
      const p2x = curr.x + (v2x / l2) * corner;
      const p2y = curr.y + (v2y / l2) * corner;

      if (i === 0) ctx.moveTo(p1x, p1y);
      else ctx.lineTo(p1x, p1y);
      ctx.quadraticCurveTo(curr.x, curr.y, p2x, p2y);
    }
    ctx.closePath();
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawLinks(now) {
    for (const link of activeLinks) {
      const { a, b, strength, type } = link;

      if (type === 'orbit') {
        // Luminous violet swirling ribbon
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const curve = Math.sin(now * 0.005 + a.id) * 28 * strength;
        const cx = mx - dy * 0.16 + curve;
        const cy = my + dx * 0.16 + curve;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(cx, cy, b.x, b.y);
        ctx.strokeStyle = `rgba(140, 74, 226, ${0.18 + strength * 0.48})`;
        ctx.lineWidth = 2 + strength * 3;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Orbiting violet glint dot traveling along curve
        const t = (now * 0.0018 + (a.id % 5) * 0.2) % 1;
        const inv = 1 - t;
        const gx = inv * inv * a.x + 2 * inv * t * cx + t * t * b.x;
        const gy = inv * inv * a.y + 2 * inv * t * cy + t * t * b.y;
        ctx.fillStyle = '#8C4AE2';
        ctx.beginPath();
        ctx.arc(gx, gy, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (type === 'spark') {
        // Crackling golden lightning chain
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        const steps = 6;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const px = -dy / len;
        const py = dx / len;
        for (let i = 1; i < steps; i++) {
          const frac = i / steps;
          const jitter = Math.sin(now * 0.032 + i * 3.1 + a.id) * 11 * strength;
          ctx.lineTo(a.x + dx * frac + px * jitter, a.y + dy * frac + py * jitter);
        }
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = `rgba(242, 184, 7, ${0.28 + strength * 0.65})`;
        ctx.lineWidth = 2.2 + strength * 1.8;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
      } else if (type === 'tide') {
        // Translucent cerulean liquid bridge
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const px = (-dy / len) * (12 * strength + 4);
        const py = (dx / len) * (12 * strength + 4);
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(a.x + px, a.y + py);
        ctx.quadraticCurveTo(mx, my, b.x + px, b.y + py);
        ctx.lineTo(b.x - px, b.y - py);
        ctx.quadraticCurveTo(mx, my, a.x - px, a.y - py);
        ctx.closePath();
        ctx.fillStyle = `rgba(43, 107, 228, ${0.08 + strength * 0.14})`;
        ctx.fill();
        ctx.restore();
      }
    }

    // Prismatic Triad Triangles
    for (const tri of activeTriads) {
      ctx.save();
      const grad = ctx.createLinearGradient(tri.r.x, tri.r.y, tri.b.x, tri.b.y);
      grad.addColorStop(0, 'rgba(226, 74, 59, 0.28)');
      grad.addColorStop(0.5, 'rgba(242, 184, 7, 0.28)');
      grad.addColorStop(1, 'rgba(43, 107, 228, 0.28)');

      ctx.beginPath();
      ctx.moveTo(tri.r.x, tri.r.y);
      ctx.lineTo(tri.y.x, tri.y.y);
      ctx.lineTo(tri.b.x, tri.b.y);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(31, 29, 26, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawRings() {
    for (const ring of rings) {
      const t = ring.age / ring.duration;
      const eased = 1 - Math.pow(1 - t, 3);
      const radius = ring.startR + (ring.maxR - ring.startR) * eased;
      const alpha = (1 - t) * 0.85;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = Math.max(0.8, ring.lineWidth * (1 - t * 0.55));
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of particles) {
      const t = p.age / p.life;
      const alpha = 1 - t;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;

      if (p.kind === 'petal') {
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.quadraticCurveTo(p.size * 0.75, 0, 0, p.size);
        ctx.quadraticCurveTo(-p.size * 0.75, 0, 0, -p.size);
        ctx.fill();
      } else if (p.kind === 'confetti') {
        const s = p.size * (1 - t * 0.25);
        ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (1 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawShape(s) {
    const spec = SHAPE_TYPES[s.type];

    // Draw motion / supercharge / orbit trail
    if (s.trail.length > 1) {
      for (let i = 0; i < s.trail.length; i++) {
        const pt = s.trail[i];
        const frac = (i + 1) / s.trail.length;
        ctx.save();
        ctx.globalAlpha = frac * 0.24;
        ctx.fillStyle = pt.supercharged ? '#F57C20' : pt.orbit ? '#8C4AE2' : spec.fill;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, s.r * 0.34 * frac, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.scale(s.scale, s.scale);

    // Hover / Drag tactile halo
    if (s === draggedShape || s === hoveredShape) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, s.r + 9, 0, Math.PI * 2);
      ctx.strokeStyle = s === draggedShape ? 'rgba(31, 29, 26, 0.26)' : 'rgba(31, 29, 26, 0.13)';
      ctx.lineWidth = s === draggedShape ? 2.2 : 1.6;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.restore();
    }

    // Supercharged orange aura
    if (s.supercharged > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.45, s.supercharged * 0.35);
      ctx.fillStyle = '#F57C20';
      ctx.beginPath();
      ctx.arc(0, 0, s.r + 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Calm green aura
    if (s.calmTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.32, s.calmTimer * 0.28);
      ctx.fillStyle = '#26A66A';
      ctx.beginPath();
      ctx.arc(0, 0, s.r + 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Soft tactile drop shadow on studio paper
    ctx.shadowColor = spec.shadow;
    ctx.shadowBlur = s === draggedShape ? 22 : 14;
    ctx.shadowOffsetY = s === draggedShape ? 10 : 5;

    if (s.type === 'red') {
      // Red Circle with breathing concentric inner ring
      const breathe = 1 + Math.sin(s.phase) * 0.025;
      ctx.scale(breathe, breathe);
      ctx.fillStyle = spec.fill;
      ctx.beginPath();
      ctx.arc(0, 0, s.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowColor = 'transparent';
      // Crisp specular highlight
      ctx.fillStyle = spec.highlight;
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.arc(-s.r * 0.28, -s.r * 0.28, s.r * 0.24, 0, Math.PI * 2);
      ctx.fill();

      // Expressive inner pulse ring
      ctx.globalAlpha = 1;
      ctx.strokeStyle = spec.inner;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, s.r * (0.46 + Math.sin(s.phase) * 0.05), 0, Math.PI * 2);
      ctx.stroke();
    } else if (s.type === 'yellow') {
      // Yellow Rounded Triangle
      ctx.rotate(s.angle);
      ctx.fillStyle = s.supercharged > 0 ? '#FA9B16' : spec.fill;
      drawRoundedTriangle(0, 0, s.r * 1.18);
      ctx.fill();

      ctx.shadowColor = 'transparent';
      // Inner geometric spark dot pointing toward apex
      ctx.fillStyle = spec.inner;
      ctx.beginPath();
      ctx.arc(0, -s.r * 0.16, s.r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (s.type === 'blue') {
      // Blue Soft-Cornered Square
      ctx.rotate(s.angle * 0.35);
      const size = s.r * 1.72;
      const half = size * 0.5;
      ctx.fillStyle = spec.fill;
      drawRoundedRect(-half, -half, size, size, 12);
      ctx.fill();

      ctx.shadowColor = 'transparent';
      // Calm nested inner frame
      const innerSize = size * (0.48 + Math.sin(s.phase * 0.7) * 0.03);
      ctx.strokeStyle = spec.inner;
      ctx.lineWidth = 2.2;
      drawRoundedRect(-innerSize * 0.5, -innerSize * 0.5, innerSize, innerSize, 5);
      ctx.stroke();
    }

    ctx.restore();
  }

  function render(now) {
    ctx.clearRect(0, 0, width, height);
    drawLinks(now);
    drawRings();
    for (const s of shapes) {
      drawShape(s);
    }
    drawParticles();
  }

  // --- Main Animation Loop ---
  let lastFrame = performance.now();
  function loop(now) {
    const dt = Math.min(0.033, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    stepPhysics(dt, now);
    render(now);
    requestAnimationFrame(loop);
  }

  // --- Hit Testing & Pointer Events ---
  function findShapeAt(x, y) {
    for (let i = shapes.length - 1; i >= 0; i--) {
      const s = shapes[i];
      if (Math.hypot(x - s.x, y - s.y) <= s.r + 6) {
        return s;
      }
    }
    return null;
  }

  function getCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return; // Handled by contextmenu
    ensureAudio();
    markInteracted();

    const pos = getCanvasCoords(e);
    const hit = findShapeAt(pos.x, pos.y);
    const now = performance.now();

    if (hit) {
      // Double-click pops the shape cleanly
      if (lastClickShapeId === hit.id && now - lastClickTime < 300) {
        popShape(hit);
        lastClickShapeId = null;
        return;
      }
      lastClickShapeId = hit.id;
      lastClickTime = now;

      // Bring dragged shape to front
      const idx = shapes.indexOf(hit);
      if (idx !== -1) {
        shapes.splice(idx, 1);
        shapes.push(hit);
      }

      draggedShape = hit;
      dragOffset.x = hit.x - pos.x;
      dragOffset.y = hit.y - pos.y;
      hit.vx = 0;
      hit.vy = 0;
      pointerTrail = [{ x: pos.x, y: pos.y, t: now }];
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('is-dragging');
      canvas.classList.remove('is-hovering');
    } else {
      // Spawn active shape with a tiny playful nudge
      createShape(
        selectedType,
        pos.x,
        pos.y,
        (Math.random() - 0.5) * 45,
        (Math.random() - 0.5) * 45
      );
      lastClickShapeId = null;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const pos = getCanvasCoords(e);
    if (draggedShape) {
      const now = performance.now();
      draggedShape.x = Math.max(draggedShape.r + 8, Math.min(width - draggedShape.r - 8, pos.x + dragOffset.x));
      draggedShape.y = Math.max(draggedShape.r + 8, Math.min(height - draggedShape.r - 96, pos.y + dragOffset.y));
      pointerTrail.push({ x: pos.x, y: pos.y, t: now });
      if (pointerTrail.length > 6) pointerTrail.shift();
    } else {
      const hit = findShapeAt(pos.x, pos.y);
      hoveredShape = hit;
      canvas.classList.toggle('is-hovering', Boolean(hit));
    }
  });

  function releaseDrag(e) {
    if (!draggedShape) return;
    if (pointerTrail.length >= 2) {
      const first = pointerTrail[0];
      const last = pointerTrail[pointerTrail.length - 1];
      const dtSec = Math.max(0.016, (last.t - first.t) / 1000);
      draggedShape.vx = Math.max(-520, Math.min(520, ((last.x - first.x) / dtSec) * 0.72));
      draggedShape.vy = Math.max(-520, Math.min(520, ((last.y - first.y) / dtSec) * 0.72));
    }
    if (e && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    draggedShape = null;
    pointerTrail = [];
    canvas.classList.remove('is-dragging');
  }

  canvas.addEventListener('pointerup', releaseDrag);
  canvas.addEventListener('pointercancel', releaseDrag);

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const pos = getCanvasCoords(e);
    const hit = findShapeAt(pos.x, pos.y);
    if (hit) {
      ensureAudio();
      markInteracted();
      popShape(hit);
    }
  });

  // --- Controls & Keyboard Shortcuts ---
  function selectShapeType(type) {
    selectedType = type;
    shapeBtns.forEach((btn) => {
      const active = btn.dataset.shape === type;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }

  shapeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      ensureAudio();
      selectShapeType(btn.dataset.shape);
    });
  });

  btnTrio.addEventListener('click', () => {
    ensureAudio();
    markInteracted();
    spawnTrio(
      width * (0.38 + Math.random() * 0.24),
      height * (0.36 + Math.random() * 0.2)
    );
  });

  btnGravity.addEventListener('click', () => {
    ensureAudio();
    gravityEnabled = !gravityEnabled;
    btnGravity.classList.toggle('is-on', gravityEnabled);
    btnGravity.setAttribute('aria-pressed', String(gravityEnabled));
  });

  btnSound.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    btnSound.classList.toggle('is-on', soundEnabled);
    btnSound.setAttribute('aria-pressed', String(soundEnabled));
    iconSoundOn.style.display = soundEnabled ? '' : 'none';
    iconSoundOff.style.display = soundEnabled ? 'none' : '';
    if (soundEnabled) {
      ensureAudio();
      playTone(523.25, 0.14, 'sine', 0.05);
    }
  });

  btnClear.addEventListener('click', () => {
    ensureAudio();
    shapes.forEach((s) => {
      spawnBurst(s.x, s.y, SHAPE_TYPES[s.type].fill, 6, { speedMin: 40, speedMax: 140 });
    });
    shapes = [];
    activeLinks = [];
    activeTriads = [];
    updateCounter();
  });

  btnGuide.addEventListener('click', () => {
    const isOpen = guidePanel.classList.toggle('is-open');
    btnGuide.setAttribute('aria-expanded', String(isOpen));
  });

  // Close guide when clicking outside it on the canvas
  document.addEventListener('pointerdown', (e) => {
    if (
      guidePanel.classList.contains('is-open') &&
      !guidePanel.contains(e.target) &&
      !btnGuide.contains(e.target)
    ) {
      guidePanel.classList.remove('is-open');
      btnGuide.setAttribute('aria-expanded', 'false');
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === '1') selectShapeType('red');
    else if (e.key === '2') selectShapeType('yellow');
    else if (e.key === '3') selectShapeType('blue');
    else if (e.key === ' ') {
      e.preventDefault();
      btnTrio.click();
    } else if (e.key.toLowerCase() === 'g') {
      btnGravity.click();
    } else if (e.key.toLowerCase() === 'm') {
      btnSound.click();
    } else if (e.key.toLowerCase() === 'c') {
      btnClear.click();
    } else if (e.key === '?' || e.key.toLowerCase() === 'r') {
      btnGuide.click();
    }
  });

  // --- Resize Handling ---
  function resizeCanvas() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    for (const s of shapes) {
      s.x = Math.max(s.r + 12, Math.min(width - s.r - 12, s.x));
      s.y = Math.max(s.r + 24, Math.min(height - s.r - 104, s.y));
    }
  }

  window.addEventListener('resize', resizeCanvas);

  // --- Boot ---
  resizeCanvas();
  // Start with one playful starter trio on canvas (silently before first user gesture)
  soundEnabled = false;
  spawnTrio(width * 0.5, height * 0.46);
  soundEnabled = true;
  requestAnimationFrame(loop);
})();
