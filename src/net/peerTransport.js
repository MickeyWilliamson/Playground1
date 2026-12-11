/**
 * Primal Color 3.1 — Zero-Cost WebRTC PeerJS Transport
 *
 * Lazily loads PeerJS only when the player enters Online Multiplayer so
 * offline / single-player load times stay completely unaffected.
 */

import { MultiplayerTransport, generateRoomCode, normalizeRoomCode } from './transport.js';

const PEER_PREFIX = 'primalcolor-v3-room-';
const PEER_CDN_ESM = 'https://esm.sh/peerjs@1.5.4?bundle';
const PEER_CDN_UMDS = [
  'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
  'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
];

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

let peerCtorPromise = null;

function loadScriptTag(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      if (typeof window !== 'undefined' && window.Peer) {
        resolve(window.Peer);
      } else {
        reject(new Error('PeerJS script loaded without global Peer constructor'));
      }
    };
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

async function loadPeerConstructor() {
  if (typeof window !== 'undefined' && window.Peer) {
    return window.Peer;
  }
  if (peerCtorPromise) return peerCtorPromise;

  peerCtorPromise = (async () => {
    try {
      const mod = await import(PEER_CDN_ESM);
      const PeerCtor = mod.Peer || mod.default;
      if (PeerCtor) return PeerCtor;
    } catch {
      // Fallback to UMD script tags
    }

    for (const url of PEER_CDN_UMDS) {
      try {
        return await loadScriptTag(url);
      } catch {
        // Try next CDN
      }
    }

    peerCtorPromise = null;
    throw new Error(
      'Unable to reach the online matchmaking service. Check your internet connection and try again.'
    );
  })();

  return peerCtorPromise;
}

export class PeerJsTransport extends MultiplayerTransport {
  constructor() {
    super();
    this.peer = null;
    this.connections = new Map(); // peerId -> DataConnection
    this.hostPeerId = null;
    this._closed = false;
  }

  _createPeer(PeerCtor, customId = undefined) {
    const opts = {
      debug: 0,
      config: { iceServers: ICE_SERVERS },
    };
    return customId ? new PeerCtor(customId, opts) : new PeerCtor(opts);
  }

  _wireConnection(conn) {
    const remoteId = conn.peer;

    const handleOpen = () => {
      if (this._closed) {
        try {
          conn.close();
        } catch {
          // Ignore
        }
        return;
      }
      this.connections.set(remoteId, conn);
      this._emitPeerJoin(remoteId);
    };

    const handleData = (data) => {
      if (this._closed) return;
      if (data && typeof data === 'object') {
        this._emitMessage(remoteId, data);
      }
    };

    const handleClose = (reason = 'closed') => {
      if (!this.connections.has(remoteId)) return;
      this.connections.delete(remoteId);
      this._emitPeerLeave(remoteId, reason);
    };

    if (conn.open) {
      handleOpen();
    } else {
      conn.on('open', handleOpen);
    }
    conn.on('data', handleData);
    conn.on('close', () => handleClose('closed'));
    conn.on('error', () => handleClose('error'));
  }

  async hostRoom(preferredCode = null) {
    this._closed = false;
    this.role = 'host';
    this._emitStatus('connecting', 'Creating room...');

    const PeerCtor = await loadPeerConstructor();

    let attempt = 0;
    let code = normalizeRoomCode(preferredCode) || generateRoomCode();

    while (attempt < 4) {
      attempt += 1;
      const peerId = `${PEER_PREFIX}${code}`;
      try {
        await new Promise((resolve, reject) => {
          const peer = this._createPeer(PeerCtor, peerId);
          let settled = false;
          const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            try {
              peer.destroy();
            } catch {
              // Ignore
            }
            reject(new Error('Room creation timed out. Check your network and try again.'));
          }, 12000);

          peer.on('open', (id) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            this.peer = peer;
            this.peerId = id;
            this.roomCode = code;
            resolve();
          });

          peer.on('error', (err) => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              try {
                peer.destroy();
              } catch {
                // Ignore
              }
              reject(err);
              return;
            }
            this._emitStatus('error', err?.message || 'Connection error');
          });
        });
        break;
      } catch (err) {
        if (err && err.type === 'unavailable-id' && attempt < 4) {
          code = generateRoomCode();
          continue;
        }
        this._emitStatus('error', err?.message || 'Failed to host room');
        throw err;
      }
    }

    this.peer.on('connection', (conn) => {
      if (this._closed) {
        try {
          conn.close();
        } catch {
          // Ignore
        }
        return;
      }
      this._wireConnection(conn);
    });

    this.peer.on('disconnected', () => {
      if (!this._closed) {
        this._emitStatus('disconnected', 'Signaling paused (live matches continue)');
      }
    });

    this._emitStatus('ready', `Room ${this.roomCode} ready`);
    return { roomCode: this.roomCode, peerId: this.peerId };
  }

  async joinRoom(rawCode) {
    this._closed = false;
    this.role = 'guest';
    const code = normalizeRoomCode(rawCode);
    if (code.length !== 4) {
      throw new Error('Enter a valid 4-character Room Code.');
    }
    this.roomCode = code;
    this.hostPeerId = `${PEER_PREFIX}${code}`;
    this._emitStatus('connecting', `Joining room ${code}...`);

    const PeerCtor = await loadPeerConstructor();

    await new Promise((resolve, reject) => {
      const peer = this._createPeer(PeerCtor);
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          peer.destroy();
        } catch {
          // Ignore
        }
        reject(
          new Error(
            `Could not connect to room ${code}. Make sure the host is online (strict school/office firewalls may block direct P2P).`
          )
        );
      }, 12000);

      peer.on('open', (id) => {
        this.peer = peer;
        this.peerId = id;
        const conn = peer.connect(this.hostPeerId, { reliable: true });

        conn.on('open', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.connections.set(this.hostPeerId, conn);
          this._emitStatus('connected', `Connected to ${code}`);
          this._emitPeerJoin(this.hostPeerId);
          resolve();
        });

        conn.on('data', (data) => {
          if (this._closed) return;
          if (data && typeof data === 'object') {
            this._emitMessage(this.hostPeerId, data);
          }
        });

        conn.on('close', () => {
          if (!this.connections.has(this.hostPeerId)) return;
          this.connections.delete(this.hostPeerId);
          this._emitPeerLeave(this.hostPeerId, 'closed');
        });

        conn.on('error', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(err || new Error(`Failed to join room ${code}`));
          } else if (this.connections.has(this.hostPeerId)) {
            this.connections.delete(this.hostPeerId);
            this._emitPeerLeave(this.hostPeerId, 'error');
          }
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try {
            peer.destroy();
          } catch {
            // Ignore
          }
          if (err && err.type === 'peer-unavailable') {
            reject(new Error(`Room ${code} was not found. Double-check the code with your host.`));
          } else {
            reject(err || new Error('Failed to join room'));
          }
          return;
        }
        this._emitStatus('error', err?.message || 'Connection error');
      });
    });

    return { roomCode: this.roomCode, peerId: this.peerId, hostPeerId: this.hostPeerId };
  }

  send(peerId, payload) {
    if (this._closed) return false;
    const targetId = peerId || this.hostPeerId;
    const conn = this.connections.get(targetId);
    if (!conn || !conn.open) return false;
    try {
      conn.send(payload);
      return true;
    } catch {
      return false;
    }
  }

  broadcast(payload, excludePeerId = null) {
    if (this._closed) return;
    for (const [id, conn] of this.connections.entries()) {
      if (id === excludePeerId) continue;
      if (conn && conn.open) {
        try {
          conn.send(payload);
        } catch {
          // Ignore individual send error; close event handles drop
        }
      }
    }
  }

  getPeers() {
    return [...this.connections.keys()];
  }

  close() {
    if (this._closed) return;
    this._closed = true;
    for (const conn of this.connections.values()) {
      try {
        conn.close();
      } catch {
        // Ignore
      }
    }
    this.connections.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // Ignore
      }
      this.peer = null;
    }
    this._emitStatus('disconnected', 'Disconnected');
  }
}
