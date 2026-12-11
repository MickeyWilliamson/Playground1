/**
 * Primal Color 2.0 — Local Progression & Star Rating Persistence
 * Safe in both browser (localStorage) and headless Node.js environments.
 */

export const PROGRESS_STORAGE_KEY = 'primal_color_progress_v2';

function createEmptyProgress() {
  return {
    version: 2,
    tutorialCompleted: false,
    onboardingSeen: false,
    maps: {},
    daily: {
      completedDates: {},
      streak: 0,
      bestStreak: 0,
      lastCompletedDate: null,
    },
    totals: {
      matches: 0,
      wins: 0,
      captures: 0,
      upgrades: 0,
      overdrives: 0,
    },
  };
}

function getStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Storage access blocked (private browsing / sandbox)
  }
  return null;
}

export function loadProgress() {
  const storage = getStorage();
  if (!storage) return createEmptyProgress();
  try {
    const raw = storage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return createEmptyProgress();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createEmptyProgress();
    const dailyRaw = parsed.daily && typeof parsed.daily === 'object' ? parsed.daily : {};
    return {
      version: 2,
      tutorialCompleted: Boolean(parsed.tutorialCompleted),
      onboardingSeen: Boolean(parsed.onboardingSeen || parsed.tutorialCompleted),
      maps: parsed.maps && typeof parsed.maps === 'object' ? parsed.maps : {},
      daily: {
        completedDates:
          dailyRaw.completedDates && typeof dailyRaw.completedDates === 'object'
            ? dailyRaw.completedDates
            : {},
        streak: Number(dailyRaw.streak) || 0,
        bestStreak: Number(dailyRaw.bestStreak) || 0,
        lastCompletedDate:
          typeof dailyRaw.lastCompletedDate === 'string' ? dailyRaw.lastCompletedDate : null,
      },
      totals: {
        matches: Number(parsed.totals?.matches) || 0,
        wins: Number(parsed.totals?.wins) || 0,
        captures: Number(parsed.totals?.captures) || 0,
        upgrades: Number(parsed.totals?.upgrades) || 0,
        overdrives: Number(parsed.totals?.overdrives) || 0,
      },
    };
  } catch {
    return createEmptyProgress();
  }
}

function saveProgress(progress) {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Quota exceeded or disabled
  }
}

export function hasCompletedTutorial() {
  return Boolean(loadProgress().tutorialCompleted);
}

export function hasSeenOnboarding() {
  const p = loadProgress();
  return Boolean(p.onboardingSeen || p.tutorialCompleted || (p.totals?.matches || 0) > 0);
}

export function markOnboardingSeen() {
  const progress = loadProgress();
  if (!progress.onboardingSeen) {
    progress.onboardingSeen = true;
    saveProgress(progress);
  }
  return progress;
}

export function markTutorialCompleted() {
  const progress = loadProgress();
  if (!progress.tutorialCompleted || !progress.onboardingSeen) {
    progress.tutorialCompleted = true;
    progress.onboardingSeen = true;
    saveProgress(progress);
  }
  return progress;
}

function getPreviousDateKey(dateKey) {
  const [y, m, d] = String(dateKey || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  const py = dt.getUTCFullYear();
  const pm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const pd = String(dt.getUTCDate()).padStart(2, '0');
  return `${py}-${pm}-${pd}`;
}

export function getDailyStatus(dateKey) {
  const progress = loadProgress();
  const daily = progress.daily || {};
  const rec = dateKey ? daily.completedDates?.[dateKey] : null;
  const prevKey = getPreviousDateKey(dateKey);
  const streakActive =
    daily.lastCompletedDate === dateKey || daily.lastCompletedDate === prevKey;
  return {
    completed: Boolean(rec),
    stars: Number(rec?.stars) || 0,
    bestTimeSec: typeof rec?.bestTimeSec === 'number' ? rec.bestTimeSec : null,
    streak: streakActive ? Number(daily.streak) || 0 : 0,
    bestStreak: Number(daily.bestStreak) || 0,
  };
}

export function recordDailyVictory({ dateKey, stars = 1, elapsedSec = 0 } = {}) {
  const progress = loadProgress();
  if (!dateKey) return getDailyStatus(dateKey);
  const daily = progress.daily;
  const safeStars = Math.max(1, Math.min(3, Math.round(stars || 1)));
  const safeElapsed = Number(Math.max(0, Number(elapsedSec) || 0).toFixed(1));
  const prev = daily.completedDates[dateKey];
  const prevKey = getPreviousDateKey(dateKey);

  if (!prev) {
    if (daily.lastCompletedDate === prevKey) {
      daily.streak = (Number(daily.streak) || 0) + 1;
    } else if (daily.lastCompletedDate !== dateKey) {
      daily.streak = 1;
    }
    daily.lastCompletedDate = dateKey;
    if (daily.streak > (Number(daily.bestStreak) || 0)) {
      daily.bestStreak = daily.streak;
    }
    daily.completedDates[dateKey] = {
      stars: safeStars,
      bestTimeSec: safeElapsed,
    };
  } else {
    if (safeStars > (Number(prev.stars) || 0)) prev.stars = safeStars;
    if (prev.bestTimeSec == null || safeElapsed < prev.bestTimeSec) {
      prev.bestTimeSec = safeElapsed;
    }
  }

  saveProgress(progress);
  return getDailyStatus(dateKey);
}

export function getMapBest(progress, mapId) {
  const entry = progress?.maps?.[mapId];
  if (!entry) {
    return { stars: 0, bestTimeSec: null, wins: 0 };
  }
  return {
    stars: Number(entry.bestStars) || 0,
    bestTimeSec: typeof entry.bestTimeSec === 'number' ? entry.bestTimeSec : null,
    wins: Number(entry.wins) || 0,
  };
}

/**
 * Records a completed match result into localStorage and returns summary flags.
 */
export function recordMatchResult({
  mapId,
  difficulty = 'normal',
  victory = false,
  stars = 0,
  elapsedSec = 0,
  captures = 0,
  upgrades = 0,
  overdrives = 0,
} = {}) {
  const progress = loadProgress();
  const safeStars = victory ? Math.max(1, Math.min(3, Math.round(stars || 1))) : 0;
  const safeElapsed = Math.max(0, Number(elapsedSec) || 0);

  progress.onboardingSeen = true;
  progress.totals.matches += 1;
  progress.totals.captures += Math.max(0, Number(captures) || 0);
  progress.totals.upgrades += Math.max(0, Number(upgrades) || 0);
  progress.totals.overdrives += Math.max(0, Number(overdrives) || 0);

  let isNewBest = false;
  let bestTime = null;

  if (mapId && mapId !== 'random') {
    if (!progress.maps[mapId]) {
      progress.maps[mapId] = {
        bestStars: 0,
        bestTimeSec: null,
        wins: 0,
        difficulties: {},
      };
    }
    const mapRec = progress.maps[mapId];
    if (!mapRec.difficulties || typeof mapRec.difficulties !== 'object') {
      mapRec.difficulties = {};
    }
    if (!mapRec.difficulties[difficulty]) {
      mapRec.difficulties[difficulty] = {
        stars: 0,
        bestTimeSec: null,
        wins: 0,
      };
    }
    const diffRec = mapRec.difficulties[difficulty];

    if (victory) {
      progress.totals.wins += 1;
      mapRec.wins = (Number(mapRec.wins) || 0) + 1;
      diffRec.wins = (Number(diffRec.wins) || 0) + 1;

      if (safeStars > (Number(mapRec.bestStars) || 0)) {
        mapRec.bestStars = safeStars;
        isNewBest = true;
      }
      if (safeStars > (Number(diffRec.stars) || 0)) {
        diffRec.stars = safeStars;
      }

      if (mapRec.bestTimeSec === null || safeElapsed < mapRec.bestTimeSec) {
        mapRec.bestTimeSec = Number(safeElapsed.toFixed(1));
        isNewBest = true;
      }
      if (diffRec.bestTimeSec === null || safeElapsed < diffRec.bestTimeSec) {
        diffRec.bestTimeSec = Number(safeElapsed.toFixed(1));
      }
    }

    bestTime = mapRec.bestTimeSec;
  } else if (victory) {
    progress.totals.wins += 1;
  }

  saveProgress(progress);

  return {
    isNewBest,
    bestTime,
    stars: safeStars,
    progress,
  };
}

export const SETTINGS_STORAGE_KEY = 'primal_color_settings_v2';

const DEFAULT_SETTINGS = {
  sfxVolume: 0.55,
  ambientVolume: 0.45,
  hapticsEnabled: true,
  muted: false,
  backgroundStyle: 'vibrant', // 'vibrant' | 'minimal'
  colorblindMode: false,
  playerName: '',
};

export function loadSettings() {
  const storage = getStorage();
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SETTINGS };
    return {
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.sfxVolume))
          : DEFAULT_SETTINGS.sfxVolume,
      ambientVolume:
        typeof parsed.ambientVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.ambientVolume))
          : DEFAULT_SETTINGS.ambientVolume,
      hapticsEnabled:
        typeof parsed.hapticsEnabled === 'boolean'
          ? parsed.hapticsEnabled
          : DEFAULT_SETTINGS.hapticsEnabled,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
      backgroundStyle: parsed.backgroundStyle === 'minimal' ? 'minimal' : 'vibrant',
      colorblindMode: Boolean(parsed.colorblindMode),
      playerName: typeof parsed.playerName === 'string' ? parsed.playerName.slice(0, 14) : '',
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(partial = {}) {
  const next = {
    ...loadSettings(),
    ...partial,
  };
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

