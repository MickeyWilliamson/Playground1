/**
 * Primal Color — Application Entrypoint, Fixed-Timestep Loop & UI Glue
 */

import {
  AI_PERSONALITIES,
  COLORS,
  FACTION_LABELS,
  SIM_CONFIG,
} from './config.js';
import { MAPS } from './sim/maps.js';
import { GameSim } from './sim/gameSim.js';
import { PointerController } from './input/pointerController.js';
import { ParticleSystem } from './render/particles.js';
import { CanvasRenderer } from './render/canvasRenderer.js';
import { SynthAudio } from './audio/synthAudio.js';

const SPEEDS = [1, 1.5, 2];

const state = {
  playerFaction: 'red',
  mapId: MAPS[0].id,
  difficulty: 'normal',
  gameSpeed: 1,
  screen: 'start', // 'start' | 'playing' | 'paused' | 'gameover'
  settingsOpenedFrom: 'start',
  sim: null,
  accumulator: 0,
  lastFrameTime: 0,
  toastTimer: null,
};

// DOM References
const canvas = document.getElementById('game-canvas');
const hudEl = document.getElementById('hud');
const hudMapNameEl = document.getElementById('hud-map-name');
const hudTimerEl = document.getElementById('hud-timer');
const barRedEl = document.getElementById('bar-red');
const barYellowEl = document.getElementById('bar-yellow');
const barBlueEl = document.getElementById('bar-blue');
const countRedEl = document.getElementById('count-red');
const countYellowEl = document.getElementById('count-yellow');
const countBlueEl = document.getElementById('count-blue');
const controlHintEl = document.getElementById('control-hint');
const eventToastEl = document.getElementById('event-toast');

const screenStartEl = document.getElementById('screen-start');
const screenSettingsEl = document.getElementById('screen-settings');
const screenGameoverEl = document.getElementById('screen-gameover');

const colorPickerEl = document.getElementById('color-picker');
const mapPickerEl = document.getElementById('map-picker');
const difficultyPickerEl = document.getElementById('difficulty-picker');
const speedPickerEl = document.getElementById('speed-picker');

const btnPlay = document.getElementById('btn-play');
const btnStartSettings = document.getElementById('btn-start-settings');
const btnSpeed = document.getElementById('btn-speed');
const btnMute = document.getElementById('btn-mute');
const btnPause = document.getElementById('btn-pause');
const btnCloseSettings = document.getElementById('btn-close-settings');
const btnResume = document.getElementById('btn-resume');
const btnRestartMatch = document.getElementById('btn-restart-match');
const btnBackSetup = document.getElementById('btn-back-setup');
const btnRematch = document.getElementById('btn-rematch');
const btnGameoverSetup = document.getElementById('btn-gameover-setup');

const sliderVolume = document.getElementById('slider-volume');
const labelVolume = document.getElementById('label-volume');

const gameoverBadgeEl = document.getElementById('gameover-badge');
const gameoverTitleEl = document.getElementById('gameover-title');
const gameoverSubEl = document.getElementById('gameover-sub');
const statTimeEl = document.getElementById('stat-time');
const statCapturesEl = document.getElementById('stat-captures');
const statClashesEl = document.getElementById('stat-clashes');
const cpuRevealEl = document.getElementById('cpu-reveal');

// Core Engine Systems
const particles = new ParticleSystem();
const renderer = new CanvasRenderer(canvas, particles);
const audio = new SynthAudio();
const pointer = new PointerController(
  canvas,
  () => (state.screen === 'playing' ? state.sim : null),
  (cx, cy) => renderer.screenToArena(cx, cy),
  {
    onSelectAdd: (chainCount) => audio.playSelectTick(chainCount),
  }
);

function setAccentColor(faction) {
  document.documentElement.style.setProperty('--accent', COLORS[faction] || COLORS.red);
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function showToast(text, accentColor = COLORS.white) {
  eventToastEl.textContent = text;
  eventToastEl.style.borderColor = accentColor;
  eventToastEl.style.boxShadow = `4px 4px 0 ${accentColor}`;
  eventToastEl.classList.remove('hidden');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    eventToastEl.classList.add('hidden');
  }, 2400);
}

/**
 * Generates geometric SVG mini-map thumbnails for the 3 arenas on the Start screen.
 */
function buildMapPicker() {
  mapPickerEl.innerHTML = '';
  const slotColors = [COLORS.red, COLORS.yellow, COLORS.blue];

  MAPS.forEach((m) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `map-card${m.id === state.mapId ? ' active' : ''}`;
    btn.dataset.mapId = m.id;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(m.id === state.mapId));

    const obsSvg = m.obstacles
      .map(
        (o) =>
          `<line x1="${o.ax / 10}" y1="${o.ay / 10}" x2="${o.bx / 10}" y2="${o.by / 10}" stroke="#9A9A9A" stroke-width="5" stroke-linecap="round" />`
      )
      .join('');

    const towerSvg = m.towers
      .map((t) => {
        const fill = t.slot !== null ? slotColors[t.slot] : '#808080';
        const r = t.slot !== null ? 5.2 : 4.2;
        return `<circle cx="${t.x / 10}" cy="${t.y / 10}" r="${r}" fill="${fill}" />`;
      })
      .join('');

    btn.innerHTML = `
      <svg class="map-preview-svg" viewBox="0 0 100 100" aria-hidden="true">
        ${obsSvg}
        ${towerSvg}
      </svg>
      <span class="map-card-name">${m.name}</span>
      <span class="map-card-meta">${m.subtitle}</span>
    `;

    btn.addEventListener('click', () => {
      state.mapId = m.id;
      updateMapSelectionUI();
      createPreviewSim();
    });
    mapPickerEl.appendChild(btn);
  });
}

function updateMapSelectionUI() {
  mapPickerEl.querySelectorAll('.map-card').forEach((card) => {
    const active = card.dataset.mapId === state.mapId;
    card.classList.toggle('active', active);
    card.setAttribute('aria-checked', String(active));
  });
}

function updateColorSelectionUI() {
  setAccentColor(state.playerFaction);
  colorPickerEl.querySelectorAll('.color-btn').forEach((btn) => {
    const active = btn.dataset.color === state.playerFaction;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
  });
}

function updateDifficultySelectionUI() {
  difficultyPickerEl.querySelectorAll('.seg-btn').forEach((btn) => {
    const active = btn.dataset.difficulty === state.difficulty;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
  });
}

function updateSpeedUI() {
  btnSpeed.textContent = `${state.gameSpeed}×`;
  speedPickerEl.querySelectorAll('.mini-seg-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.speed) === state.gameSpeed);
  });
}

function createPreviewSim() {
  // Renders the chosen map live behind the start screen (orbiting idle preview)
  particles.clear();
  state.sim = new GameSim({
    playerFaction: state.playerFaction,
    mapId: state.mapId,
    difficulty: state.difficulty,
  });
  // Keep preview peaceful (disable AI while on setup screen)
  state.sim.ai.step = () => {};
}

function startMatch() {
  particles.clear();
  pointer.reset();
  state.sim = new GameSim({
    playerFaction: state.playerFaction,
    mapId: state.mapId,
    difficulty: state.difficulty,
  });
  state.accumulator = 0;
  state.screen = 'playing';

  hudMapNameEl.textContent = state.sim.mapDef.name;
  hudEl.classList.remove('hidden');
  screenStartEl.classList.add('hidden');
  screenSettingsEl.classList.add('hidden');
  screenGameoverEl.classList.add('hidden');
  controlHintEl.classList.remove('hidden');
  controlHintEl.style.opacity = '1';

  renderer.resize();
  syncHud();
}

function openStartScreen() {
  pointer.reset();
  state.screen = 'start';
  hudEl.classList.add('hidden');
  controlHintEl.classList.add('hidden');
  screenSettingsEl.classList.add('hidden');
  screenGameoverEl.classList.add('hidden');
  screenStartEl.classList.remove('hidden');
  createPreviewSim();
  renderer.resize();
}

function openSettings(from) {
  state.settingsOpenedFrom = from;
  if (from === 'playing') {
    state.screen = 'paused';
    pointer.reset();
  }
  const inMatch = from === 'playing';
  btnResume.classList.toggle('hidden', !inMatch);
  btnRestartMatch.classList.toggle('hidden', !inMatch);
  btnBackSetup.classList.toggle('hidden', !inMatch);
  screenSettingsEl.classList.remove('hidden');
}

function closeSettings() {
  screenSettingsEl.classList.add('hidden');
  if (state.settingsOpenedFrom === 'playing') {
    state.screen = 'playing';
    state.lastFrameTime = performance.now();
  }
}

function showGameOver() {
  state.screen = 'gameover';
  pointer.reset();
  controlHintEl.classList.add('hidden');

  const isWin = state.sim.status === 'victory';
  gameoverBadgeEl.textContent = isWin ? 'VICTORY' : 'DEFEAT';
  gameoverBadgeEl.style.background = isWin ? COLORS[state.playerFaction] : COLORS.gray;
  gameoverTitleEl.textContent = isWin ? 'ARENA CONQUERED' : 'OUTMANEUVERED';
  gameoverSubEl.textContent = isWin
    ? 'All rival towers and active troops have been eliminated.'
    : 'Your last tower and in-flight forces fell.';

  statTimeEl.textContent = formatTime(state.sim.elapsed);
  statCapturesEl.textContent = String(state.sim.stats.capturesByPlayer);
  statClashesEl.textContent = String(state.sim.stats.clashes);

  // Reveal the two randomized CPU personalities
  cpuRevealEl.innerHTML = '';
  for (const [fac, persId] of Object.entries(state.sim.cpuPersonalities)) {
    const pill = document.createElement('span');
    pill.className = 'cpu-pill';
    pill.style.borderColor = COLORS[fac];
    const pLabel = AI_PERSONALITIES[persId]?.label || persId;
    pill.textContent = `${FACTION_LABELS[fac]} CPU · ${pLabel}`;
    cpuRevealEl.appendChild(pill);
  }

  screenGameoverEl.classList.remove('hidden');
}

function syncHud() {
  if (!state.sim) return;
  hudTimerEl.textContent = formatTime(state.sim.elapsed);

  const summary = state.sim.getFactionSummary();
  const r = summary.red.troops;
  const y = summary.yellow.troops;
  const b = summary.blue.troops;
  const total = Math.max(1, r + y + b);

  barRedEl.style.width = `${(r / total) * 100}%`;
  barYellowEl.style.width = `${(y / total) * 100}%`;
  barBlueEl.style.width = `${(b / total) * 100}%`;

  countRedEl.textContent = `${r}`;
  countYellowEl.textContent = `${y}`;
  countBlueEl.textContent = `${b}`;

  if (state.sim.stats.wavesSentByPlayer > 0 && !controlHintEl.classList.contains('hidden')) {
    controlHintEl.style.opacity = '0';
    setTimeout(() => {
      if (state.sim && state.sim.stats.wavesSentByPlayer > 0) {
        controlHintEl.classList.add('hidden');
      }
    }, 320);
  }
}

// Event Wiring
colorPickerEl.querySelectorAll('.color-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.playerFaction = btn.dataset.color;
    updateColorSelectionUI();
    createPreviewSim();
  });
});

difficultyPickerEl.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.difficulty = btn.dataset.difficulty;
    updateDifficultySelectionUI();
  });
});

speedPickerEl.querySelectorAll('.mini-seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.gameSpeed = Number(btn.dataset.speed) || 1;
    updateSpeedUI();
  });
});

btnPlay.addEventListener('click', startMatch);
btnStartSettings.addEventListener('click', () => openSettings('start'));
btnPause.addEventListener('click', () => openSettings('playing'));
btnCloseSettings.addEventListener('click', closeSettings);
btnResume.addEventListener('click', closeSettings);
btnRestartMatch.addEventListener('click', startMatch);
btnBackSetup.addEventListener('click', openStartScreen);
btnRematch.addEventListener('click', startMatch);
btnGameoverSetup.addEventListener('click', openStartScreen);

btnSpeed.addEventListener('click', () => {
  const idx = SPEEDS.indexOf(state.gameSpeed);
  state.gameSpeed = SPEEDS[(idx + 1) % SPEEDS.length];
  updateSpeedUI();
});

btnMute.addEventListener('click', () => {
  audio.setMuted(!audio.muted);
  btnMute.classList.toggle('muted', audio.muted);
});

sliderVolume.addEventListener('input', () => {
  const pct = Number(sliderVolume.value);
  labelVolume.textContent = `${pct}%`;
  audio.setVolume(pct / 100);
  if (pct > 0 && audio.muted) {
    audio.setMuted(false);
    btnMute.classList.remove('muted');
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
    if (state.screen === 'playing') openSettings('playing');
    else if (state.screen === 'paused') closeSettings();
  } else if ((e.key === 'm' || e.key === 'M') && state.screen === 'playing') {
    audio.setMuted(!audio.muted);
    btnMute.classList.toggle('muted', audio.muted);
  } else if ((e.key === 'r' || e.key === 'R') && state.screen === 'playing') {
    startMatch();
  }
});

window.addEventListener('resize', () => renderer.resize());

// Main 60Hz Fixed-Timestep Loop
function frame(now) {
  if (!state.lastFrameTime) state.lastFrameTime = now;
  const rawDt = Math.min(0.05, Math.max(0, (now - state.lastFrameTime) / 1000));
  state.lastFrameTime = now;

  if (state.screen === 'playing' && state.sim) {
    state.accumulator += rawDt * state.gameSpeed;
    const fixedDt = SIM_CONFIG.fixedDt;

    let substeps = 0;
    while (state.accumulator >= fixedDt && substeps < 6) {
      state.sim.step(fixedDt);
      state.accumulator -= fixedDt;
      substeps++;

      const events = state.sim.drainEvents();
      if (events.length > 0) {
        particles.ingestEvents(events);
        audio.ingestEvents(events, state.playerFaction);

        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          if (ev.type === 'eliminated' && ev.faction !== state.playerFaction) {
            showToast(`${FACTION_LABELS[ev.faction]} Eliminated!`, COLORS[ev.faction]);
          } else if (ev.type === 'game_over') {
            showGameOver();
          }
        }
      }
    }

    particles.step(rawDt * state.gameSpeed);
    syncHud();
  } else if (state.screen === 'start' && state.sim) {
    // Gentle idle orbit preview behind the setup modal
    state.sim.step(Math.min(rawDt, SIM_CONFIG.fixedDt));
    state.sim.drainEvents();
  } else if (state.screen === 'gameover') {
    particles.step(rawDt);
  }

  const dragState = state.screen === 'playing' ? pointer.getDragVisualState() : null;
  renderer.render(state.sim, dragState, rawDt);

  requestAnimationFrame(frame);
}

// Initialize
buildMapPicker();
updateColorSelectionUI();
updateDifficultySelectionUI();
updateSpeedUI();
createPreviewSim();
renderer.resize();
requestAnimationFrame(frame);
