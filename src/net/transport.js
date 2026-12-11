/**
 * Primal Color 3.1 — Swappable Multiplayer Transport Interface & Room Code Helpers
 *
 * All online networking flows through this clean adapter interface so the game
 * can run today on zero-cost WebRTC P2P (PeerJsTransport) on GitHub Pages and
 * swap to a dedicated WebSocket / relay backend later without changing game code.
 */

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a readable 4-character Room Code (omitting confusing 0/O and 1/I).
 */
export function generateRoomCode(length = 4) {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return out;
}

/**
 * Normalizes user-entered room codes to uppercase valid characters (max 4).
 */
export function normalizeRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
}

/**
 * Abstract base contract for Primal Color multiplayer transports.
 */
export class MultiplayerTransport {
  constructor() {
    this.role = null; // 'host' | 'guest'
    this.roomCode = null;
    this.peerId = null;
    this._messageHandlers = new Set();
    this._joinHandlers = new Set();
    this._leaveHandlers = new Set();
    this._statusHandlers = new Set();
  }

  /** @returns {Promise<{ roomCode: string, peerId: string }>} */
  async hostRoom(_roomCode) {
    throw new Error('hostRoom() must be implemented by transport subclass');
  }

  /** @returns {Promise<{ roomCode: string, peerId: string, hostPeerId: string }>} */
  async joinRoom(_roomCode) {
    throw new Error('joinRoom() must be implemented by transport subclass');
  }

  send(_peerId, _payload) {
    throw new Error('send() must be implemented by transport subclass');
  }

  broadcast(_payload, _excludePeerId = null) {
    throw new Error('broadcast() must be implemented by transport subclass');
  }

  getPeers() {
    return [];
  }

  close() {}

  onMessage(fn) {
    this._messageHandlers.add(fn);
    return () => this._messageHandlers.delete(fn);
  }

  onPeerJoin(fn) {
    this._joinHandlers.add(fn);
    return () => this._joinHandlers.delete(fn);
  }

  onPeerLeave(fn) {
    this._leaveHandlers.add(fn);
    return () => this._leaveHandlers.delete(fn);
  }

  onStatus(fn) {
    this._statusHandlers.add(fn);
    return () => this._statusHandlers.delete(fn);
  }

  _emitMessage(peerId, payload) {
    for (const fn of this._messageHandlers) {
      try {
        fn(peerId, payload);
      } catch (err) {
        console.error('[MP transport message handler]', err);
      }
    }
  }

  _emitPeerJoin(peerId) {
    for (const fn of this._joinHandlers) {
      try {
        fn(peerId);
      } catch (err) {
        console.error('[MP transport join handler]', err);
      }
    }
  }

  _emitPeerLeave(peerId, reason = 'closed') {
    for (const fn of this._leaveHandlers) {
      try {
        fn(peerId, reason);
      } catch (err) {
        console.error('[MP transport leave handler]', err);
      }
    }
  }

  _emitStatus(status, detail = '') {
    for (const fn of this._statusHandlers) {
      try {
        fn(status, detail);
      } catch (err) {
        console.error('[MP transport status handler]', err);
      }
    }
  }
}
