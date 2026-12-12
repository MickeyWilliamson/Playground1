/**
 * Primal Color 2.1 — Interactive 5-Step Device-Adaptive Playable Tutorial Director
 *
 * Runs directly on the real GameSim engine (with AI disabled) in a dedicated
 * 6-tower training arena. Adapts every instruction and hint live between
 * desktop ('mouse') and mobile ('touch') input modes and guarantees zero
 * soft-locks even if the player acts out of order.
 */

import { SIM_CONFIG } from '../config.js';

export const TUTORIAL_MAP = {
  id: 'tutorial_bootcamp',
  name: 'Primal Bootcamp',
  subtitle: '6 Towers · Interactive Training',
  difficultyTag: 'Tutorial',
  parTimeSec: 180,
  arenaWidth: SIM_CONFIG.arenaWidth,
  arenaHeight: SIM_CONFIG.arenaHeight,
  towers: [
    // Tower 0: Player starting Forge (bottom-left in portrait, far-left in landscape)
    { x: 255, y: 660, slot: 0, archetype: 'forge', startTroops: 18 },
    // Tower 1: Nearby neutral Forge (Step 1 target)
    { x: 540, y: 680, slot: null, archetype: 'forge', startTroops: 8 },
    // Tower 2: Upper-mid neutral Forge (Step 2 target)
    { x: 560, y: 290, slot: null, archetype: 'forge', startTroops: 10 },
    // Tower 3: Neutral Prism Triangle (Archetype showcase)
    { x: 875, y: 670, slot: null, archetype: 'prism', startTroops: 8 },
    // Tower 4: Neutral Bastion Square (Archetype showcase)
    { x: 885, y: 290, slot: null, archetype: 'bastion', startTroops: 10 },
    // Tower 5: Rival Forge (Step 5 finale — clears Tutorial Step Card in portrait!)
    { x: 1175, y: 480, slot: 1, archetype: 'forge', startTroops: 14 },
  ],
  obstacles: [],
};

export class TutorialDirector {
  constructor(sim, { inputMode = 'mouse' } = {}) {
    this.sim = sim;
    if (this.sim) {
      this.sim.suppressEndConditions = true;
    }

    this.inputMode = inputMode === 'touch' ? 'touch' : 'mouse';
    this.active = true;
    this.completed = false;
    this.stepIndex = 0;
    this.totalSteps = 6;

    this._stepElapsed = 0;
    this._enteredSteps = new Set([0]);
    this._step6WaveSent = false;

    this.flags = {
      canceledDrag: false,
      usedChainOrRatio: false,
      setRally: false,
      upgradedTower: false,
      usedPowerZone: false,
      sawOverdrive: false,
    };
  }

  setInputMode(mode) {
    this.inputMode = mode === 'touch' ? 'touch' : 'mouse';
  }

  skip() {
    this.active = false;
    this.completed = false;
  }

  _playerFaction() {
    return this.sim?.playerFaction || 'red';
  }

  _playerTowers() {
    const fac = this._playerFaction();
    return (this.sim?.towers || []).filter((t) => t.owner === fac);
  }

  _isOwnedByPlayer(towerId) {
    const t = this.sim?.towersById?.get(towerId);
    return Boolean(t && t.owner === this._playerFaction());
  }

  _hasAnyPlayerRally() {
    const fac = this._playerFaction();
    return (this.sim?.towers || []).some((t) => t.owner === fac && t.rallyTargetId != null);
  }

  _hasUpgradedPlayerTower() {
    const fac = this._playerFaction();
    return (this.sim?.towers || []).some((t) => t.owner === fac && t.tier >= 2);
  }

  _nearestTowerTo(fromTower, candidates) {
    if (!fromTower || !candidates || candidates.length === 0) return null;
    let best = candidates[0];
    let bestDistSq = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const dx = c.x - fromTower.x;
      const dy = c.y - fromTower.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = c;
      }
    }
    return best;
  }

  /**
   * Accepts player UI/input actions from PointerController or main.js.
   * Tolerates both string shorthand ('cancel') and structured objects ({ type, ... }).
   */
  notifyAction(action) {
    if (!this.active || this.completed || !action) return;

    const payload = typeof action === 'string' ? { type: action } : action;
    const type = String(payload.type || '').toLowerCase();

    if (type === 'cancel') {
      this.flags.canceledDrag = true;
    } else if (
      type === 'wave' ||
      type === 'dispatch' ||
      type === 'wave_dispatched' ||
      type === 'chain' ||
      type === 'chain_drag'
    ) {
      const isChain =
        Boolean(payload.isChain) ||
        type === 'chain' ||
        type === 'chain_drag' ||
        (Array.isArray(payload.sourceIds) && payload.sourceIds.length > 1);
      if (isChain) {
        this.flags.usedChainOrRatio = true;
      }
      if (typeof payload.sendFraction === 'number' && payload.sendFraction > 0.51) {
        this.flags.usedChainOrRatio = true;
      }
      if (this.stepIndex === 4) {
        this.flags.usedPowerZone = true;
      } else if (this.stepIndex === 5) {
        this.flags.sawOverdrive = true;
      }
    } else if (type === 'ratio' || type === 'send_fraction' || type === 'ratio_change') {
      const frac = payload.sendFraction ?? payload.fraction;
      if (frac == null || Number(frac) > 0.51) {
        this.flags.usedChainOrRatio = true;
      }
    } else if (type === 'rally' || type === 'rally_set') {
      if (payload.targetId !== null) {
        this.flags.setRally = true;
      }
    } else if (type === 'upgrade') {
      this.flags.upgradedTower = true;
    }

    this._evaluateProgression();
  }

  /**
   * Advances tutorial progression, scripted beats, and anti-soft-lock safeguards.
   */
  step(dt = 0, events = []) {
    if (!this.active || this.completed || !this.sim) {
      return this.getState();
    }

    const safeDt = Math.max(0, Number(dt) || 0);
    this._stepElapsed += safeDt;

    const pFac = this._playerFaction();

    // 1. Observe simulation events directly so tutorial stays in sync even without explicit notifyAction
    if (Array.isArray(events)) {
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (!ev) continue;
        if (ev.type === 'launch' && ev.faction === pFac && !ev.isRally) {
          if ((ev.chainLength || 1) >= 2 || (ev.sendFraction || 0.5) > 0.51) {
            this.flags.usedChainOrRatio = true;
          }
          if (this.stepIndex === 4) {
            this.flags.usedPowerZone = true;
          } else if (this.stepIndex === 5) {
            this.flags.sawOverdrive = true;
          }
        } else if (ev.type === 'rally_set' && ev.faction === pFac && ev.targetId != null) {
          this.flags.setRally = true;
        } else if (ev.type === 'upgrade' && ev.faction === pFac) {
          this.flags.upgradedTower = true;
        } else if (ev.type === 'overdrive_start' && ev.faction === pFac && this.stepIndex === 5) {
          this.flags.sawOverdrive = true;
        }
      }
    }

    // 2. Sync live board flags
    if (this._hasAnyPlayerRally()) {
      this.flags.setRally = true;
    }
    if (this._hasUpgradedPlayerTower()) {
      this.flags.upgradedTower = true;
    }
    if (this.stepIndex === 5 && (this.sim.momentum?.[pFac]?.overdriveLeft || 0) > 0) {
      this.flags.sawOverdrive = true;
    }

    // 3. Anti-soft-lock safeguards
    // Keep Rival Tower 5 from snowballing past 18 troops during Steps 1-5
    if (this.stepIndex < 5) {
      const t5 = this.sim.towersById.get(5);
      if (t5 && t5.owner !== pFac && t5.garrison >= 18) {
        t5.spawnTimer = 0;
      }
    }

    // Never allow player to be wiped out during Bootcamp
    const owned = this._playerTowers();
    if (owned.length === 0) {
      const t0 = this.sim.towersById.get(0);
      if (t0) {
        t0.owner = pFac;
        this.sim.grantTroops(0, 16);
      }
    }

    // Step 4 safeguard: if player spent troops before upgrading, top up a T1 tower again
    if (
      this.stepIndex === 3 &&
      !this.flags.upgradedTower &&
      this._stepElapsed >= 2.5 &&
      !owned.some((t) => t.canUpgrade)
    ) {
      const t1Candidate =
        owned.find((t) => t.id === 0 && t.tier === 1) ||
        owned.find((t) => t.tier === 1);
      if (t1Candidate && t1Candidate.garrison < 20) {
        this.sim.grantTroops(t1Candidate.id, 20 - t1Candidate.garrison);
      }
      this._stepElapsed = 0;
    }

    // Step 5 safeguard: keep Power-Up Zones visible on the battlefield
    if (
      this.stepIndex === 4 &&
      this.sim.zones.length === 0 &&
      this._stepElapsed >= 1.5
    ) {
      this.sim.spawnResonanceZone('orange', 720, 670, 20);
      this.sim.spawnResonanceZone('green', 560, 290, 20);
    }

    // Step 6 safeguard: keep an active zone on the attack lane toward Rival Tower 5
    if (
      this.stepIndex === 5 &&
      !this._isOwnedByPlayer(5) &&
      this.sim.zones.length === 0 &&
      this._stepElapsed >= 1.5
    ) {
      this.sim.spawnResonanceZone('purple', 1020, 480, 18);
    }

    // 4. Advance through completed step(s)
    this._evaluateProgression();

    return this.getState();
  }

  _isStepDone(idx) {
    const ownedCount = this._playerTowers().length;
    switch (idx) {
      case 0: {
        const capturedFirst = this._isOwnedByPlayer(1) || ownedCount >= 2;
        return this.flags.canceledDrag && capturedFirst;
      }
      case 1: {
        const capturedSecond =
          (this._isOwnedByPlayer(1) && this._isOwnedByPlayer(2)) || ownedCount >= 3;
        return this.flags.usedChainOrRatio && capturedSecond;
      }
      case 2:
        return this.flags.setRally || this._hasAnyPlayerRally();
      case 3:
        return this.flags.upgradedTower || this._hasUpgradedPlayerTower();
      case 4: {
        const capturedExtra =
          this._isOwnedByPlayer(3) ||
          this._isOwnedByPlayer(4) ||
          this._isOwnedByPlayer(5) ||
          ownedCount >= 4;
        return this.flags.usedPowerZone && capturedExtra;
      }
      case 5:
        return this._isOwnedByPlayer(5);
      default:
        return false;
    }
  }

  _evaluateProgression() {
    while (this.active && !this.completed && this._isStepDone(this.stepIndex)) {
      if (this.stepIndex >= this.totalSteps - 1) {
        this.flags.sawOverdrive = true;
        this.completed = true;
        this.active = false;
        break;
      }
      this.stepIndex += 1;
      this._stepElapsed = 0;
      this._onEnterStep(this.stepIndex);
    }
  }

  _onEnterStep(stepIdx) {
    if (!this.sim || this._enteredSteps.has(stepIdx)) return;
    this._enteredSteps.add(stepIdx);

    const pFac = this._playerFaction();
    const owned = this._playerTowers();

    if (stepIdx === 1) {
      // Ensure first 2 owned towers have enough troops to make chain-dragging snappy
      for (let i = 0; i < Math.min(2, owned.length); i++) {
        if (owned[i].garrison < 12) {
          this.sim.grantTroops(owned[i].id, 12 - owned[i].garrison);
        }
      }
    } else if (stepIdx === 2) {
      // Ensure backline tower has enough garrison so the new rally line fires promptly
      const donor = owned.find((t) => t.id === 0) || owned[0];
      if (donor && donor.garrison < 14) {
        this.sim.grantTroops(donor.id, 14 - donor.garrison);
      }
    } else if (stepIdx === 3) {
      // Step 4: Top up a player T1 tower to >= 20 troops so the bouncing ▲ 14 pill lights up immediately
      const target =
        owned.find((t) => t.id === 0 && t.tier === 1) ||
        owned.find((t) => t.tier === 1) ||
        owned[0];
      if (target && target.tier < SIM_CONFIG.maxTier && target.garrison < 20) {
        this.sim.grantTroops(target.id, 20 - target.garrison);
      }
    } else if (stepIdx === 4) {
      // Step 5: Power-Up Zones showcase — top up player towers & spawn Orange (Speed) + Green (Shield + Spawn)
      for (let i = 0; i < Math.min(2, owned.length); i++) {
        if (owned[i].garrison < 18) {
          this.sim.grantTroops(owned[i].id, 18 - owned[i].garrison);
        }
      }
      this.sim.spawnResonanceZone('orange', 720, 670, 22);
      this.sim.spawnResonanceZone('green', 560, 290, 22);
    } else if (stepIdx === 5) {
      // Step 6: Overdrive & Final Push — charge Overdrive bar to 92%, spawn Purple Void Vortex, launch rival wave
      const t5 = this.sim.towersById.get(5);
      const sortedFront = [...owned].sort((a, b) => {
        if (!t5) return b.x - a.x;
        const da = (a.x - t5.x) ** 2 + (a.y - t5.y) ** 2;
        const db = (b.x - t5.x) ** 2 + (b.y - t5.y) ** 2;
        return da - db;
      });
      for (let i = 0; i < Math.min(2, sortedFront.length); i++) {
        const tw = sortedFront[i];
        if (tw.garrison < 22) {
          this.sim.grantTroops(tw.id, 22 - tw.garrison);
        } else if (tw.garrison < 30) {
          this.sim.grantTroops(tw.id, 6);
        }
      }

      this.sim.spawnResonanceZone('purple', 1020, 480, 20);

      if (t5 && t5.owner !== pFac && !this._step6WaveSent) {
        if (t5.garrison < 12) {
          this.sim.grantTroops(5, 12 - t5.garrison);
        }
        const rivalTarget = sortedFront[0] || this.sim.towersById.get(1);
        if (rivalTarget) {
          this.sim.dispatchWave(t5.owner, [5], rivalTarget.id, 0.32);
        }
        this._step6WaveSent = true;
      }

      const pm = this.sim.momentum?.[pFac];
      if (pm && pm.overdriveLeft <= 0) {
        pm.cooldownLeft = 0;
        if (pm.value < 92) {
          this.sim.addMomentum(pFac, 92 - pm.value);
        }
      }
    }
  }

  getState() {
    const isTouch = this.inputMode === 'touch';
    const owned = this._playerTowers();
    const ownedIds = owned.map((t) => t.id);
    const p0 = ownedIds.includes(0) ? 0 : ownedIds[0] ?? 0;

    if (this.completed) {
      return {
        active: false,
        completed: true,
        stepIndex: this.totalSteps - 1,
        totalSteps: this.totalSteps,
        title: 'Bootcamp Complete!',
        instruction: 'You mastered every Primal Color command — time to conquer the Triad!',
        subtip: 'Equal economy on every difficulty. Out-maneuver rivals with upgrades, rallies, power-up zones & Overdrive.',
        checks: [
          { label: 'Trigger Overdrive (100%)', done: true },
          { label: 'Capture the Rival Forge', done: true },
        ],
        highlightTowerIds: [],
        guideArrow: null,
        inputMode: this.inputMode,
      };
    }

    if (!this.active) {
      return {
        active: false,
        completed: false,
        stepIndex: this.stepIndex,
        totalSteps: this.totalSteps,
        title: '',
        instruction: '',
        subtip: '',
        checks: [],
        highlightTowerIds: [],
        guideArrow: null,
        inputMode: this.inputMode,
      };
    }

    if (this.stepIndex === 0) {
      const cancelDone = this.flags.canceledDrag;
      const captureDone = this._isOwnedByPlayer(1) || owned.length >= 2;
      const targetId = !this._isOwnedByPlayer(1) ? 1 : 2;

      let instruction;
      if (!cancelDone && !captureDone) {
        instruction = isTouch
          ? 'Touch & drag from your Forge, then slide back onto it (or drop in open space) to cancel — then swipe toward the neutral Forge until it locks.'
          : 'Click & drag from your Forge and loop back onto it to cancel — then drag (or click → click) to capture the nearby neutral Forge.';
      } else if (cancelDone && !captureDone) {
        instruction = isTouch
          ? 'Clean cancel! Now swipe from your Forge toward the neutral Forge (or tap → tap) to capture it.'
          : 'Clean cancel! Now drag from your Forge (or click → click) to capture the nearby Forge.';
      } else {
        instruction = isTouch
          ? 'Nice capture! Now try canceling: drag out from your Forge and slide back onto it.'
          : 'Nice capture! Now try canceling: drag out from your Forge and drop back onto it.';
      }

      return {
        active: true,
        completed: false,
        stepIndex: 0,
        totalSteps: this.totalSteps,
        title: 'Attack & Cancel',
        instruction,
        subtip: isTouch
          ? 'Returning to your starting tower or releasing in open space always cancels cleanly.'
          : 'Looping back onto your starting tower always cancels a wave cleanly.',
        checks: [
          {
            label: isTouch ? 'Drag out & back to cancel' : 'Drag back to origin to cancel',
            done: cancelDone,
          },
          { label: 'Capture neutral Forge', done: captureDone },
        ],
        highlightTowerIds: cancelDone ? [p0, targetId] : [p0],
        guideArrow: cancelDone
          ? { fromId: p0, toId: targetId, style: 'drag' }
          : { fromId: p0, toId: p0, style: 'cancel' },
        inputMode: this.inputMode,
      };
    }

    if (this.stepIndex === 1) {
      const chainDone = this.flags.usedChainOrRatio;
      const captureDone = (this._isOwnedByPlayer(1) && this._isOwnedByPlayer(2)) || owned.length >= 3;
      const secondOwned = ownedIds.find((id) => id !== p0) ?? 1;
      const targetId = !this._isOwnedByPlayer(2)
        ? 2
        : !this._isOwnedByPlayer(1)
          ? 1
          : !this._isOwnedByPlayer(3)
            ? 3
            : 4;

      return {
        active: true,
        completed: false,
        stepIndex: 1,
        totalSteps: this.totalSteps,
        title: 'Chain-Drag & Wave Size',
        instruction: isTouch
          ? 'Slide through both your towers in one drag to strike together — or tap 75% / 100% below — and capture the upper Forge.'
          : 'Sweep through both your towers in one drag to strike together — or scroll / click 75% · 100% below — and capture the upper Forge.',
        subtip: isTouch
          ? 'Chain-dragging combines multiple towers into one synchronized wave.'
          : 'Hold Shift while releasing (or scroll wheel) to send a 100% wave.',
        checks: [
          {
            label: isTouch
              ? 'Chain-drag 2 towers (or tap 75%/100%)'
              : 'Chain-drag 2 towers (or switch 75%/100%)',
            done: chainDone,
          },
          { label: 'Capture upper Forge', done: captureDone },
        ],
        highlightTowerIds: [p0, secondOwned, targetId],
        guideArrow: { fromId: p0, toId: targetId, style: 'chain' },
        inputMode: this.inputMode,
      };
    }

    if (this.stepIndex === 2) {
      const rallyDone = this.flags.setRally || this._hasAnyPlayerRally();
      const targetId = this._isOwnedByPlayer(1) && p0 !== 1
        ? 1
        : this._isOwnedByPlayer(2) && p0 !== 2
          ? 2
          : ownedIds.find((id) => id !== p0) ?? 1;

      return {
        active: true,
        completed: false,
        stepIndex: 2,
        totalSteps: this.totalSteps,
        title: 'Supply / Rally Lines',
        instruction: isTouch
          ? 'Link a Supply Line from your back Forge to the front: tap RALLY then drag, or hold-drag 0.55s on target. Tap ✕ on any line (or STOP below) to cancel it anytime.'
          : 'Link a Supply Line from your back Forge to the front: right-drag, hold-drag 0.55s on target, or click RALLY. Click ✕ on any line (or right-click tower) to stop it.',
        subtip: 'Supply lines feed troops automatically — tap ✕ on any active line to cut it.',
        checks: [{ label: 'Link a Supply / Rally line', done: rallyDone }],
        highlightTowerIds: [p0, targetId],
        guideArrow: { fromId: p0, toId: targetId, style: 'rally' },
        inputMode: this.inputMode,
      };
    }

    if (this.stepIndex === 3) {
      const upgraded = this.flags.upgradedTower || this._hasUpgradedPlayerTower();
      const readyTower =
        owned.find((t) => t.canUpgrade) ||
        owned.find((t) => t.id === 0) ||
        owned[0];
      const highlightIds = [];
      if (readyTower) highlightIds.push(readyTower.id);
      highlightIds.push(3, 4); // Highlight nearby Prism Triangle & Bastion Square

      return {
        active: true,
        completed: false,
        stepIndex: 3,
        totalSteps: this.totalSteps,
        title: 'Tower Upgrades & Shapes',
        instruction: isTouch
          ? 'Tap the bouncing ▲ 14 pill (or double-tap your tower) to evolve it to Tier II — raising its spawn speed and MAX troop cap!'
          : 'Click the bouncing ▲ 14 pill (or double-click your tower) to evolve it to Tier II — raising its spawn speed and MAX troop cap!',
        subtip: 'Triangle Prisms zap foes (+18% speed). Square Bastions block every 3rd hit & hold the highest MAX troops (65–130).',
        checks: [{ label: 'Evolve a tower to Tier II', done: upgraded }],
        highlightTowerIds: highlightIds,
        guideArrow: null,
        inputMode: this.inputMode,
      };
    }

    if (this.stepIndex === 4) {
      const targetId = !this._isOwnedByPlayer(3)
        ? 3
        : !this._isOwnedByPlayer(4)
          ? 4
          : 5;
      const targetTower = this.sim?.towersById?.get(targetId);
      const nearestPlayer = this._nearestTowerTo(targetTower, owned);
      const fromId = nearestPlayer ? nearestPlayer.id : p0;
      const capturedExtra =
        this._isOwnedByPlayer(3) ||
        this._isOwnedByPlayer(4) ||
        this._isOwnedByPlayer(5) ||
        owned.length >= 4;

      return {
        active: true,
        completed: false,
        stepIndex: 4,
        totalSteps: this.totalSteps,
        title: 'Power-Up Zones',
        instruction: isTouch
          ? 'Clashes between two colors spawn Power-Up Zones! Drag a wave through the Orange zone (+45% speed) to capture the Prism or Bastion.'
          : 'Clashes between two colors spawn Power-Up Zones! Route a wave through the Orange zone (+45% speed) to capture the Prism or Bastion.',
        subtip: 'Orange = +45% Speed · Green = Shield (blocks 1/3 hits) + 25% Spawn · Purple = -22% Slow + Siphons bonus troops.',
        checks: [
          { label: 'Send troops through a Power-Up Zone', done: this.flags.usedPowerZone },
          { label: 'Capture the Prism or Bastion', done: capturedExtra },
        ],
        highlightTowerIds: [fromId, targetId],
        guideArrow: { fromId, toId: targetId, style: 'drag' },
        inputMode: this.inputMode,
      };
    }

    // Step 6 (index 5): Overdrive & Final Push
    const t5 = this.sim?.towersById?.get(5);
    const nearestPlayer = this._nearestTowerTo(t5, owned);
    const fromId = nearestPlayer ? nearestPlayer.id : p0;
    const capturedRival = this._isOwnedByPlayer(5);
    const odDone = this.flags.sawOverdrive || capturedRival;

    return {
      active: true,
      completed: false,
      stepIndex: 5,
      totalSteps: this.totalSteps,
      title: 'Overdrive & Final Push',
      instruction: isTouch
        ? 'Watch the OVERDRIVE bar top-left! Captures & clashes fill it to 100% for +28% spawn, +22% speed & extra shields. Trigger Overdrive and capture the Rival Forge!'
        : 'Watch the OVERDRIVE bar top-left! Captures & clashes fill it to 100% for +28% spawn, +22% speed & extra shields. Trigger Overdrive and capture the Rival Forge!',
      subtip: 'Overdrive activates automatically at 100% for 6.5s (and Purple Void Vortex slows foes while siphoning troops).',
      checks: [
        { label: 'Trigger Overdrive (100%)', done: odDone },
        { label: 'Capture the Rival Forge', done: capturedRival },
      ],
      highlightTowerIds: [fromId, 5],
      guideArrow: { fromId, toId: 5, style: 'drag' },
      inputMode: this.inputMode,
    };
  }
}
