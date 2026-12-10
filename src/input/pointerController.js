/**
 * Primal Color — Unified Pointer Input Controller (Mouse + Mobile Touch)
 *
 * Supports:
 * - Single-tower drag (50% wave send)
 * - Multi-tower chain-drag across multiple friendly towers
 * - Dragging back onto the origin tower (or releasing on empty space) to cancel
 * - Touch-friendly hit forgiveness (SIM_CONFIG.towerHitRadius)
 */

import { SIM_CONFIG } from '../config.js';

export class PointerController {
  constructor(canvas, getSim, screenToArena, callbacks = {}) {
    this.canvas = canvas;
    this.getSim = getSim;
    this.screenToArena = screenToArena;
    this.callbacks = callbacks;

    this.activePointerId = null;
    this.selectedTowerIds = []; // Ordered chain of friendly tower IDs
    this.originTowerId = null;
    this.hoverTowerId = null;
    this.cursor = { x: 0, y: 0 };
    this.isDragging = false;

    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onPointerCancel = this._onPointerCancel.bind(this);

    canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerCancel);
  }

  destroy() {
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerCancel);
  }

  reset() {
    this.activePointerId = null;
    this.selectedTowerIds = [];
    this.originTowerId = null;
    this.hoverTowerId = null;
    this.isDragging = false;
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

  _onPointerDown(e) {
    if (this.activePointerId !== null) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const sim = this.getSim();
    if (!sim || sim.status !== 'playing') return;

    const pt = this.screenToArena(e.clientX, e.clientY);
    const tower = this._findTowerAt(pt.x, pt.y);

    if (tower && tower.owner === sim.playerFaction) {
      e.preventDefault();
      this.activePointerId = e.pointerId;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Safe fallback if capture is unavailable
      }
      this.isDragging = true;
      this.originTowerId = tower.id;
      this.selectedTowerIds = [tower.id];
      this.hoverTowerId = tower.id;
      this.cursor = pt;
      this.callbacks.onSelectAdd?.(1);
    }
  }

  _onPointerMove(e) {
    const pt = this.screenToArena(e.clientX, e.clientY);
    const sim = this.getSim();

    if (!this.isDragging) {
      // Track hover for desktop cursor feedback
      if (sim && sim.status === 'playing') {
        const hovered = this._findTowerAt(pt.x, pt.y);
        this.hoverTowerId = hovered ? hovered.id : null;
        this.canvas.style.cursor =
          hovered && hovered.owner === sim.playerFaction ? 'grab' : 'default';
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

    // Prune any previously selected tower if it was captured mid-drag
    this.selectedTowerIds = this.selectedTowerIds.filter((id) => {
      const t = sim.towersById.get(id);
      return t && t.owner === sim.playerFaction;
    });
    if (this.selectedTowerIds.length === 0) {
      this.reset();
      return;
    }

    const hovered = this._findTowerAt(pt.x, pt.y);
    this.hoverTowerId = hovered ? hovered.id : null;

    // Chain-drag: sweeping over another friendly tower adds it to the selection chain
    if (
      hovered &&
      hovered.owner === sim.playerFaction &&
      !this.selectedTowerIds.includes(hovered.id)
    ) {
      this.selectedTowerIds.push(hovered.id);
      this.callbacks.onSelectAdd?.(this.selectedTowerIds.length);
    }
  }

  _onPointerUp(e) {
    if (!this.isDragging || e.pointerId !== this.activePointerId) return;
    e.preventDefault();

    const sim = this.getSim();
    const pt = this.screenToArena(e.clientX, e.clientY);
    const target = this._findTowerAt(pt.x, pt.y);

    if (sim && sim.status === 'playing' && target) {
      // Dragging back onto the single origin tower cancels the command
      const isSingleOriginCancel =
        this.selectedTowerIds.length === 1 && target.id === this.originTowerId;

      if (!isSingleOriginCancel) {
        // Send from every selected friendly tower except the target itself
        const sources = this.selectedTowerIds.filter((id) => {
          const t = sim.towersById.get(id);
          return t && t.owner === sim.playerFaction && id !== target.id;
        });
        if (sources.length > 0) {
          sim.dispatchWave(sim.playerFaction, sources, target.id);
        }
      }
    }

    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
    this.reset();
  }

  _onPointerCancel(e) {
    if (e.pointerId === this.activePointerId) {
      this.reset();
    }
  }

  /**
   * Computes current drag state snapshot for the renderer (preview lines & +N badge).
   */
  getDragVisualState() {
    const sim = this.getSim();
    if (!this.isDragging || !sim) {
      return {
        isDragging: false,
        hoverTowerId: this.hoverTowerId,
      };
    }

    const target = this.hoverTowerId != null ? sim.towersById.get(this.hoverTowerId) : null;
    const isCancel =
      !target || (this.selectedTowerIds.length === 1 && target.id === this.originTowerId);

    let previewSendCount = 0;
    const validSources = [];
    for (let i = 0; i < this.selectedTowerIds.length; i++) {
      const id = this.selectedTowerIds[i];
      const t = sim.towersById.get(id);
      if (!t || t.owner !== sim.playerFaction) continue;
      if (target && id === target.id) continue;
      validSources.push(id);
      if (t.garrison > 0) {
        previewSendCount += Math.max(1, Math.floor(t.garrison * SIM_CONFIG.sendFraction));
      }
    }

    return {
      isDragging: true,
      selectedTowerIds: this.selectedTowerIds,
      validSourceIds: validSources,
      originTowerId: this.originTowerId,
      targetTower: target,
      isCancel,
      previewSendCount,
      cursor: this.cursor,
    };
  }
}
