/**
 * Primal Color 3.1 — Local Multi-Tab BroadcastChannel Transport
 *
 * Implements the exact same MultiplayerTransport contract over the browser's
 * native BroadcastChannel API (activated via ?mp=local). Enables instant
 * zero-network two-tab testing and automated Playwright E2E multiplayer QA.
 */

import { MultiplayerTransport, generateRoomCode, normalizeRoomCode } from './transport.js';

export class BroadcastChannelTransport extends MultiplayerTransport {
  constructor() {
    super();
    this.channel = null;
    this.peers = new Set();
    this.hostPeerId = null;
    this._closed = false;
    this._joinResolve = null;
    this._joinReject = null;
    this._joinTimer = null;
  }

  _openChannel(code) {
    if (typeof BroadcastChannel === 'undefined') {
      throw new Error('BroadcastChannel is not supported in this browser.');
    }
    this.channel = new BroadcastChannel(`primal-color-local-room-${code}`);
    this.channel.onmessage = (ev) => {
      if (this._closed) return;
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.from === this.peerId) return;
      if (msg.to && msg.to !== this.peerId) return;

      if (msg.ctrl === 'hello' && this.role === 'host') {
        this.peers.add(msg.from);
        this.channel.postMessage({
          ctrl: 'welcome',
          from: this.peerId,
          to: msg.from,
        });
        this._emitPeerJoin(msg.from);
        return;
      }

      if (msg.ctrl === 'welcome' && this.role === 'guest') {
        if (this._joinResolve) {
          clearTimeout(this._joinTimer);
          this.hostPeerId = msg.from;
          this.peers.add(msg.from);
          const resolve = this._joinResolve;
          this._joinResolve = null;
          this._joinReject = null;
          this._emitStatus('connected', `Connected to ${this.roomCode}`);
          this._emitPeerJoin(msg.from);
          resolve({
            roomCode: this.roomCode,
            peerId: this.peerId,
            hostPeerId: this.hostPeerId,
          });
        }
        return;
      }

      if (msg.ctrl === 'bye') {
        if (this.peers.has(msg.from)) {
          this.peers.delete(msg.from);
          this._emitPeerLeave(msg.from, 'closed');
        }
        return;
      }

      if (msg.ctrl === 'data') {
        this._emitMessage(msg.from, msg.payload);
      }
    };
  }

  async hostRoom(preferredCode = null) {
    this._closed = false;
    this.role = 'host';
    this.roomCode = normalizeRoomCode(preferredCode) || generateRoomCode();
    this.peerId = `local-host-${this.roomCode}-${Math.random().toString(36).slice(2, 6)}`;
    this._openChannel(this.roomCode);
    this._emitStatus('ready', `Local Room ${this.roomCode} ready`);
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
    this.peerId = `local-guest-${Math.random().toString(36).slice(2, 8)}`;
    this._openChannel(code);
    this._emitStatus('connecting', `Joining local room ${code}...`);

    return new Promise((resolve, reject) => {
      this._joinResolve = resolve;
      this._joinReject = reject;
      this._joinTimer = setTimeout(() => {
        if (this._joinReject) {
          const rej = this._joinReject;
          this._joinResolve = null;
          this._joinReject = null;
          this.close();
          rej(new Error(`Room ${code} was not found.`));
        }
      }, 4000);

      // Announce arrival (retry twice quickly in case Host tab was just initializing)
      const sendHello = () => {
        if (!this._closed && this.channel && this._joinResolve) {
          this.channel.postMessage({ ctrl: 'hello', from: this.peerId });
        }
      };
      sendHello();
      setTimeout(sendHello, 180);
      setTimeout(sendHello, 500);
    });
  }

  send(peerId, payload) {
    if (this._closed || !this.channel) return false;
    const targetId = peerId || this.hostPeerId;
    if (!targetId || !this.peers.has(targetId)) return false;
    this.channel.postMessage({
      ctrl: 'data',
      from: this.peerId,
      to: targetId,
      payload,
    });
    return true;
  }

  broadcast(payload, excludePeerId = null) {
    if (this._closed || !this.channel) return;
    for (const id of this.peers) {
      if (id === excludePeerId) continue;
      this.channel.postMessage({
        ctrl: 'data',
        from: this.peerId,
        to: id,
        payload,
      });
    }
  }

  getPeers() {
    return [...this.peers];
  }

  close() {
    if (this._closed) return;
    this._closed = true;
    clearTimeout(this._joinTimer);
    if (this.channel) {
      try {
        this.channel.postMessage({ ctrl: 'bye', from: this.peerId });
        this.channel.close();
      } catch {
        // Ignore
      }
      this.channel = null;
    }
    this.peers.clear();
    this._emitStatus('disconnected', 'Disconnected');
  }
}
