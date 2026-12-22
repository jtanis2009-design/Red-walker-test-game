/* The online server: every room is one Durable Object that runs the same rules
   as the solo game. It only sends each player what they are allowed to know. */
import '../public/js/data.js';
import '../public/js/core.js';
const Game = globalThis.SPGame;
const ALPHA = 'BCDFGHJKLMNPQRSTVWXZ';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => ALPHA[b % 20]).join('');

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/api/ping') return new Response('paradise');
    if (u.pathname === '/api/new' && req.method === 'POST') {
      for (let i = 0; i < 5; i++) { const c = newCode(), r = await env.ROOMS.get(env.ROOMS.idFromName(c)).fetch('https://room/make'); if (r.ok) return new Response(c); }
      return new Response('Busy', { status: 503 });
    }
    const m = u.pathname.match(/^\/api\/room\/([A-Z]{4})$/);
    if (m) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Needs a websocket', { status: 426 });
      const o = req.headers.get('Origin'); if (o && new URL(o).host !== u.host) return new Response('No', { status: 403 });
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    if (u.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    return env.ASSETS.fetch(req);
  },
};

const KEEP = 3 * 3600 * 1000; // an empty room is thrown away after 3 hours
const OPTIONS = { total: [0, 6, 9, 12, 15], day: [60, 90, 180, 300, 600], diff: ['normal', 'nightmare'], torch: [0, 1] };

export class Room {
  constructor(state) {
    this.state = state; this.socks = new Map(); this.g = null;
    state.blockConcurrencyWhile(async () => { const s = await state.storage.get('g'); if (s) this.g = Game.from(JSON.parse(s)); if (this.g) this.run(); });
  }
  async fetch(req) {
    if (new URL(req.url).pathname === '/make') {
      if (this.g) return new Response('Taken', { status: 409 });
      this.g = new Game({ set: { total: 9, day: 180 } }); await this.save(); return new Response('ok');
    }
    const [a, b] = Object.values(new WebSocketPair()); b.accept(); this.listen(b);
    return new Response(null, { status: 101, webSocket: a });
  }
  async save() { await this.state.storage.put('g', JSON.stringify(this.g)); await this.state.storage.setAlarm(Date.now() + KEEP); }
  async alarm() { if (this.socks.size) return this.save(); clearInterval(this.timer); this.timer = null; this.g = null; await this.state.storage.deleteAll(); }
  listen(ws) {
    let pid = null, count = 0, since = Date.now();
    const drop = () => { if (pid && this.socks.get(pid) && this.socks.get(pid).ws === ws) { this.socks.delete(pid); this.g && this.g.leave(pid, Date.now()); this.all(); } };
    const err = (e, fatal) => { try { ws.send(JSON.stringify({ err: e, fatal })); } catch (x) { /* gone */ } };
    ws.addEventListener('close', drop); ws.addEventListener('error', drop);
    ws.addEventListener('message', (ev) => {
      const now = Date.now(); if (now - since > 5000) { since = now; count = 0; } if (++count > 40 || typeof ev.data !== 'string' || ev.data.length > 1000) return;
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (!m || typeof m !== 'object') return;
      const g = this.g; if (!g) return err('That room does not exist.', true);
      if (m.hello) {
        if (pid || !/^[0-9a-f]{32}$/.test(m.hello)) return;
        const name = String(m.name || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 14) || 'Guest';
        const p = g.join(m.hello, name); if (!p) return err(g.phase === 'lobby' ? 'That room is full.' : 'That game has already started.', true);
        pid = m.hello; const old = this.socks.get(pid); this.socks.set(pid, { ws, seq: Math.max(0, +m.since || 0) }); if (old) { try { old.ws.close(); } catch (e) { /* gone */ } }
        if (!g.host) g.host = pid; this.run(); this.all(); return;
      }
      if (!pid) return; if (m.bye) return drop();
      const host = pid === g.host;
      if (g.phase === 'lobby') {
        if (m.do === 'sit') g.sit(pid, m.t);
        else if (host && m.do === 'set' && OPTIONS[m.k] && OPTIONS[m.k].includes(m.v)) g.set[m.k] = m.v;
        else if (host && m.do === 'start' && Math.max(g.set.total, Object.values(g.people).filter((x) => x.on).length) >= 4) { g.start(now); this.socks.forEach((s) => { s.seq = 0; }); }
      } else if (m.do === 'again') { if (host && g.phase === 'end') { const n = new Game({ set: g.set }); for (const k in g.people) if (g.people[k].on) n.people[k] = g.people[k]; n.host = g.host; this.g = n; this.socks.forEach((s) => { s.seq = 0; }); } } else { const e = g.act(g.people[pid].seat, m, now); if (e) err(e); }
      this.all(); this.save();
    });
  }
  run() {
    if (this.timer) return; let last = '';
    this.timer = setInterval(() => { const g = this.g; if (!g) return; if (!this.socks.size) { clearInterval(this.timer); this.timer = null; return; } if (g.tick(Date.now())) { this.all(); if (g.phase !== last) { last = g.phase; this.save(); } } }, 250);
  }
  all() { const now = Date.now(); for (const [pid, s] of this.socks) { try { s.ws.send(JSON.stringify({ v: this.g.view(pid, now, s.seq) })); s.seq = this.g.log.length; } catch (e) { /* gone */ } } }
}
