// Online play with no server of our own: one player's browser hosts, the rest connect to it (WebRTC via PeerJS).
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname); // copies run on your own computer never join the public matches
const PREFIX = LOCAL ? 'timberfront-dev-' : 'timberfront-v3-', OPT = { reliable: true, serialization: 'json' };
export const MAX_HUMANS = 10;
const newPeer = id => new Promise((ok, no) => {
  const p = id ? new window.Peer(id) : new window.Peer(); const t = setTimeout(() => { p.destroy(); no(Error('timeout')); }, 12000);
  p.once('open', () => { clearTimeout(t); ok(p); }); p.once('error', e => { clearTimeout(t); p.destroy(); no(e); });
});
export class Net {
  constructor() { this.conns = new Map(); this.isHost = true; this.online = false; this.code = ''; this.seq = 1; this.onJoin = this.onMsg = this.onLeave = this.onLost = () => {};
    addEventListener('pagehide', () => this.peer?.destroy()); addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
    let last = performance.now(); setInterval(() => { // a connection that has been silent for 8 seconds is gone
      const now = performance.now(), slept = now - last > 3000; last = now; if (!this.online) return;
      for (const c of this.isHost ? [...this.conns.values()] : [this.up]) { if (!c) continue; if (slept) c.heard = now; if (!this.isHost && c.open) c.send({ t: 'k' }); if (now - c.heard > 8000) c.gone(); }
    }, 1000);
  }
  async host(code) {
    const mine = this.peer = await newPeer(PREFIX + code); this.code = code; this.isHost = true; this.online = true;
    this.peer.on('disconnected', () => { if (!mine.destroyed) mine.reconnect(); }); this.peer.on('error', e => console.warn('net', e.type));
    this.peer.on('connection', c => {
      c.on('open', () => {
        if (this.conns.size >= MAX_HUMANS - 1) { c.send({ t: 'full' }); setTimeout(() => c.close(), 500); return; }
        const id = 'p' + this.seq++; this.conns.set(id, c); this.onJoin(id);
        c.heard = performance.now(); c.on('data', m => { c.heard = performance.now(); if (m && typeof m === 'object' && m.t !== 'k') this.onMsg(id, m); });
        const bye = () => { if (this.conns.delete(id)) this.onLeave(id); }; c.gone = () => { bye(); c.close(); }; c.on('close', bye); c.on('error', bye);
        c.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') bye(); });
      });
    });
  }
  async join(code) {
    const peer = await newPeer(); const c = peer.connect(PREFIX + code, OPT);
    await new Promise((ok, no) => {
      const fail = e => { clearTimeout(t); peer.destroy(); no(e); }, t = setTimeout(() => fail(Error('timeout')), 12000);
      peer.once('error', fail); c.once('data', m => { if (m?.t === 'full') fail(Error('full')); }); c.once('open', () => { clearTimeout(t); ok(); });
    });
    this.peer = peer; this.up = c; this.code = code; this.isHost = false; this.online = true;
    c.heard = performance.now(); c.on('data', m => { c.heard = performance.now(); if (m && typeof m === 'object') this.onMsg('h', m); }); let done = false; const lost = () => { if (!done && this.peer === peer) { done = true; this.onLost(); } }; c.gone = lost;
    c.on('close', lost); c.on('error', lost); c.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') lost(); }); peer.on('error', e => console.warn('net', e.type));
  }
  /** Join an open public match, or start one if there is none. */
  async quick(status) {
    for (let i = 1; i <= 8; i++) {
      const code = 'OPEN' + i; status(`Looking for a match (${i})…`);
      try { await this.join(code); return; } catch (e) {
        if (e.type === 'peer-unavailable') { try { await this.host(code); return; } catch (h) { if (h.type !== 'unavailable-id') throw h; i--; await new Promise(r => setTimeout(r, 800)); if (++this.retry > 3) i++; } }
        else if (e.type === 'network' || e.type === 'server-error') throw e;
      }
    }
    throw Error('No open match found');
  }
  /** Join a private room, or open it if you are the first one there. */
  async room(code) { for (let i = 0; ; i++) try { await this.join(code); return; } catch (e) { if (e.type !== 'peer-unavailable') throw e; try { await this.host(code); return; } catch (h) { if (h.type !== 'unavailable-id' || i > 3) throw h; await new Promise(r => setTimeout(r, 700)); } } }
  /** Leave the current match quietly. */
  close() { const p = this.peer; this.peer = this.up = null; this.conns.clear(); this.online = false; this.isHost = true; this.code = ''; this.retry = 0; p?.destroy(); }
  retry = 0;
  send(m) { if (this.up?.open) this.up.send(m); }
  to(id, m) { const c = this.conns.get(id); if (c?.open) c.send(m); }
  all(m, but) { for (const [id, c] of this.conns) if (id !== but && c.open) c.send(m); }
}
