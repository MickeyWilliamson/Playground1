/**
 * Primal Color 2.0 — Unified Zero-Friction Pointer Input Controller (Mouse + Mobile Touch)
 *
 * Supports:
 * - Single-tower & multi-tower chain-drag with generous magnetic snapping (dragSnapRadius = 84)
 * - Clean chain-drag backtracking (pops last chained tower) & return-to-origin full cancel
 * - Tap-to-Select -> Tap-to-Target (<16px move, <280ms) for effortless trackpad & touch play
 * - Double-tap friendly tower -> Upgrade (if eligible) or Select All Friendly Towers
 * - Floating canvas "▲ UPGRADE" pill direct click/tap (camera-upright via getScreenUpVector)
 * - Variable send fractions (50% / 75% / 100%, Shift-release = 100%, mouse wheel cycles)
 * - Persistent Supply / Rally Lines via right-click drag, hold-over-target (0.55s), or RALLY mode
 * - Right-click friendly tower (no drag) clears its rally or upgrades if no rally is set
 */

import { SIM_CONFIG } from '../config.js';

const TAP_MAX_DIST = 16;
const TAP_MAX_MS = 280;
const DOUBLE_TAP_MS = 340;
const UPGRADE_PILL_HALF_W = 46;
const UPGRADE_PILL_HALF_H = 24;

/**
 * Computes the camera-upright arena coordinates of a tower's floating ▲ UPGRADE pill.
 */
export function getUpgradePillPos(tower, upVec = { x: 0, y: -1 }) {
  const ux = Number.isFinite(upVec?.x) ? upVec.x : 0;
  const uy = Number.isFinite(upVec?.y) ? upVec.y : -1;
  const len = Math.hypot(ux, uy) || 1;
  const radius = Number.isFinite(tower?.radius) ? tower.radius : SIM_CONFIG.towerRadius;
  const dist = radius + 36;
  return {
    x: tower.x + (ux / len) * dist,
    y: tower.y + (uy / len) * dist,
  };
}

function detectInitialInputMode() {
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches
    ) {
      return 'touch';
    }
    if (typeof navigator !== 'undefined' && Number(navigator.maxTouchPoints) > 0) {
      return 'touch';
    }
  } catch {
    // Safe fallback in non-browser environments
  }
  return 'mouse';
}

export class PointerController {
  constructor(canvas, getSim, screenToArena, callbacks = {}) {
    this.canvas = canvas;
    this.getSim = getSim;
    this.screenToArena = screenToArena;
    this.callbacks = callbacks;

    this.inputMode = detectInitialInputMode();
    this.sendFraction = SIM_CONFIG.sendFraction;
    this.rallyMode = false;

    this.activePointerId = null;
    this.isDragging = false;
    this.isRightDrag = false;
    this.selectedTowerIds = []; // Active drag chain of friendly tower IDs
    this.tapSelectedIds = []; // Tap-to-select friendly tower IDs
    this._preDownTapSelectedIds = [];
    this.originTowerId = null;
    this.hoverTowerId = null;
    this.hoverUpgradeTowerId = null;
    this.snappedTargetId = null;
    this.cursor = { x: 0, y: 0 };

    this._pointerDownPos = { x: 0, y: 0 };
    this._pointerDownTime = 0;
    this._movedBeyondTap = false;
    this._hadChainInDrag = false;

    // Hold-to-rally tracking
    this._holdTargetId = null;
    this._holdStartTime = null;

    // Double-tap tracking
    this._lastTapTowerId = null;
    this._lastTapTime = 0;

    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onPointerCancel = this._onPointerCancel.bind(this);
    this._onContextMenu = this._onContextMenu.bind(this);
    this._onWheel = this._onWheel.bind(this);

    canvas.addEventListener('pointerdown', this._onPointerDown);
    canvas.addEventListener('contextmenu', this._onContextMenu);
    canvas.addEventListener('wheel', this._onWheel, { passive: false });
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', this._onPointerMove);
      window.addEventListener('pointerup', this._onPointerUp);
      window.addEventListener('pointercancel', this._onPointerCancel);
    }
  }

  destroy() {
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    this.canvas.removeEventListener('wheel', this._onWheel);
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', this._onPointerMove);
      window.removeEventListener('pointerup', this._onPointerUp);
      window.removeEventListener('pointercancel', this._onPointerCancel);
    }
    this._setCursor('default');
  }

  getInputMode() {
    return this.inputMode;
  }

  _syncInputModeFromEvent(e) {
    if (!e || !e.pointerType) return;
    const nextMode = e.pointerType === 'touch' ? 'touch' : 'mouse';
    if (nextMode !== this.inputMode) {
      this.inputMode = nextMode;
      this.callbacks.onInputModeChange?.(this.inputMode);
    }
  }

  _setCursor(cursor) {
    if (this.canvas && this.canvas.style) {
      this.canvas.style.cursor = cursor;
    }
  }

  _clearDragState() {
    this.activePointerId = null;
    this.isDragging = false;
    this.isRightDrag = false;
    this.selectedTowerIds = [];
    this.originTowerId = null;
    this.snappedTargetId = null;
    this._movedBeyondTap = false;
    this._hadChainInDrag = false;
    this._holdTargetId = null;
    this._holdStartTime = null;
    this._preDownTapSelectedIds = [];
  }

  clearSelection() {
    this.tapSelectedIds = [];
    this._clearDragState();
    this._setCursor('default');
  }

  reset() {
    this.tapSelectedIds = [];
    this.hoverTowerId = null;
    this.hoverUpgradeTowerId = null;
    this._lastTapTowerId = null;
    this._lastTapTime = 0;
    this._clearDragState();
    this._setCursor('default');
  }

  setSendFraction(fraction) {
    const allowed = SIM_CONFIG.sendFractions || [0.5, 0.75, 1.0];
    let best = allowed[0];
    let bestDiff = Infinity;
    for (let i = 0; i < allowed.length; i++) {
      const diff = Math.abs(allowed[i] - fraction);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = allowed[i];
      }
    }
    if (this.sendFraction !== best) {
      this.sendFraction = best;
      this.callbacks.onSendFractionChange?.(this.sendFraction);
      this.callbacks.onRatioChange?.(this.sendFraction);
    }
    return this.sendFraction;
  }

  cycleSendFraction(direction = 1) {
    const allowed = SIM_CONFIG.sendFractions || [0.5, 0.75, 1.0];
    const idx = allowed.indexOf(this.sendFraction);
    const nextIdx = ((idx === -1 ? 0 : idx) + (direction >= 0 ? 1 : -1) + allowed.length) % allowed.length;
    return this.setSendFraction(allowed[nextIdx]);
  }

  setRallyMode(enabled) {
    const next = Boolean(enabled);
    if (this.rallyMode !== next) {
      this.rallyMode = next;
      this.callbacks.onRallyModeChange?.(this.rallyMode);
    }
    return this.rallyMode;
  }

  toggleRallyMode() {
    return this.setRallyMode(!this.rallyMode);
  }

  selectAllFriendly() {
    const sim = this.getSim();
    if (!sim || sim.status !== 'playing') return 0;
    const owned = sim.towers.filter((t) => t.owner === sim.playerFaction);
    const ids = owned.map((t) => t.id);
    this.tapSelectedIds = ids;
    this._clearDragState();
    if (ids.length > 0) {
      this.callbacks.onSelectAdd?.(ids.length, owned[0]);
    }
    return ids.length;
  }

  upgradeSelectedOrHovered() {
    const sim = this.getSim();
    if (!sim || sim.status !== 'playing') return false;

    const candidates = [];
    if (this.tapSelectedIds.length > 0) {
      candidates.push(...this.tapSelectedIds);
    }
    if (this.hoverTowerId != null && !candidates.includes(this.hoverTowerId)) {
      candidates.push(this.hoverTowerId);
    }

    for (let i = 0; i < candidates.length; i++) {
      const id = candidates[i];
      if (sim.canUpgradeTower(sim.playerFaction, id)) {
        const ok = sim.upgradeTower(sim.playerFaction, id);
        if (ok) {
          this.callbacks.onUpgrade?.(id);
          return true;
        }
      }
    }
    return false;
  }

  _getScreenUpVector() {
    if (typeof this.callbacks.getScreenUpVector === 'function') {
      const v = this.callbacks.getScreenUpVector();
      if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) {
        const len = Math.hypot(v.x, v.y) || 1;
        return { x: v.x / len, y: v.y / len };
      }
    }
    return { x: 0, y: -1 };
  }

  _getUpgradeButtonInfo(sim) {
    if (!sim || sim.status !== 'playing' || this.isDragging) {
      return { tower: null, pos: null };
    }
    if (this.tapSelectedIds.length !== 1) {
      return { tower: null, pos: null };
    }
    const tower = sim.towersById.get(this.tapSelectedIds[0]);
    if (!tower || tower.owner !== sim.playerFaction || !tower.canUpgrade) {
      return { tower: null, pos: null };
    }
    const up = this._getScreenUpVector();
    return {
      tower,
      pos: getUpgradePillPos(tower, up),
    };
  }

  _isPointOnUpgradeButton(pt, sim) {
    if (!sim || sim.status !== 'playing' || this.isDragging) return null;
    const up = this._getScreenUpVector();
    const right = { x: -up.y, y: up.x };

    let bestTower = null;
    let bestDistSq = Infinity;

    for (let i = 0; i < sim.towers.length; i++) {
      const t = sim.towers[i];
      if (t.owner !== sim.playerFaction || !t.canUpgrade) continue;
      const pos = getUpgradePillPos(t, up);
      const dx = pt.x - pos.x;
      const dy = pt.y - pos.y;
      const alongRight = Math.abs(dx * right.x + dy * right.y);
      const alongUp = Math.abs(dx * up.x + dy * up.y);
      if (alongRight <= UPGRADE_PILL_HALF_W && alongUp <= UPGRADE_PILL_HALF_H) {
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestTower = t;
        }
      }
    }
    return bestTower;
  }

  _findTowerAt(ax, ay, radius = SIM_CONFIG.towerHitRadius) {
    const sim = this.getSim();
    if (!sim) return null;
    let best = null;
    let bestDistSq = radius * radius;
    for (let i = 0; i < sim.towers.length; i++) {
      const t = sim.towers[i];
      const dx = ax - t.x;
      const dy = ay - t.y;
      const dSq = dx * dx + dy * dy;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = t;
      }
    }
    return best;
  }

  _pruneOwnedIds(ids, sim) {
    return ids.filter((id) => {
      const t = sim.towersById.get(id);
      return t && t.owner === sim.playerFaction;
    });
  }

  _getRallyHoldProgress() {
    if (!this.isDragging || this.isRightDrag || this.rallyMode) return 0;
    if (this._holdTargetId == null || this._holdStartTime == null) return 0;
    const elapsedSec = (performance.now() - this._holdStartTime) / 1000;
    return Math.max(0, Math.min(1, elapsedSec / SIM_CONFIG.rallyHoldTime));
  }

  _onContextMenu(e) {
    e.preventDefault();
  }

  _onWheel(e) {
    const sim = this.getSim();
    if (!sim || sim.status !== 'playing') return;
    e.preventDefault();
    this.cycleSendFraction(e.deltaY < 0 ? 1 : -1);
  }

  _onPointerDown(e) {
    this._syncInputModeFromEvent(e);

    if (this.activePointerId !== null) return;

    const sim = this.getSim();
    if (!sim || sim.status !== 'playing') {
      this._setCursor('default');
      return;
    }

    const isMouse = e.pointerType === 'mouse';
    const isRight = isMouse && e.button === 2;
    const isPrimary = !isMouse || e.button === 0;
    if (!isPrimary && !isRight) return;

    const pt = this.screenToArena(e.clientX, e.clientY);
    this.cursor = pt;
    this.tapSelectedIds = this._pruneOwnedIds(this.tapSelectedIds, sim);

    // 1. Check floating canvas "▲ UPGRADE" pill on ANY upgrade-ready friendly tower first
    if (isPrimary) {
      const upgradeTower = this._isPointOnUpgradeButton(pt, sim);
      if (upgradeTower) {
        e.preventDefault();
        if (sim.upgradeTower(sim.playerFaction, upgradeTower.id)) {
          this.callbacks.onUpgrade?.(upgradeTower.id);
        }
        return;
      }
    }

    const tower = this._findTowerAt(pt.x, pt.y, SIM_CONFIG.towerHitRadius);

    // 2. Right-click / Right-drag handling (desktop)
    if (isRight) {
      e.preventDefault();
      if (tower && tower.owner === sim.playerFaction) {
        this.activePointerId = e.pointerId;
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if capture unavailable
        }
        this.isDragging = true;
        this.isRightDrag = true;
        this.originTowerId = tower.id;
        this.selectedTowerIds = [tower.id];
        this.hoverTowerId = tower.id;
        this.hoverUpgradeTowerId = null;
        this.snappedTargetId = tower.id;
        this._pointerDownPos = { x: pt.x, y: pt.y };
        this._pointerDownTime = performance.now();
        this._movedBeyondTap = false;
        this._hadChainInDrag = false;
        this._setCursor('grabbing');
      } else {
        // Right-click empty space clears selection & rally mode
        this.tapSelectedIds = [];
        if (this.rallyMode) this.setRallyMode(false);
        this._setCursor('default');
      }
      return;
    }

    // 3. Left-click / Touch when tap-selected towers exist and user clicks non-friendly target or empty space
    if (this.tapSelectedIds.length > 0 && (!tower || tower.owner !== sim.playerFaction)) {
      const tapTarget = tower || this._findTowerAt(pt.x, pt.y, SIM_CONFIG.towerHitRadius + 14);
      if (tapTarget && tapTarget.owner !== sim.playerFaction) {
        e.preventDefault();
        const frac = e.shiftKey ? 1.0 : this.sendFraction;
        const sources = [...this.tapSelectedIds];
        if (this.rallyMode) {
          for (let i = 0; i < sources.length; i++) {
            sim.setRally(sim.playerFaction, sources[i], tapTarget.id);
          }
          this.callbacks.onRallySet?.(sources, tapTarget.id);
        } else {
          const sent = sim.dispatchWave(sim.playerFaction, sources, tapTarget.id, frac);
          if (sent > 0) {
            this.callbacks.onDispatch?.(sent, tapTarget.id);
            this.callbacks.onWaveDispatched?.({
              sourceIds: sources,
              targetId: tapTarget.id,
              sendFraction: frac,
              isChain: sources.length > 1,
            });
          }
        }
        this.tapSelectedIds = [];
        this._lastTapTowerId = null;
        this._setCursor('default');
        return;
      }

      // Clicked empty space -> clear tap selection cleanly
      this.tapSelectedIds = [];
      this._lastTapTowerId = null;
      this._setCursor('default');
      return;
    }

    // 4. Left-click / Touch on a friendly tower -> begin potential tap OR drag
    if (tower && tower.owner === sim.playerFaction) {
      e.preventDefault();
      this.activePointerId = e.pointerId;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Safe fallback
      }
      this._preDownTapSelectedIds = [...this.tapSelectedIds];
      this.isDragging = true;
      this.isRightDrag = false;
      this.originTowerId = tower.id;
      this.selectedTowerIds = [tower.id];
      this.hoverTowerId = tower.id;
      this.hoverUpgradeTowerId = null;
      this.snappedTargetId = tower.id;
      this._pointerDownPos = { x: pt.x, y: pt.y };
      this._pointerDownTime = performance.now();
      this._movedBeyondTap = false;
      this._hadChainInDrag = false;
      this._holdTargetId = null;
      this._holdStartTime = null;
      this._setCursor('grabbing');
      this.callbacks.onSelectAdd?.(1, tower);
    }
  }

  _onPointerMove(e) {
    const pt = this.screenToArena(e.clientX, e.clientY);
    const sim = this.getSim();

    if (!this.isDragging) {
      if (!sim || sim.status !== 'playing') {
        this.hoverTowerId = null;
        this.hoverUpgradeTowerId = null;
        this._setCursor('default');
        return;
      }
      this.cursor = pt;
      this.tapSelectedIds = this._pruneOwnedIds(this.tapSelectedIds, sim);

      const pillTower = this._isPointOnUpgradeButton(pt, sim);
      this.hoverUpgradeTowerId = pillTower ? pillTower.id : null;
      if (pillTower) {
        this.hoverTowerId = pillTower.id;
        this._setCursor('pointer');
        return;
      }

      const hovered = this._findTowerAt(pt.x, pt.y, SIM_CONFIG.towerHitRadius);
      this.hoverTowerId = hovered ? hovered.id : null;

      if (hovered && hovered.owner === sim.playerFaction) {
        this._setCursor('grab');
      } else if (hovered && this.tapSelectedIds.length > 0) {
        this._setCursor('pointer');
      } else {
        this._setCursor('default');
      }
      return;
    }

    if (e.pointerId !== this.activePointerId) return;
    e.preventDefault();
    this.cursor = pt;

    if (!sim || sim.status !== 'playing') {
      this.reset();
      return;
    }

    // Prune any selected tower lost to an enemy mid-drag
    this.selectedTowerIds = this._pruneOwnedIds(this.selectedTowerIds, sim);
    if (this.selectedTowerIds.length === 0) {
      this.reset();
      return;
    }

    const moveDist = Math.hypot(pt.x - this._pointerDownPos.x, pt.y - this._pointerDownPos.y);
    if (moveDist >= TAP_MAX_DIST) {
      this._movedBeyondTap = true;
    }

    // Strict hover radius for chain-drag adding/popping; wide magnetic radius for target snap
    const directHover = this._findTowerAt(pt.x, pt.y, SIM_CONFIG.towerHitRadius);
    const snapped = this._findTowerAt(pt.x, pt.y, SIM_CONFIG.dragSnapRadius);
    this.hoverTowerId = directHover ? directHover.id : snapped ? snapped.id : null;
    this.snappedTargetId = snapped ? snapped.id : null;

    if (this._movedBeyondTap && !this.isRightDrag && !this.rallyMode && directHover) {
      const len = this.selectedTowerIds.length;
      if (len >= 2 && directHover.id === this.selectedTowerIds[len - 2]) {
        // Backtracking onto the previous tower in the chain pops the last tower cleanly
        this.selectedTowerIds.pop();
        this.callbacks.onSelectAdd?.(this.selectedTowerIds.length, directHover);
      } else if (
        directHover.owner === sim.playerFaction &&
        !this.selectedTowerIds.includes(directHover.id)
      ) {
        this.selectedTowerIds.push(directHover.id);
        if (this.selectedTowerIds.length > 1) {
          this._hadChainInDrag = true;
        }
        this.callbacks.onSelectAdd?.(this.selectedTowerIds.length, directHover);
      }
    }

    // Track hold-over-target for 0.55s hold-to-rally lock
    const validHoldTarget =
      this._movedBeyondTap &&
      !this.isRightDrag &&
      !this.rallyMode &&
      snapped &&
      snapped.id !== this.originTowerId
        ? snapped.id
        : null;

    if (validHoldTarget !== this._holdTargetId) {
      this._holdTargetId = validHoldTarget;
      this._holdStartTime = validHoldTarget != null ? performance.now() : null;
    }
  }

  _onPointerUp(e) {
    if (!this.isDragging || e.pointerId !== this.activePointerId) return;
    e.preventDefault();

    const sim = this.getSim();
    const pt = this.screenToArena(e.clientX, e.clientY);
    this.cursor = pt;

    const now = performance.now();
    const elapsedMs = now - this._pointerDownTime;
    const isQuickTap = !this._movedBeyondTap && elapsedMs < TAP_MAX_MS;

    if (sim && sim.status === 'playing') {
      if (this.isRightDrag) {
        if (!this._movedBeyondTap) {
          // Right-click on friendly tower: clear rally if active, else upgrade if eligible
          const origin = sim.towersById.get(this.originTowerId);
          if (origin && origin.owner === sim.playerFaction) {
            if (origin.rallyTargetId != null) {
              sim.setRally(sim.playerFaction, origin.id, null);
              this.callbacks.onRallySet?.([origin.id], null);
            } else if (sim.canUpgradeTower(sim.playerFaction, origin.id)) {
              if (sim.upgradeTower(sim.playerFaction, origin.id)) {
                this.callbacks.onUpgrade?.(origin.id);
              }
            }
          }
        } else {
          const target = this._findTowerAt(pt.x, pt.y, SIM_CONFIG.dragSnapRadius);
          if (target && target.id !== this.originTowerId) {
            sim.setRally(sim.playerFaction, this.originTowerId, target.id);
            this.callbacks.onRallySet?.([this.originTowerId], target.id);
          } else {
            this.callbacks.onCancel?.({
              originTowerId: this.originTowerId,
              wasChain: false,
            });
          }
        }
        this._clearDragState();
      } else if (isQuickTap) {
        // Tap-to-Select / Tap-to-Reinforce / Double-Tap
        const tappedId = this.originTowerId;
        const preSelected = this._pruneOwnedIds(this._preDownTapSelectedIds, sim);
        this._clearDragState();

        const isDoubleTap =
          tappedId != null &&
          tappedId === this._lastTapTowerId &&
          now - this._lastTapTime < DOUBLE_TAP_MS;

        if (isDoubleTap) {
          this._lastTapTowerId = null;
          this._lastTapTime = 0;
          if (sim.canUpgradeTower(sim.playerFaction, tappedId)) {
            if (sim.upgradeTower(sim.playerFaction, tappedId)) {
              this.callbacks.onUpgrade?.(tappedId);
            }
            this.tapSelectedIds = [tappedId];
          } else {
            this.selectAllFriendly();
          }
        } else if (
          preSelected.length > 0 &&
          !(preSelected.length === 1 && preSelected[0] === tappedId)
        ) {
          // Reinforce (or rally) tapped friendly tower from previously tap-selected towers
          const sources = preSelected.filter((id) => id !== tappedId);
          const frac = e.shiftKey ? 1.0 : this.sendFraction;
          if (sources.length > 0) {
            if (this.rallyMode) {
              for (let i = 0; i < sources.length; i++) {
                sim.setRally(sim.playerFaction, sources[i], tappedId);
              }
              this.callbacks.onRallySet?.(sources, tappedId);
            } else {
              const sent = sim.dispatchWave(sim.playerFaction, sources, tappedId, frac);
              if (sent > 0) {
                this.callbacks.onDispatch?.(sent, tappedId);
                this.callbacks.onWaveDispatched?.({
                  sourceIds: [...sources],
                  targetId: tappedId,
                  sendFraction: frac,
                  isChain: sources.length > 1,
                });
              }
            }
          }
          this.tapSelectedIds = [];
          this._lastTapTowerId = null;
        } else {
          // Single-tap friendly tower -> select it (reveals ▲ UPGRADE pill if eligible)
          this.tapSelectedIds = [tappedId];
          this._lastTapTowerId = tappedId;
          this._lastTapTime = now;
        }
      } else {
        // Completed drag (left-drag or touch-drag)
        const target = this._findTowerAt(pt.x, pt.y, SIM_CONFIG.dragSnapRadius);
        const holdProgress = this._getRallyHoldProgress();

        // P1 Fix: Dragging back to originTowerId ALWAYS cancels the entire drag cleanly
        const isCancel = !target || target.id === this.originTowerId;
        if (!isCancel) {
          const sources = this.selectedTowerIds.filter((id) => {
            const t = sim.towersById.get(id);
            return t && t.owner === sim.playerFaction && id !== target.id;
          });

          if (sources.length > 0) {
            const doRally = this.rallyMode || holdProgress >= 1;
            if (doRally) {
              for (let i = 0; i < sources.length; i++) {
                sim.setRally(sim.playerFaction, sources[i], target.id);
              }
              this.callbacks.onRallySet?.(sources, target.id);
            } else {
              const frac = e.shiftKey ? 1.0 : this.sendFraction;
              const sent = sim.dispatchWave(sim.playerFaction, sources, target.id, frac);
              if (sent > 0) {
                this.callbacks.onDispatch?.(sent, target.id);
                this.callbacks.onWaveDispatched?.({
                  sourceIds: [...sources],
                  targetId: target.id,
                  sendFraction: frac,
                  isChain: sources.length > 1,
                });
              }
            }
          }
        } else {
          this.callbacks.onCancel?.({
            originTowerId: this.originTowerId,
            wasChain: this._hadChainInDrag || this.selectedTowerIds.length > 1,
          });
        }

        this.tapSelectedIds = [];
        this._clearDragState();
      }
    } else {
      this.reset();
    }

    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }

    // Restore clean hover cursor immediately after pointerup
    if (sim && sim.status === 'playing') {
      const pillTower = this._isPointOnUpgradeButton(pt, sim);
      this.hoverUpgradeTowerId = pillTower ? pillTower.id : null;
      if (pillTower) {
        this.hoverTowerId = pillTower.id;
        this._setCursor('pointer');
      } else {
        const hovered = this._findTowerAt(pt.x, pt.y, SIM_CONFIG.towerHitRadius);
        this.hoverTowerId = hovered ? hovered.id : null;
        this._setCursor(hovered && hovered.owner === sim.playerFaction ? 'grab' : 'default');
      }
    } else {
      this.hoverUpgradeTowerId = null;
      this._setCursor('default');
    }
  }

  _onPointerCancel(e) {
    if (e.pointerId === this.activePointerId) {
      this._clearDragState();
      this._setCursor('default');
    }
  }

  /**
   * Returns complete input visual state for the CanvasRenderer (drag preview,
   * tap selection, magnetic snap lock, hold-to-rally ring, and floating ▲ UPGRADE pill).
   */
  getInputVisualState() {
    const sim = this.getSim();
    if (!sim || sim.status !== 'playing') {
      return {
        mode: 'idle',
        inputMode: this.inputMode,
        isDragging: false,
        isRallyAction: this.rallyMode,
        rallyMode: this.rallyMode,
        rallyHoldProgress: 0,
        selectedTowerIds: [],
        tapSelectedIds: [],
        validSourceIds: [],
        originTowerId: null,
        hoverTowerId: null,
        hoverUpgradeTowerId: null,
        targetTower: null,
        isSnapped: false,
        isCancel: false,
        sendFraction: this.sendFraction,
        previewSendCount: 0,
        upgradeButtonTower: null,
        upgradeButtonPos: null,
        cursor: this.cursor,
      };
    }

    // Active drag visual state
    if (this.isDragging) {
      const target =
        this.snappedTargetId != null ? sim.towersById.get(this.snappedTargetId) : null;
      const isCancel = !target || target.id === this.originTowerId;
      const isSnapped = Boolean(target && !isCancel);
      const rallyHoldProgress = this._getRallyHoldProgress();
      const isRallyAction = this.isRightDrag || this.rallyMode || rallyHoldProgress >= 1;

      const validSources = [];
      let previewSendCount = 0;
      for (let i = 0; i < this.selectedTowerIds.length; i++) {
        const id = this.selectedTowerIds[i];
        const t = sim.towersById.get(id);
        if (!t || t.owner !== sim.playerFaction) continue;
        if (target && id === target.id) continue;
        validSources.push(id);
        if (t.garrison > 0) {
          const frac = isRallyAction ? SIM_CONFIG.rallySendFraction : this.sendFraction;
          const cnt =
            frac >= 0.999 ? t.garrison : Math.max(1, Math.floor(t.garrison * frac));
          previewSendCount += cnt;
        }
      }

      return {
        mode: 'dragging',
        inputMode: this.inputMode,
        isDragging: true,
        isRallyAction,
        rallyMode: this.rallyMode,
        rallyHoldProgress,
        selectedTowerIds: this.selectedTowerIds,
        tapSelectedIds: [],
        validSourceIds: validSources,
        originTowerId: this.originTowerId,
        hoverTowerId: this.hoverTowerId,
        hoverUpgradeTowerId: null,
        targetTower: target,
        isSnapped,
        isCancel,
        sendFraction: this.sendFraction,
        previewSendCount,
        upgradeButtonTower: null,
        upgradeButtonPos: null,
        cursor: this.cursor,
      };
    }

    // Tap-selected or idle state
    this.tapSelectedIds = this._pruneOwnedIds(this.tapSelectedIds, sim);
    const hasSelection = this.tapSelectedIds.length > 0;
    const hoverTarget =
      hasSelection && this.hoverTowerId != null ? sim.towersById.get(this.hoverTowerId) : null;
    const targetTower =
      hoverTarget &&
      !(this.tapSelectedIds.length === 1 && hoverTarget.id === this.tapSelectedIds[0])
        ? hoverTarget
        : null;

    const validSources = [];
    let previewSendCount = 0;
    if (hasSelection) {
      for (let i = 0; i < this.tapSelectedIds.length; i++) {
        const id = this.tapSelectedIds[i];
        const t = sim.towersById.get(id);
        if (!t || t.owner !== sim.playerFaction) continue;
        if (targetTower && id === targetTower.id) continue;
        validSources.push(id);
        if (t.garrison > 0) {
          const frac = this.rallyMode ? SIM_CONFIG.rallySendFraction : this.sendFraction;
          const cnt =
            frac >= 0.999 ? t.garrison : Math.max(1, Math.floor(t.garrison * frac));
          previewSendCount += cnt;
        }
      }
    }

    const upgradeInfo = this._getUpgradeButtonInfo(sim);

    return {
      mode: hasSelection ? 'selected' : 'idle',
      inputMode: this.inputMode,
      isDragging: false,
      isRallyAction: this.rallyMode,
      rallyMode: this.rallyMode,
      rallyHoldProgress: 0,
      selectedTowerIds: this.tapSelectedIds,
      tapSelectedIds: this.tapSelectedIds,
      validSourceIds: validSources,
      originTowerId: hasSelection ? this.tapSelectedIds[0] : null,
      hoverTowerId: this.hoverTowerId,
      hoverUpgradeTowerId: this.hoverUpgradeTowerId,
      targetTower,
      isSnapped: Boolean(targetTower),
      isCancel: false,
      sendFraction: this.sendFraction,
      previewSendCount,
      upgradeButtonTower: upgradeInfo.tower,
      upgradeButtonPos: upgradeInfo.pos,
      cursor: this.cursor,
    };
  }

  /**
   * Backwards-compatible alias for renderer integrations.
   */
  getDragVisualState() {
    return this.getInputVisualState();
  }
}
