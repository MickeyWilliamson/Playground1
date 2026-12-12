/**
 * Primal Color 3.1 — Online Multiplayer Session & Lobby Controller
 *
 * Sits on top of any MultiplayerTransport (PeerJsTransport by default, or
 * BroadcastChannelTransport via ?mp=local) and coordinates:
 * - 4-letter Room Code hosting & joining
 * - Live Lobby roster (1v1 Duel & 3-Way FFA + optional CPU fill)
 * - Conflict-free primary color selection (Red / Yellow / Blue)
 * - Host-Authoritative 20 Hz world snapshot streaming + Guest command validation
 * - Live latency (ping) measurement
 * - Seamless Guest-disconnect -> AI takeover & Host-disconnect recovery
 * - Instant Rematch & Back-to-Lobby loop in the same room
 */

import { FACTIONS, FACTION_LABELS } from '../config.js';
import { makeRandomSeedCode } from '../sim/maps.js';
import { PeerJsTransport } from './peerTransport.js';
import { BroadcastChannelTransport } from './localTransport.js';
import { normalizeRoomCode } from './transport.js';

export const SNAPSHOT_INTERVAL_SEC = 0.05; // 20 Hz

export function detectTransportKind() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mp') === 'local') return 'local';
  } catch {
    // Default to PeerJS
  }
  return 'peerjs';
}

export function createTransport(kind = detectTransportKind()) {
  if (kind === 'local') {
    return new BroadcastChannelTransport();
  }
  return new PeerJsTransport();
}

function sanitizePlayerName(raw, fallback = 'Player') {
  const cleaned = String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 14);
  return cleaned || fallback;
}

export class MultiplayerSession {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.transport = null;
    this.transportKind = detectTransportKind();

    this.role = null; // 'host' | 'guest'
    this.roomCode = null;
    this.myPeerId = null;
    this.myName = 'Player';

    this.roomState = null;
    this.activeMatchConfig = null;
    this.pingMs = null;

    this._pingTimer = null;
    this._snapAccum = 0;
    this._pendingEvents = [];
    this._matchCounter = 0;
    this._unsubs = [];
    this._closed = false;
  }

  get isHost() {
    return this.role === 'host';
  }

  get isGuest() {
    return this.role === 'guest';
  }

  get isActive() {
    return Boolean(this.transport && !this._closed && this.roomState);
  }

  get mySeat() {
    if (!this.roomState) return null;
    return this.roomState.seats.find((s) => s.peerId === this.myPeerId) || null;
  }

  get myFaction() {
    return this.mySeat?.faction || 'red';
  }

  _bindTransport(transport) {
    this._unsubs.forEach((u) => u());
    this._unsubs = [
      transport.onMessage((peerId, msg) => this._handleMessage(peerId, msg)),
      transport.onPeerJoin((peerId) => this._handlePeerJoin(peerId)),
      transport.onPeerLeave((peerId, reason) => this._handlePeerLeave(peerId, reason)),
      transport.onStatus((status, detail) => {
        this.callbacks.onStatus?.(status, detail);
      }),
    ];
  }

  async hostRoom({
    playerName = 'Host',
    mode = '1v1',
    mapId = 'classic_triad',
    randomSeed = makeRandomSeedCode(),
    preferredFaction = 'red',
    cpuDifficulty = 'normal',
    roomCode = null,
  } = {}) {
    this.leave();
    this._closed = false;
    this.role = 'host';
    this.myName = sanitizePlayerName(playerName, 'Host');
    this.transportKind = detectTransportKind();
    this.transport = createTransport(this.transportKind);
    this._bindTransport(this.transport);

    const info = await this.transport.hostRoom(roomCode);
    this.roomCode = info.roomCode;
    this.myPeerId = info.peerId;

    const safeMode = mode === '3way' ? '3way' : '1v1';
    const hostFaction = FACTIONS.includes(preferredFaction) ? preferredFaction : 'red';

    this.roomState = {
      roomCode: this.roomCode,
      mode: safeMode,
      mapId: mapId || 'classic_triad',
      randomSeed: randomSeed || makeRandomSeedCode(),
      cpuDifficulty: cpuDifficulty || 'normal',
      status: 'lobby', // 'lobby' | 'playing' | 'gameover'
      seats: [
        {
          peerId: this.myPeerId,
          name: this.myName,
          isHost: true,
          faction: hostFaction,
          ready: true,
          connected: true,
          isCpu: false,
        },
      ],
    };

    this._emitRoomState();
    return this.roomCode;
  }

  async joinRoom(rawCode, { playerName = 'Guest' } = {}) {
    const code = normalizeRoomCode(rawCode);
    if (code.length !== 4) {
      throw new Error('Enter a valid 4-character Room Code.');
    }

    this.leave();
    this._closed = false;
    this.role = 'guest';
    this.myName = sanitizePlayerName(playerName, 'Guest');
    this.transportKind = detectTransportKind();
    this.transport = createTransport(this.transportKind);
    this._bindTransport(this.transport);

    const info = await this.transport.joinRoom(code);
    this.roomCode = info.roomCode;
    this.myPeerId = info.peerId;

    // Introduce ourselves to the Host
    this.transport.send(info.hostPeerId, {
      type: 'join_req',
      name: this.myName,
    });

    this._startPingLoop();
    return this.roomCode;
  }

  _startPingLoop() {
    clearInterval(this._pingTimer);
    if (!this.isGuest) return;
    this._pingTimer = setInterval(() => {
      if (!this.transport || this._closed) return;
      this.transport.send(null, { type: 'ping', t: performance.now() });
    }, 2000);
  }

  _pickFreeFaction() {
    const taken = new Set((this.roomState?.seats || []).map((s) => s.faction));
    return FACTIONS.find((f) => !taken.has(f)) || FACTIONS[0];
  }

  _maxHumanSeats() {
    return this.roomState?.mode === '3way' ? 3 : 2;
  }

  _broadcastRoomState() {
    if (!this.isHost || !this.roomState || !this.transport) return;
    this.transport.broadcast({ type: 'room_state', state: this.roomState });
    this._emitRoomState();
  }

  _emitRoomState() {
    if (!this.roomState) return;
    this.callbacks.onRoomState?.(this.roomState);
  }

  _handlePeerJoin(peerId) {
    if (this.isHost) {
      // Wait for guest's 'join_req' with their nickname before adding seat
      this.callbacks.onStatus?.('connected', `Peer ${peerId.slice(-4)} connecting...`);
    }
  }

  _handlePeerLeave(peerId, _reason) {
    if (this._closed) return;

    if (this.isGuest) {
      // Host disconnected!
      clearInterval(this._pingTimer);
      const wasPlaying = this.roomState?.status === 'playing';
      this.callbacks.onHostDisconnected?.({ wasPlaying });
      return;
    }

    // Host handling a Guest disconnect
    if (!this.roomState) return;
    const idx = this.roomState.seats.findIndex((s) => s.peerId === peerId);
    if (idx < 0) return;

    const seat = this.roomState.seats[idx];
    if (this.roomState.status === 'playing') {
      // Mid-match disconnect -> seamless AI takeover!
      seat.connected = false;
      seat.isCpu = true;
      seat.ready = false;
      const colorName = FACTION_LABELS[seat.faction] || seat.faction.toUpperCase();
      const notice = `${seat.name} (${colorName}) disconnected — CPU took over`;
      this.callbacks.onGuestDisconnectedInMatch?.({
        peerId,
        faction: seat.faction,
        name: seat.name,
        notice,
      });
      this.transport?.broadcast({
        type: 'notice',
        text: notice,
        faction: seat.faction,
      });
      this._broadcastRoomState();
    } else {
      // Lobby or GameOver -> remove seat cleanly
      this.roomState.seats.splice(idx, 1);
      this.callbacks.onNotice?.(`${seat.name} left the room`, seat.faction);
      this._broadcastRoomState();
    }
  }

  _handleMessage(peerId, msg) {
    if (!msg || typeof msg !== 'object') return;

    // Ping / Pong
    if (msg.type === 'ping' && this.isHost) {
      this.transport?.send(peerId, { type: 'pong', t: msg.t });
      return;
    }
    if (msg.type === 'pong' && this.isGuest) {
      if (typeof msg.t === 'number') {
        this.pingMs = Math.max(1, Math.round(performance.now() - msg.t));
        this.callbacks.onPing?.(this.pingMs);
      }
      return;
    }

    if (this.isHost) {
      this._handleHostMessage(peerId, msg);
    } else {
      this._handleGuestMessage(msg);
    }
  }

  _handleHostMessage(peerId, msg) {
    if (!this.roomState) return;

    if (msg.type === 'join_req') {
      const existing = this.roomState.seats.find((s) => s.peerId === peerId);
      if (existing) {
        existing.name = sanitizePlayerName(msg.name, existing.name);
        existing.connected = true;
        this._broadcastRoomState();
        return;
      }

      if (this.roomState.status === 'playing') {
        this.transport?.send(peerId, {
          type: 'join_rejected',
          reason: 'Match is already in progress. Wait for the next round!',
        });
        return;
      }

      if (this.roomState.seats.length >= this._maxHumanSeats()) {
        this.transport?.send(peerId, {
          type: 'join_rejected',
          reason: `Room ${this.roomCode} is full (${this._maxHumanSeats()} players max in ${
            this.roomState.mode === '1v1' ? '1v1 Duel' : '1v1v1'
          }).`,
        });
        return;
      }

      const defaultName = `Player ${this.roomState.seats.length + 1}`;
      const seat = {
        peerId,
        name: sanitizePlayerName(msg.name, defaultName),
        isHost: false,
        faction: this._pickFreeFaction(),
        ready: false,
        connected: true,
        isCpu: false,
      };
      this.roomState.seats.push(seat);
      this.callbacks.onNotice?.(`${seat.name} joined the room!`, seat.faction);
      this._broadcastRoomState();
      return;
    }

    const seat = this.roomState.seats.find((s) => s.peerId === peerId && s.connected);
    if (!seat) return;

    if (msg.type === 'pick_faction' && this.roomState.status === 'lobby') {
      const wanted = msg.faction;
      if (!FACTIONS.includes(wanted)) return;
      const taken = this.roomState.seats.some((s) => s.peerId !== peerId && s.faction === wanted);
      if (!taken) {
        seat.faction = wanted;
        this._broadcastRoomState();
      }
      return;
    }

    if (msg.type === 'set_ready' && this.roomState.status === 'lobby') {
      seat.ready = Boolean(msg.ready);
      this._broadcastRoomState();
      return;
    }

    if (msg.type === 'cmd' && this.roomState.status === 'playing') {
      // Strictly enforce that this guest can ONLY issue commands for their own verified faction
      this.callbacks.onGuestCommand?.(seat.faction, msg.cmd, seat);
    }
  }

  _handleGuestMessage(msg) {
    if (msg.type === 'join_rejected') {
      const reason = msg.reason || 'Could not join room.';
      this.callbacks.onJoinRejected?.(reason);
      this.leave();
      return;
    }

    if (msg.type === 'room_state' && msg.state) {
      this.roomState = msg.state;
      this._emitRoomState();
      return;
    }

    if (msg.type === 'match_start' && msg.config) {
      this.activeMatchConfig = msg.config;
      if (this.roomState) {
        this.roomState.status = 'playing';
        this._emitRoomState();
      }
      this.callbacks.onMatchStart?.(msg.config, {
        isHost: false,
        myFaction: this.myFaction,
      });
      return;
    }

    if (msg.type === 'snap' && msg.s) {
      this.callbacks.onSnapshot?.(msg.s);
      return;
    }

    if (msg.type === 'return_lobby') {
      if (this.roomState) {
        this.roomState.status = 'lobby';
      }
      this.callbacks.onReturnToLobby?.();
      this._emitRoomState();
      return;
    }

    if (msg.type === 'notice' && msg.text) {
      this.callbacks.onNotice?.(msg.text, msg.faction || null);
    }
  }

  // ---- Lobby Mutators ----

  pickFaction(faction) {
    if (!this.isActive || !FACTIONS.includes(faction)) return;
    if (this.roomState.status !== 'lobby') return;

    if (this.isHost) {
      const taken = this.roomState.seats.some(
        (s) => s.peerId !== this.myPeerId && s.faction === faction
      );
      if (taken) return;
      const seat = this.mySeat;
      if (seat) {
        seat.faction = faction;
        this._broadcastRoomState();
      }
    } else {
      this.transport?.send(null, { type: 'pick_faction', faction });
    }
  }

  toggleReady() {
    if (!this.isActive || this.isHost || this.roomState.status !== 'lobby') return;
    const seat = this.mySeat;
    if (!seat) return;
    const nextReady = !seat.ready;
    seat.ready = nextReady;
    this._emitRoomState();
    this.transport?.send(null, { type: 'set_ready', ready: nextReady });
  }

  hostSetMode(mode) {
    if (!this.isHost || !this.roomState || this.roomState.status !== 'lobby') return;
    const nextMode = mode === '3way' ? '3way' : '1v1';
    if (nextMode === '1v1' && this.roomState.seats.length > 2) {
      this.callbacks.onNotice?.('Switch to 1v1 requires 2 or fewer players in the room.');
      return;
    }
    this.roomState.mode = nextMode;
    this._broadcastRoomState();
  }

  hostSetMap(mapId, reshuffleIfRandom = false) {
    if (!this.isHost || !this.roomState || this.roomState.status !== 'lobby') return;
    if (mapId === 'random' && (reshuffleIfRandom || this.roomState.mapId === 'random')) {
      this.roomState.randomSeed = makeRandomSeedCode();
    }
    this.roomState.mapId = mapId;
    this._broadcastRoomState();
  }

  hostSetCpuDifficulty(diff) {
    if (!this.isHost || !this.roomState || this.roomState.status !== 'lobby') return;
    if (!['easy', 'normal', 'hard'].includes(diff)) return;
    this.roomState.cpuDifficulty = diff;
    this._broadcastRoomState();
  }

  canHostStart() {
    if (!this.isHost || !this.roomState) return { ok: false, reason: 'Only the host can start.' };
    const connectedHumans = this.roomState.seats.filter((s) => !s.isCpu && s.connected);
    if (connectedHumans.length < 2) {
      return { ok: false, reason: 'Waiting for at least 1 friend to join...' };
    }
    const unready = connectedHumans.filter((s) => !s.isHost && !s.ready);
    if (unready.length > 0) {
      return { ok: false, reason: `Waiting for ${unready.map((s) => s.name).join(', ')} to Ready Up` };
    }
    return { ok: true, reason: '' };
  }

  hostStartMatch() {
    if (!this.isHost || !this.roomState) return false;
    const check = this.canHostStart();
    if (!check.ok) {
      this.callbacks.onNotice?.(check.reason);
      return false;
    }

    // Prune any previously disconnected ghost seats before starting a fresh match
    this.roomState.seats = this.roomState.seats.filter((s) => s.connected && !s.isCpu);
    this.roomState.status = 'playing';

    const mode = this.roomState.mode;
    const humanSeats = this.roomState.seats;
    const hostSeat = humanSeats.find((s) => s.isHost) || humanSeats[0];
    const guestSeats = humanSeats.filter((s) => s !== hostSeat);

    const usedFactions = new Set(humanSeats.map((s) => s.faction));
    const remainingFactions = FACTIONS.filter((f) => !usedFactions.has(f));

    // Slot 0 = Host, Slot 1 = Guest 1, Slot 2 = Guest 2 (or CPU fill in 3-Way)
    const slot0 = hostSeat.faction;
    const slot1 = guestSeats[0]?.faction || remainingFactions.shift();
    const slot2 = guestSeats[1]?.faction || remainingFactions.shift();
    const slotFactions = [slot0, slot1, slot2];
    const humanFactions = humanSeats.map((s) => s.faction);

    const seatMeta = [
      { faction: slot0, name: hostSeat.name, isHost: true, isCpu: false, peerId: hostSeat.peerId },
      {
        faction: slot1,
        name: guestSeats[0]?.name || 'CPU',
        isHost: false,
        isCpu: !guestSeats[0],
        peerId: guestSeats[0]?.peerId || null,
      },
    ];
    if (mode === '3way') {
      seatMeta.push({
        faction: slot2,
        name: guestSeats[1]?.name || 'CPU',
        isHost: false,
        isCpu: !guestSeats[1],
        peerId: guestSeats[1]?.peerId || null,
      });
    }

    this._matchCounter += 1;
    const seed =
      this.roomState.mapId === 'random' ? this.roomState.randomSeed : makeRandomSeedCode();
    const config = {
      matchId: this._matchCounter,
      roomCode: this.roomCode,
      mode,
      mapId: this.roomState.mapId,
      seed,
      cpuDifficulty: this.roomState.cpuDifficulty,
      slotFactions,
      humanFactions,
      seatMeta,
      backdropSeed: Math.floor(Math.random() * 999999) + 1,
    };

    this.activeMatchConfig = config;
    this._snapAccum = 0;
    this._pendingEvents = [];

    this._broadcastRoomState();
    this.transport?.broadcast({ type: 'match_start', config });
    this.callbacks.onMatchStart?.(config, {
      isHost: true,
      myFaction: hostSeat.faction,
    });
    return true;
  }

  hostReturnToLobby() {
    if (!this.isHost || !this.roomState) return;
    // Remove disconnected CPU-taken-over seats and reset guest ready flags for next round
    this.roomState.seats = this.roomState.seats.filter((s) => s.connected && !s.isCpu);
    this.roomState.seats.forEach((s) => {
      s.ready = Boolean(s.isHost);
    });
    this.roomState.status = 'lobby';
    if (this.roomState.mapId === 'random') {
      this.roomState.randomSeed = makeRandomSeedCode();
    }
    this._broadcastRoomState();
    this.transport?.broadcast({ type: 'return_lobby' });
    this.callbacks.onReturnToLobby?.();
  }

  hostRematch() {
    if (!this.isHost || !this.roomState) return false;
    this.roomState.seats = this.roomState.seats.filter((s) => s.connected && !s.isCpu);
    if (this.roomState.seats.length < 2) {
      this.hostReturnToLobby();
      return false;
    }
    // In a rematch from gameover, mark all still-connected guests ready & relaunch immediately
    this.roomState.seats.forEach((s) => {
      s.ready = true;
    });
    if (this.roomState.mapId === 'random') {
      this.roomState.randomSeed = makeRandomSeedCode();
    }
    return this.hostStartMatch();
  }

  // ---- Live Match Networking ----

  queueHostEvents(events) {
    if (!this.isHost || !Array.isArray(events) || events.length === 0) return;
    for (let i = 0; i < events.length; i++) {
      this._pendingEvents.push(events[i]);
    }
    // Cap queued events in case of burst
    if (this._pendingEvents.length > 60) {
      this._pendingEvents.splice(0, this._pendingEvents.length - 60);
    }
  }

  tickHostSync(dt, sim, force = false) {
    if (!this.isHost || !this.transport || !sim) return;
    this._snapAccum += dt;
    if (!force && this._snapAccum < SNAPSHOT_INTERVAL_SEC) return;
    this._snapAccum = 0;

    const eventsToSend = this._pendingEvents;
    this._pendingEvents = [];

    const snap = sim.exportSnapshot(eventsToSend);
    this.transport.broadcast({ type: 'snap', s: snap });

    if (sim.status !== 'playing' && this.roomState?.status === 'playing') {
      this.roomState.status = 'gameover';
      this._broadcastRoomState();
    }
  }

  sendGuestCommand(cmd) {
    if (!this.isGuest || !this.transport || this._closed) return false;
    return this.transport.send(null, { type: 'cmd', cmd });
  }

  leave() {
    this._closed = true;
    clearInterval(this._pingTimer);
    this._pingTimer = null;
    this._unsubs.forEach((u) => u());
    this._unsubs = [];
    if (this.transport) {
      try {
        this.transport.close();
      } catch {
        // Ignore
      }
      this.transport = null;
    }
    this.role = null;
    this.roomCode = null;
    this.myPeerId = null;
    this.roomState = null;
    this.activeMatchConfig = null;
    this.pingMs = null;
    this._pendingEvents = [];
  }
}
