/* Skinwalker's Paradise: the rules and the computer players.
   No page code in here. The same file runs in the browser (solo) and on the
   server (online), so both always follow the same rules. */
(function (root) {
  'use strict';
  const D = root.SPData || require('./data.js');
  const { CAST, TYPES, TYPE_ORDER, CLUES, TRAITS, LINES } = D;
  const K = { clue: 0.45, reveal: 0.45, noise: 0.7, noiseN: 0.85, real: 1.7 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rowOf = (s) => Math.ceil(s / 5);
  const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? v[k] : m));
  const swCount = (n) => (n >= 15 ? 4 : n >= 11 ? 3 : n >= 7 ? 2 : 1);
  const DEFAULTS = { day: 90, total: 15, torch: true, diff: 'normal', pace: 1 };
  const WORDS_AGAINST = /\b(sus|vote|kill|liar|lying|lies|fake|skinwalker|mimic|observer|maker|weird|guilty|it'?s|accuse)\b/i;
  const WORDS_FOR = /\b(trust|safe|innocent|human|leave|clear|believe|not)\b/i;

  class Game {
    constructor(o = {}) {
      Object.assign(this, {
        rs: (o.seed != null ? o.seed : Math.floor(Math.random() * 2 ** 31)) | 0,
        solo: !!o.solo, canon: !!o.canon, set: Object.assign({}, DEFAULTS, o.set),
        phase: 'lobby', ends: 0, len: 0, round: 0, people: {}, players: {}, host: null,
        log: [], clues: [], tier: {}, tv: '', result: null, over: null, killerIdx: 0, killer: null,
        picks: {}, votes: {}, ready: {}, queue: [], nextBot: 0, plan: {}, private: {}, hist: [], started: [], lastSpeaker: 0, scape: null, lines: 0, fresh: null,
      });
    }
    static from(json) { return Object.assign(new Game(), json); }

    // ---------- chance ----------
    r() {
      this.rs = (this.rs + 0x6D2B79F5) | 0;
      let t = Math.imul(this.rs ^ (this.rs >>> 15), 1 | this.rs);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    pick(a) { return a[Math.floor(this.r() * a.length)]; }
    shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
    weighted(a, f) { const w = a.map((x) => Math.max(0, f(x))); let x = this.r() * w.reduce((p, c) => p + c, 0); for (let i = 0; i < a.length; i++) { x -= w[i]; if (x <= 0) return a[i]; } return a[a.length - 1]; }

    // ---------- lobby ----------
    join(pid, name) {
      const old = this.people[pid];
      if (old) { old.on = true; old.offAt = 0; if (name) old.name = name; const p = this.bySeat(old.seat); if (p) p.away = false; return old; }
      if (this.phase !== 'lobby') return null;
      const taken = new Set(Object.values(this.people).map((x) => x.seat));
      const free = CAST.slice(1).map((c) => c.id).filter((s) => !taken.has(s));
      if (!free.length) return null;
      this.people[pid] = { name: String(name || 'Guest').slice(0, 14), seat: this.pick(free), on: true, offAt: 0 };
      if (!this.host || !this.people[this.host]) this.host = pid;
      return this.people[pid];
    }
    leave(pid, now) {
      const x = this.people[pid]; if (!x) return;
      if (this.phase === 'lobby') delete this.people[pid]; else { x.on = false; x.offAt = now; }
      if (this.host === pid) this.host = Object.keys(this.people).find((k) => this.people[k].on) || null;
    }
    sit(pid, seat) {
      const x = this.people[pid]; seat = +seat;
      if (this.phase !== 'lobby' || !x || !CAST[seat] || Object.values(this.people).some((y) => y.seat === seat)) return false;
      x.seat = seat; return true;
    }

    // ---------- lookups ----------
    P(s) { return this.players[s]; }
    bySeat(s) { return this.players[s]; }
    all() { return Object.values(this.players); }
    alive() { return this.all().filter((p) => p.alive); }
    sws() { return this.alive().filter((p) => p.sw); }
    humans() { return this.alive().filter((p) => !p.sw); }
    isBot(p) { return p.bot || p.away; }
    minds() { return this.alive().filter((p) => !p.sw && this.isBot(p)); }
    reals() { return this.alive().filter((p) => !this.isBot(p)); }
    ofType(t) { return this.all().find((p) => p.type === t); }
    pubSus(j) { const h = this.minds().filter((x) => x.seat !== j); return h.length ? h.reduce((a, x) => a + (x.sus[j] || 0), 0) / h.length : 0; }
    trust(h, s) { const p = this.P(s); return p.bot ? clamp(1 - h.sus[s], 0.1, 1) : clamp(p.cred - Math.max(0, h.sus[s]) * 0.8, 0.1, 1.6); }

    // ---------- start ----------
    start(now, opt = {}) {
      const people = Object.entries(this.people).filter(([, x]) => x.on);
      const total = clamp(Math.max(this.set.total, people.length), 4, 15);
      const seats = people.map(([, x]) => x.seat);
      const rest = this.shuffle(CAST.slice(1).map((c) => c.id).filter((s) => !seats.includes(s)));
      while (seats.length < total) seats.push(rest.pop());
      const n = swCount(total), roles = {};
      if (this.canon) Object.assign(roles, { 3: 'mimic', 5: 'fakefriend', 8: 'observer', 11: 'groupmaker' });
      else {
        const types = this.shuffle(TYPE_ORDER).slice(0, n);
        let pool = this.shuffle(seats);
        const me = this.solo && people[0] && people[0][1].seat;
        if (me && opt.side === 'human') pool = pool.filter((s) => s !== me);
        if (me && opt.side === 'sw') { pool = [me].concat(pool.filter((s) => s !== me)); if (TYPE_ORDER.includes(opt.type)) { const i = types.indexOf(opt.type); if (i >= 0) types.splice(i, 1); else types.pop(); types.unshift(opt.type); } }
        types.forEach((t, i) => { roles[pool[i]] = t; });
      }
      this.players = {};
      for (const s of seats.sort((a, b) => a - b)) {
        const real = people.find(([, x]) => x.seat === s);
        this.players[s] = {
          seat: s, name: real ? real[1].name : CAST[s].nick, bot: !real, away: false, alive: true, sw: !!roles[s], type: roles[s] || null,
          ally: this.canon && s === 11, trait: null, torch: this.set.torch && !roles[s] ? 1 : 0, power: 1, cred: this.set.diff === 'nightmare' ? 0.85 : 1,
          sus: {}, lines: 0, echoes: 0, defends: [], accuses: [], calls: [], votes: {}, death: null, saidAt: 0,
        };
      }
      const traits = ['shy', 'leader', 'kind', 'agreeable', 'logical', 'logical'].concat(this.shuffle(['nervous', 'loud', 'joker', 'nervous', 'loud', 'joker', 'logical', 'kind', 'loud', 'shy']));
      this.shuffle(this.all().filter((p) => !p.sw)).forEach((p, i) => { p.trait = traits[i % traits.length]; });
      for (const p of this.all()) for (const s of seats) p.sus[s] = s === p.seat ? -9 : this.r() * 0.15;
      Object.assign(this, { started: seats, log: [], clues: [], tier: {}, round: 1, over: null, result: null, killerIdx: 0, votes: {}, picks: {}, private: {}, hist: [], scape: null });
      this.tv = `${total} FACES ARE IN THIS ROOM. ${n === 1 ? 'ONE OF THEM IS' : n + ' OF THEM ARE'} BORROWED.`;
      this.to('role', this.solo ? 60 : 12, now);
      return true;
    }
    to(phase, secs, now) { this.phase = phase; this.len = secs * 1000; this.ends = now + this.len; this.ready = {}; }

    // ---------- clock ----------
    tick(now) {
      if (this.phase === 'lobby' || this.phase === 'end') return false;
      let ch = false;
      for (const x of Object.values(this.people)) { const p = this.P(x.seat); if (p && !p.bot && !x.on && !p.away && now - x.offAt > 30000) { p.away = true; ch = true; } }
      if (this.phase === 'day' && now >= this.nextBot) { if (this.botTalk()) ch = true; this.nextBot = now + (1700 + this.r() * 1900) * this.set.pace * (1 + this.reals().length * (this.solo ? 0 : 0.7)); }
      if (this.phase === 'vote' || this.phase === 'night') {
        for (const s of Object.keys(this.plan)) if (now >= this.plan[s]) { delete this.plan[s]; const p = this.P(s); if (p && p.alive && this.isBot(p)) { if (this.phase === 'vote') this.botVote(p); else this.botNight(p); ch = true; } }
        if (this.allDone() && this.ends > now + 1200) this.ends = now + 1200;
      }
      if (now >= this.ends) { this.next(now); ch = true; }
      return ch;
    }
    allDone() { const box = this.phase === 'vote' ? this.votes : this.picks; return this.alive().every((p) => box[p.seat] !== undefined); }
    planBots(now, a, b) { this.plan = {}; for (const p of this.alive()) if (this.isBot(p)) this.plan[p.seat] = now + (a + this.r() * (b - a)) * Math.min(1, this.set.pace); }
    next(now) {
      switch (this.phase) {
        case 'role': this.say(0, this.tv, 'tv'); if (this.started.length > 9) this.clue(this.pick(this.sws()).type); this.startDay(now); break;
        case 'day': this.votes = {}; this.flock = this.forgive = null; this.to('vote', this.solo ? 45 : 30, now); this.planBots(now, 1200, 6500); break;
        case 'vote': this.count(); this.to('count', 2.5 + this.result.votes.length * 0.42, now); break;
        case 'count': this.verdict(); this.to('verdict', this.result.out ? 7.5 : 4.5, now); break;
        case 'verdict':
          if (this.over) return this.finish(now);
          this.picks = {}; this.private = {}; this.killer = this.sws()[this.killerIdx++ % this.sws().length].seat;
          this.tv = 'LIGHTS OUT'; this.to('night', this.solo ? 40 : 25, now); this.planBots(now, 2000, 6000); break;
        case 'night': this.dawn(); this.to('dawn', 8, now); break;
        case 'dawn': if (this.over) return this.finish(now); this.round++; this.startDay(now); break;
      }
    }
    finish(now) { this.to('end', 0, now); this.tv = this.over === 'humans' ? 'THANK YOU FOR STAYING AT PARADISE.' : 'ALL FACES ACCOUNTED FOR.'; }
    startDay(now) {
      this.queue = []; this.lines = 0; this.usedFresh = false; this.voice = {};
      const noise = this.set.diff === 'nightmare' ? K.noiseN : K.noise;
      for (const h of this.minds()) for (const p of this.alive()) if (p.seat !== h.seat) h.sus[p.seat] += (this.r() - 0.45) * noise * (1.2 - TRAITS[h.trait].insight * 0.5);
      this.aim();
      for (const c of this.clues) if (c.tier <= 1 && this.ofType(c.type).alive) this.weighBehaviour(c.type, 0.12);
      for (const h of this.minds()) if (h.saw && h.saw.round === this.round - 1) this.queue.unshift({ s: h.seat, do: 'claim', t: h.saw.t });
      const c = this.clues[this.clues.length - 1]; if (c) this.tv = c.x;
      this.to('day', this.set.day, now); this.nextBot = now + 1500;
    }

    // ---------- the log ----------
    say(s, x, k = 'line', o = {}) {
      const e = Object.assign({ i: this.log.length, r: this.round, k, s, x }, o);
      this.log.push(e);
      if (s && !e.w) { this.P(s).lines++; this.lastSpeaker = s; }
      return e;
    }

    // ---------- what real players can do ----------
    act(seat, a, now) {
      const p = this.P(seat); if (!p || !a) return 'No seat';
      const T = a.t != null ? this.P(+a.t) : null, t = T && T.seat;
      if (a.do === 'ready') {
        if (this.phase !== 'day' && this.phase !== 'role') return;
        this.ready[seat] = 1;
        const list = this.reals().length ? this.reals() : this.all().filter((q) => !this.isBot(q));
        if (list.filter((q) => this.ready[q.seat]).length > list.length / 2) { if (this.phase === 'day' || list.every((q) => this.ready[q.seat])) this.ends = now; }
        return;
      }
      if (a.do === 'chat') {
        const x = String(a.x || '').replace(/\s+/g, ' ').trim().slice(0, 160); if (!x) return;
        if (now - p.saidAt < 700) return 'Slow down'; p.saidAt = now;
        if (!p.alive || this.phase === 'end') { this.say(seat, x, 'line', p.alive || this.phase === 'end' ? {} : { w: 'dead' }); return; }
        if (this.phase === 'night') { if (!p.sw) return 'It is dark. Nobody can hear you.'; this.say(seat, x, 'line', { w: 'sw' }); return; }
        this.hear(seat, x); return;
      }
      if (!p.alive) return 'You are dead';
      if (this.phase === 'vote') {
        if (a.do === 'vote') { if (t && (!T.alive || t === seat)) return 'Pick someone else'; this.votes[seat] = t || 0; return; }
        if (a.do === 'power' && p.sw && p.power && T && T.alive) {
          if (p.type === 'fakefriend') { this.forgive = t; p.power = 0; p.used = { r: this.round, t }; return; }
          if (p.type === 'groupmaker') { this.flock = t; p.power = 0; p.used = { r: this.round, t }; return; }
        }
        return;
      }
      if (this.phase === 'night') {
        if (p.sw && a.do === 'kill' && T && T.alive && !T.sw) { this.picks[seat] = t; return; }
        if (p.sw && a.do === 'watch' && p.type === 'observer' && T && T.alive && !T.sw) { p.watch = t; return; }
        if (!p.sw && a.do === 'torch' && p.torch && T && T.alive && t !== seat) { p.torch = 0; p.lit = { r: this.round, t }; this.picks[seat] = t; return; }
        if (!p.sw && a.do === 'still' && this.picks[seat] === undefined) this.picks[seat] = 0;
        return;
      }
      if (this.phase !== 'day') return;
      if (a.do === 'voice' && p.type === 'mimic' && T && T.alive && t !== seat) {
        const x = String(a.x || '').replace(/\s+/g, ' ').trim().slice(0, 160); if (!x) return;
        if (this.voice[seat]) return 'You already borrowed a voice today';
        this.voice[seat] = 1; this.hear(t, x, seat); return;
      }
      if (now - p.saidAt < 700) return 'Slow down'; p.saidAt = now;
      if (!T || !T.alive || t === seat) return;
      if (a.do === 'accuse') { const why = LINES.reason[a.why] ? a.why : 'gut'; this.accuseBy(p, t, why, fill(this.pick(LINES.reason[why]), { t })); }
      else if (a.do === 'defend') this.defendBy(p, t);
      else if (a.do === 'claim') this.claimBy(p, t);
      else if (a.do === 'ask') {
        this.say(seat, fill(this.pick(LINES.ask), { t }), 'ask', { t });
        if (this.isBot(T)) { this.queue.unshift({ s: t, do: 'answer', by: seat }); this.nextBot = Math.min(this.nextBot, now + 900); }
      }
    }
    // free text: the computer players understand "#7 is lying" or "trust Grin"
    hear(seat, x, forgedBy) {
      let t = null; const m = x.match(/#?\b(\d{1,2})\b/);
      if (m && this.P(+m[1])) t = +m[1];
      if (!t) { const low = x.toLowerCase(); const q = this.alive().find((p) => p.seat !== seat && low.includes(p.name.toLowerCase())); if (q) t = q.seat; }
      const p = this.P(seat), o = forgedBy ? { by: forgedBy } : {};
      if (t && t !== seat && this.P(t).alive) {
        if (WORDS_FOR.test(x)) { p.defends.push({ r: this.round, t }); this.pushFor(seat, t, 0.8); this.say(seat, x, 'defend', Object.assign({ t }, o)); return; }
        if (WORDS_AGAINST.test(x)) { p.accuses.push({ r: this.round, t }); this.pushAgainst(seat, t, p.bot ? 0.9 : 0.8 * K.real); this.react(this.say(seat, x, 'accuse', Object.assign({ t }, o))); return; }
        o.t = t;
      }
      this.say(seat, x, 'line', o);
    }
    accuseBy(p, t, why, text) {
      const f = this.fits(why, t); if (!p.bot && f < 1) p.cred = Math.max(0.4, p.cred - 0.04);
      p.accuses.push({ r: this.round, t });
      this.pushAgainst(p.seat, t, p.bot ? (p.sw ? 1 : f * 0.8 + 0.3) : f * K.real);
      const e = this.say(p.seat, text, 'accuse', { t }); this.react(e); return e;
    }
    defendBy(p, t, pool) { p.defends.push({ r: this.round, t }); this.pushFor(p.seat, t, p.bot && p.sw ? 1.3 : 1); return this.say(p.seat, fill(this.pick(pool || LINES.defend), { t }), 'defend', { t }); }
    claimBy(p, t) {
      p.accuses.push({ r: this.round, t }); const twice = p.claimed; p.claimed = 1;
      this.pushAgainst(p.seat, t, twice ? 0.5 : 2.6);
      if (this.P(t).trait) this.P(t).sus[p.seat] += 0.6;
      const e = this.say(p.seat, fill(this.pick(LINES.claim), { t }), 'claim', { t }); this.react(e); return e;
    }

    // ---------- how computer humans change their minds ----------
    pushAgainst(s, t, k, flock) {
      for (const h of this.minds()) { if (h.seat === t || h.seat === s) continue; h.sus[t] += 0.22 * k * this.trust(h, s) * TRAITS[h.trait].pers * (flock && (h.trait === 'agreeable' || h.trait === 'nervous') ? 1.4 : 1); }
      const T = this.P(t); if (this.isBot(T) && !T.sw) T.sus[s] += 0.25;
    }
    pushFor(s, t, k) { for (const h of this.minds()) if (h.seat !== t && h.seat !== s) h.sus[t] = Math.max(-0.5, h.sus[t] - 0.15 * k * this.trust(h, s)); }
    facts(j) {
      const al = this.alive(), p = this.P(j);
      return {
        quiet: al.slice().sort((a, b) => a.lines - b.lines).findIndex((q) => q.seat === j) <= 2, repeats: p.echoes, defends: p.defends.length, orders: p.calls.length,
        votes: Object.entries(p.votes).some(([r, t]) => t && this.P(t).death && this.P(t).death.how === 'vote' && !this.P(t).sw && this.P(t).death.r === +r), screen: this.onScreen(j),
      };
    }
    onScreen(j) { let m = 0; for (const c of this.clues) { if (!this.ofType(c.type).alive) continue; if (c.cands && c.cands.includes(j)) m = Math.max(m, c.tier >= 3 ? (c.tier === 3 ? 1 : 0.2) : 0.5); } return m; }
    fits(why, j) {
      const f = this.facts(j);
      return { quiet: f.quiet ? 1.5 : 0.5, repeats: f.repeats ? 1.7 : 0.45, defends: f.defends >= 2 ? 1.5 : 0.55, orders: f.orders ? 1.5 : 0.5, votes: f.votes ? 1.4 : 0.5, screen: f.screen >= 1 ? 1.8 : f.screen ? 1.2 : 0.4 }[why] || 0.9;
    }
    bestWhy(j) {
      const f = this.facts(j); let b = 'gut', bv = -1;
      for (const [k, v] of [['quiet', f.quiet ? (this.round > 1 ? 0.9 : 0.5) : 0], ['repeats', Math.min(1, f.repeats * 0.5)], ['defends', f.defends >= 2 ? 0.8 : 0], ['orders', f.orders ? 0.8 : 0], ['votes', f.votes ? 0.9 : 0], ['screen', f.screen], ['gut', 0.35]]) { const x = v + this.r() * 0.3; if (x > bv) { bv = x; b = k; } }
      return b;
    }
    aim() {
      const hs = this.humans(); if (!hs.length) { this.scape = null; return; }
      this.scape = this.weighted(hs, (h) => { let w = 0.3 + Math.max(0, this.pubSus(h.seat)) * 2 + h.accuses.filter((a) => this.P(a.t).sw).length * 0.25; if (!h.bot) w += this.set.diff === 'nightmare' ? 0.6 : 0.05; return w * w; }).seat;
    }
    target() { if (!this.scape || !this.P(this.scape).alive) this.aim(); return this.scape; }

    // ---------- computer players talk ----------
    botTalk() {
      while (this.queue.length) { const q = this.queue.shift(), p = this.P(q.s); if (!p.alive || !this.isBot(p)) continue; if (this.queued(p, q)) { this.lines++; return true; } }
      const list = this.alive().filter((p) => this.isBot(p) && p.seat !== this.lastSpeaker); if (!list.length) return false;
      const p = this.weighted(list, (q) => (q.sw ? { observer: 0.22, mimic: 0.7, fakefriend: 0.62, groupmaker: 0.85 * (this.lines < 2 ? 6 : 1) }[q.type] : TRAITS[q.trait].talk));
      if (p.sw) this.swTalk(p); else this.humanTalk(p);
      if (++this.lines % 5 === 0) this.aim();
      return true;
    }
    top(h) { let b = null, bv = -99; for (const p of this.alive()) { if (p.seat === h.seat) continue; const v = h.sus[p.seat] + this.r() * 0.08; if (v > bv) { bv = v; b = p.seat; } } return { t: b, v: h.sus[b] }; }
    lastAcc(no) { for (let i = this.log.length - 1; i >= Math.max(0, this.log.length - 6); i--) { const e = this.log[i]; if (e.r !== this.round) break; if ((e.k === 'accuse' || e.k === 'call' || e.k === 'claim') && e.s !== no && e.t !== no && this.P(e.t).alive) return e; } return null; }
    you() { const r = this.reals(); return r.length ? this.pick(r).seat : this.pick(this.alive()).seat; }
    humanTalk(h) {
      const tr = h.trait, top = this.top(h), r = this.r(), L = (k) => this.say(h.seat, fill(this.pick(LINES[k]), { you: this.you(), r: 1 + Math.floor(this.r() * 3) }));
      if (this.fresh && !this.usedFresh && (tr === 'logical' || r < 0.25) && this.onClue(h, this.fresh)) { this.usedFresh = true; return; }
      const acc = (min) => (top.v > min ? this.accuse(h, top.t) : null); let e = null;
      const la = this.lastAcc(h.seat);
      if (tr === 'shy') e = r < 0.72 ? L('shy') : acc(0.55);
      else if (tr === 'nervous') e = r < 0.4 ? L('nervous') : acc(0.35);
      else if (tr === 'joker') e = r < 0.4 ? L('joker') : acc(0.4);
      else if (tr === 'kind') e = la && h.sus[la.t] < 0.3 && r < 0.6 ? this.defendBy(h, la.t) : r < 0.75 ? L('kind') : acc(0.4);
      else if (tr === 'agreeable') e = la && la.s && h.sus[la.t] > -0.1 && r < 0.7 ? this.agree(h, la.t, la.s) : acc(0.35);
      else if (tr === 'leader') { if (r < 0.3) e = L('plan'); else if (top.v > 0.3) e = this.call(h, top.t, LINES.leaderCall, 1); }
      else if (tr === 'logical') e = (r < 0.4 && this.fact(h)) || acc(0.3);
      else e = acc(0.28);
      if (!e) this.say(h.seat, this.pick(LINES.filler));
    }
    agree(h, t, s) { const e = this.say(h.seat, fill(this.pick(LINES.agree), { s, t }), 'accuse', { t }); this.pushAgainst(h.seat, t, 0.6); this.react(e); return e; }
    call(p, t, pool, k) { const e = this.say(p.seat, fill(this.pick(pool), { t }), 'call', { t }); p.calls.push({ r: this.round, t }); this.pushAgainst(p.seat, t, k, p.sw); this.react(e); return e; }
    accuse(h, t, why) {
      why = why || this.bestWhy(t);
      const pre = fill(this.pick(LINES.accusePrefix[h.sw ? 'sw' : h.trait] || ['']), { t }); let body = fill(this.pick(LINES.reason[why]), { t });
      if (pre.includes('#' + t) && body.startsWith('#' + t)) body = body.replace('#' + t, 'They');
      return this.accuseBy(h, t, why, (pre + body).trim());
    }
    onClue(h, c) {
      const al = (c.cands || []).filter((s) => this.P(s).alive && s !== h.seat);
      if (c.cands) {
        if (!al.length) return null;
        if (al.length <= 3) return this.accuse(h, this.pick(al), 'screen');
        return this.say(h.seat, fill(this.pick(LINES.clueList), { l: al.map((s) => '#' + s).join(', ') }), 'line');
      }
      const key = { observer: (p) => -p.lines, mimic: (p) => p.echoes, fakefriend: (p) => p.defends.length, groupmaker: (p) => p.calls.length }[c.type];
      const b = this.alive().filter((p) => p.seat !== h.seat).sort((x, y) => key(y) - key(x) + (this.r() - 0.5) * 0.3)[0];
      if (this.round === 1 || !b) return this.say(h.seat, this.pick(LINES.puzzled));
      return this.accuse(h, b.seat, { observer: 'quiet', mimic: 'repeats', fakefriend: 'defends', groupmaker: 'orders' }[c.type]);
    }
    fact(h) {
      const o = [], al = this.alive().filter((p) => p.seat !== h.seat);
      const F = (tpl, t, v, k) => o.push(() => { const e = this.say(h.seat, fill(tpl, Object.assign({ t }, v)), 'accuse', { t }); this.pushAgainst(h.seat, t, k); this.react(e); return e; });
      if (this.round > 1 || this.lines > 8) { const q = al.slice().sort((a, b) => a.lines - b.lines)[0]; if (q && q.bot) F(LINES.factQuiet[0], q.seat, { n: q.lines }, 0.4); }
      for (const p of al) {
        for (const d of p.defends) { const x = this.P(d.t); if (x.sw && !x.alive) F(LINES.factDefender[0], p.seat, { d: d.t }, 1.2); }
        for (const c of p.calls) { const x = this.P(c.t); if (!x.sw && x.death && x.death.how === 'vote' && x.death.r === c.r) F(LINES.factCaller[0], p.seat, { d: c.t }, 1); }
      }
      return o.length ? this.pick(o)() : null;
    }
    swTalk(s) {
      const r = this.r(), g = this.target(), mates = this.sws().filter((p) => p !== s), hot = (v) => mates.filter((m) => this.pubSus(m.seat) > v).sort((a, b) => this.pubSus(b.seat) - this.pubSus(a.seat))[0];
      if (this.round > 1 && !s.claimed && r < 0.03 && g) return this.claimBy(s, g);
      if (s.type === 'groupmaker') {
        if (this.lines < 2 && r < 0.7) return this.say(s.seat, this.pick(LINES.groupOpen));
        if (r < 0.62) return this.call(s, g, LINES.groupCall, 1.25);
        const h = hot(0.55); return h && r < 0.8 ? this.defendBy(s, h.seat) : this.accuse(s, g);
      }
      if (s.type === 'fakefriend') {
        const h = hot(0.35), la = this.lastAcc(s.seat);
        if (h && r < 0.75) return this.defendBy(s, h.seat, LINES.friendDefend);
        if (la && r < 0.5) return this.defendBy(s, la.t);
        if (r < 0.75 || this.P(g).bot === false) return this.say(s.seat, fill(this.pick(LINES.friend), { you: this.you() }));
        return this.accuse(s, g);
      }
      if (s.type === 'mimic') {
        if (this.round > 1 && !this.voice[s.seat] && r < 0.12) {
          this.voice[s.seat] = 1; const as = this.pick(this.humans().filter((p) => p.seat !== g).concat(this.humans().filter((p) => p.seat !== g && !p.bot)));
          if (as) return this.hear(as.seat, fill(this.pick(LINES.reason.gut.concat(LINES.leaderCall)), { t: g }), s.seat);
        }
        if (r < 0.68 && this.echo(s)) return; return r < 0.85 ? this.accuse(s, g) : this.say(s.seat, this.pick(LINES.nervous));
      }
      if (r < 0.22) { const e = this.say(s.seat, fill(this.pick(LINES.observerAccuse), { t: g }), 'accuse', { t: g }); s.accuses.push({ r: this.round, t: g }); this.pushAgainst(s.seat, g, 0.8); this.react(e); return e; }
      return this.say(s.seat, this.pick(LINES.observer));
    }
    bend(x) { const r = this.r(); if (r < 0.5) return x; if (r < 0.8) { const w = x.split(' '); if (w.length > 2) { const i = 1 + Math.floor(this.r() * (w.length - 2)); w.splice(i, 0, w[i]); } return w.join(' '); } return x.toLowerCase().replace(/[.!?]+$/, ''); }
    echo(m) {
      const rec = this.log.slice(-9).filter((e) => e.s && !e.w && e.s !== m.seat && !e.done && e.r === this.round && e.x.length >= 10 && e.k !== 'ask' && e.k !== 'claim' && !(e.k !== 'defend' && e.t && this.P(e.t).sw));
      if (!rec.length) return null; const src = this.pick(rec); src.done = 1;
      const e = this.say(m.seat, this.bend(src.x), src.k === 'call' ? 'accuse' : src.k, src.t ? { t: src.t } : {}); m.echoes++;
      if (src.t && (src.k === 'accuse' || src.k === 'call')) { m.accuses.push({ r: this.round, t: src.t }); this.pushAgainst(m.seat, src.t, 0.7); }
      if (src.k === 'defend') { m.defends.push({ r: this.round, t: src.t }); this.pushFor(m.seat, src.t, 0.6); }
      const known = this.clues.some((c) => c.type === 'mimic') ? 2 : 1;
      for (const h of this.minds()) h.sus[m.seat] += 0.05 * TRAITS[h.trait].insight * known;
      const n = this.minds().find((h) => (h.trait === 'logical' || h.trait === 'loud') && this.r() < 0.22 * known); if (n && src.s !== n.seat) this.queue.push({ s: n.seat, do: 'notice', t: m.seat, by: src.s });
      return e;
    }
    react(e) {
      const T = this.P(e.t); if (!T || !T.alive) return; const real = !this.P(e.s).bot;
      if (this.isBot(T) && (real || e.k === 'claim' || this.r() < 0.55) && !this.queue.some((q) => q.s === e.t)) this.queue.push({ s: e.t, do: 'self', by: e.s, x: e.x });
      const f = this.ofType('fakefriend'); if (f && f.alive && T.sw && f !== T && f.seat !== e.s && this.r() < 0.6) this.queue.push({ s: f.seat, do: 'stick', t: e.t });
      if (real) { const a = this.minds().find((h) => h.trait === 'agreeable' && h.seat !== e.t && h.sus[e.t] > 0.1); if (a && this.r() < 0.5) this.queue.push({ s: a.seat, do: 'agree', t: e.t, by: e.s }); }
    }
    queued(p, q) {
      const ok = !q.t || this.P(q.t).alive;
      if (q.do === 'claim') return ok && this.claimBy(p, q.t);
      if (q.do === 'stick') return ok && this.defendBy(p, q.t, LINES.friendDefend);
      if (q.do === 'agree') return ok && this.agree(p, q.t, q.by);
      if (q.do === 'notice') { if (!ok) return null; p.accuses.push({ r: this.round, t: q.t }); this.pushAgainst(p.seat, q.t, 1.5); const e = this.say(p.seat, fill(this.pick(LINES.noticeEcho), { t: q.t, s: q.by }), 'accuse', { t: q.t }); this.react(e); return e; }
      if (q.do === 'answer') return this.answer(p, q.by);
      // answering an accusation
      if (!p.sw) {
        let x = this.pick(LINES.selfHuman); this.pushFor(p.seat, p.seat, 0.6);
        if (q.by && this.P(q.by).alive && this.r() < 0.35) { this.pushAgainst(p.seat, q.by, 0.5); return this.say(p.seat, x + ' ' + fill(this.pick(LINES.counter), { s: q.by }), 'accuse', { t: q.by }); }
        return this.say(p.seat, x);
      }
      let x = this.pick(LINES.swSelf[p.type]);
      if (x === '{mirror}') { p.echoes++; this.pushAgainst(p.seat, q.by, 0.6); return this.say(p.seat, q.x.split('#' + p.seat).join('#' + q.by), 'accuse', { t: q.by }); }
      return this.say(p.seat, fill(x, { t: this.target() }));
    }
    answer(p, by) {
      const g = this.target(); let x;
      if (p.sw && this.r() < (this.set.diff === 'nightmare' ? 0.6 : 0.78)) { x = this.pick(LINES.answer[p.type]); if (x === '{echo}') { const s = this.log.slice(-8).filter((e) => e.s && !e.w && e.s !== p.seat && e.k !== 'ask').pop(); x = s ? this.bend(s.x) : 'Same as you.'; p.echoes++; } } else x = this.pick(LINES.answer.human);
      return this.say(p.seat, fill(x, { you: by, n: this.P(by).lines, t: p.sw ? g : this.top(p).t }), 'line', { t: by });
    }

    // ---------- the vote ----------
    tally() { const c = {}; for (const t of Object.values(this.votes)) if (t) c[t] = (c[t] || 0) + 1; return c; }
    botVote(v) {
      const c = this.tally(); let t = 0;
      if (v.sw) {
        const n = this.alive().length, doomed = this.sws().find((m) => m !== v && v.type !== 'fakefriend' && (c[m.seat] || 0) >= Math.ceil(n * 0.4));
        const mate = this.sws().find((m) => m !== v && (c[m.seat] || 0) >= Math.ceil(n * 0.3));
        if (v.type === 'fakefriend' && v.power && mate) { this.forgive = mate.seat; v.power = 0; v.used = { r: this.round, t: mate.seat }; }
        if (v.type === 'groupmaker' && v.power && this.round > 1 && this.r() < 0.4) { this.flock = this.target(); v.power = 0; v.used = { r: this.round, t: this.scape }; }
        t = doomed && this.r() < 0.6 ? doomed.seat : this.target();
      } else {
        let b = 0, bv = -99; for (const p of this.alive()) { if (p === v) continue; const x = v.sus[p.seat] + (c[p.seat] || 0) * 0.07 + this.r() * 0.12; if (x > bv) { bv = x; b = p.seat; } }
        t = bv > 0.42 ? b : 0;
      }
      this.votes[v.seat] = t;
    }
    count() {
      const votes = this.shuffle(this.alive()).map((p) => {
        let t = this.votes[p.seat] || 0, led = 0;
        if (!t && this.flock && this.flock !== p.seat && this.P(this.flock).alive) { t = this.flock; led = 1; }
        p.votes[this.round] = t; return { s: p.seat, t, led };
      });
      const c = {}; for (const v of votes) if (v.t) c[v.t] = (c[v.t] || 0) + 1;
      let saved = 0; if (this.forgive && c[this.forgive]) { saved = Math.min(2, c[this.forgive]); c[this.forgive] -= saved; }
      const max = Math.max(0, ...Object.values(c)), top = Object.keys(c).filter((k) => c[k] === max);
      const out = max >= 2 && top.length === 1 ? +top[0] : 0;
      this.result = { votes, tally: c, out, tie: max >= 2 && top.length > 1, saved, led: votes.filter((v) => v.led).length, shown: false };
      this.tv = 'COUNTING THE VOTES';
    }
    verdict() {
      const R = this.result; R.shown = true;
      const notes = []; if (R.led) notes.push(`${R.led} SILENT ${R.led === 1 ? 'VOTE' : 'VOTES'} FOLLOWED THE SHEPHERD.`); if (R.saved) notes.push(`${R.saved} ${R.saved === 1 ? 'VOTE WAS' : 'VOTES WERE'} FORGIVEN BY A FRIEND.`);
      if (R.out) {
        const p = this.P(R.out); this.kill(p, 'vote');
        this.tv = p.ally ? `#${p.seat} WAS NOT A SKINWALKER. HE CHOSE THEIR SIDE.` : p.sw ? `#${p.seat} WAS ${TYPES[p.type].name.toUpperCase()}.` : `#${p.seat} WAS HUMAN.`;
        this.learn(p);
      } else this.tv = R.tie ? 'A TIE. NOBODY LEAVES.' : 'NOT ENOUGH VOTES. NOBODY LEAVES.';
      this.say(0, this.tv + (notes.length ? ' ' + notes.join(' ') : ''), R.out ? 'death' : 'tv', R.out ? { t: R.out } : {});
      if (R.out && !this.P(R.out).sw && !this.over) this.nextClue();
      this.hist.push({ r: this.round, k: 'vote', t: R.out, led: R.led, saved: R.saved });
    }
    learn(p) {
      const acc = new Set(this.log.filter((e) => e.r === this.round && e.t === p.seat && ['accuse', 'call', 'claim'].includes(e.k)).map((e) => e.s));
      for (const h of this.minds()) for (const q of this.alive()) {
        if (q === h) continue; const voted = q.votes[this.round] === p.seat, def = q.defends.filter((d) => d.t === p.seat).length;
        if (p.sw) { h.sus[q.seat] += def * (0.45 * TRAITS[h.trait].insight + 0.15) * K.reveal - (acc.has(q.seat) ? 0.2 : 0) - (voted ? 0.05 : 0); } else h.sus[q.seat] += (q.calls.filter((c) => c.t === p.seat && c.r === this.round).length * 0.5 + (voted ? 0.12 : 0) + (acc.has(q.seat) ? 0.08 : 0)) * K.reveal + (this.log.some((e) => e.k === 'claim' && e.s === q.seat && e.t === p.seat) ? 1.5 : 0);
      }
      for (const q of this.alive()) if (!q.bot && acc.has(q.seat)) q.cred = clamp(q.cred + (p.sw ? 0.3 : -0.2), 0.4, 1.8);
    }
    kill(p, how) { p.alive = false; p.death = { r: this.round, how }; const s = this.sws().length, h = this.humans().length; if (!s) this.over = 'humans'; else if (h < s || (h === s && this.set.diff === 'nightmare')) this.over = 'skinwalkers'; }

    // ---------- night ----------
    botNight(p) {
      if (!p.sw) { this.picks[p.seat] = 0; if (p.torch) { const top = this.top(p); if (this.r() < (top.v > 0.8 ? 0.3 : 0.1)) { p.torch = 0; p.lit = { r: this.round, t: top.t }; this.picks[p.seat] = top.t; } } return; }
      const mate = this.sws().find((m) => !this.isBot(m) && this.picks[m.seat]); if (mate) { this.picks[p.seat] = this.picks[mate.seat]; return; }
      const mx = Math.max(1, ...this.humans().map((h) => h.lines));
      this.picks[p.seat] = this.weighted(this.humans(), (h) => {
        let w = 1 + h.accuses.filter((a) => this.P(a.t).sw).length * 0.6;
        if (h.lit && h.lit.t === p.seat) w += 3;
        if (p.type === 'observer') w += h.lines / mx * 2; if (p.type === 'fakefriend' && h.accuses.some((a) => a.t === p.seat)) w += 2; if (p.type === 'groupmaker' && (h.trait === 'leader' || h.trait === 'logical')) w += 1.5;
        if (!h.bot) w *= this.set.diff === 'nightmare' ? 1.6 : this.round === 1 ? 0.2 : 0.8;
        return w;
      }).seat;
    }
    dawn() {
      const c = {}; for (const s of this.sws()) { const t = this.picks[s.seat]; if (t && this.P(t).alive) c[t] = (c[t] || 0) + 1; }
      const max = Math.max(0, ...Object.values(c)), top = Object.keys(c).filter((k) => c[k] === max).map(Number), kp = this.picks[this.killer];
      const v = !top.length ? 0 : top.includes(kp) ? kp : this.pick(top);
      const priv = (s, x) => { (this.private[s] = this.private[s] || []).push(x); this.say(0, x, 'private', { w: s }); };
      if (v) this.kill(this.P(v), 'night');
      let lit = 0;
      for (const p of this.all()) if (p.lit && p.lit.r === this.round) {
        const hit = p.lit.t === this.killer; if (hit) lit++; p.lit.hit = hit;
        if (p.alive) { priv(p.seat, hit ? `YOUR LIGHT FOUND #${p.lit.t}'S CHAIR. IT WAS EMPTY.` : `YOUR LIGHT FOUND #${p.lit.t}. THEY WERE IN THEIR CHAIR.`); if (hit) { p.sus[p.lit.t] += 3; p.saw = { round: this.round, t: p.lit.t }; } else p.sus[p.lit.t] -= 0.2; }
      }
      if (lit) priv(this.killer, 'A LIGHT TOUCHED YOUR EMPTY CHAIR. SOMEONE KNOWS.');
      for (const s of this.sws()) if (s.watch) { const w = this.P(s.watch); priv(s.seat, w.lit && w.lit.r === this.round ? `#${w.seat} USED A FLASHLIGHT ON #${w.lit.t} TONIGHT.` : w.torch ? `#${w.seat} STILL HAS A FLASHLIGHT.` : `#${w.seat} HAS NO FLASHLIGHT.`); s.watch = 0; }
      this.hist.push({ r: this.round, k: 'night', t: v, by: this.killer, lit: this.all().filter((p) => p.lit && p.lit.r === this.round).map((p) => ({ s: p.seat, t: p.lit.t, hit: p.lit.hit })) });
      this.result = { night: true, out: v };
      this.tv = v ? fill(this.pick(D.KILL_TEXT), { v }) : 'EVERYONE WOKE UP. THAT IS NEW.';
      this.say(0, this.tv, v ? 'death' : 'tv', v ? { t: v } : {});
      if (v && !this.over) this.nextClue();
    }

    // ---------- clues on the screens ----------
    nextClue() {
      const cap = this.set.diff === 'nightmare' ? 3 : 5, open = this.sws().map((p) => p.type).filter((t) => (this.tier[t] || 0) < cap); if (!open.length) return;
      const m = Math.min(...open.map((t) => this.tier[t] || 0)); this.clue(this.pick(open.filter((t) => (this.tier[t] || 0) === m)));
    }
    clue(type) {
      const tier = this.tier[type] || 0, s = this.ofType(type), N = TYPES[type].name.toUpperCase(), c = { r: this.round, type, tier }; this.tier[type] = tier + 1;
      const near = (x) => [x % 5 !== 1 ? x - 1 : 0, x % 5 ? x + 1 : 0].filter((y) => this.P(y));
      const parity = () => { c.cands = this.started.filter((x) => x % 2 === s.seat % 2); c.x = `${N}'S NUMBER IS ${s.seat % 2 ? 'ODD' : 'EVEN'}.`; };
      if (tier === 0) c.x = CLUES[type][0];
      else if (tier === 1 && this.solo) c.x = CLUES[type][1];
      else if (tier === 1) { const r = s.votes[this.round] !== undefined ? this.round : this.round - 1, t = s.votes[r]; c.x = t ? `${N} VOTED FOR #${t} IN ROUND ${r}.` : `${N} DID NOT VOTE IN ROUND ${r}.`; c.cands = this.started.filter((x) => (this.P(x).votes[r] || 0) === (t || 0) && this.P(x).votes[r] !== undefined); }
      else if (tier === 2) { c.cands = this.started.filter((x) => rowOf(x) === rowOf(s.seat)); c.x = `${N} SITS IN ROW ${rowOf(s.seat)}.`; }
      else if (tier === 3 && near(s.seat).length) { const k = this.pick(near(s.seat)); c.cands = near(k); c.x = `${N} SITS BESIDE #${k}.`; } else parity();
      this.clues.push(c); this.fresh = c; this.usedFresh = false; this.say(0, c.x, 'clue');
      if (!c.cands) { if (this.lines || this.round > 1) this.weighBehaviour(type, tier ? 0.4 : 0.25); return; }
      const w = { 1: 0.22, 2: 0.22, 3: 0.5, 4: 0.08 }[tier] || 0.1;
      for (const h of this.minds()) for (const x of c.cands) if (x !== h.seat && this.P(x).alive) h.sus[x] += w * TRAITS[h.trait].insight * K.clue;
    }
    weighBehaviour(type, k) {
      const al = this.alive(), mx = Math.max(1, ...al.map((p) => p.lines));
      const v = al.map((p) => ({ observer: 1 - p.lines / mx, mimic: p.echoes + (p.trait === 'agreeable' ? 0.5 : 0), fakefriend: p.defends.length, groupmaker: p.calls.length }[type])), top = Math.max(0.001, ...v);
      for (const h of this.minds()) al.forEach((p, i) => { if (p !== h) h.sus[p.seat] += K.clue * k * TRAITS[h.trait].insight * v[i] / top + (this.r() - 0.5) * 0.05; });
    }

    // ---------- what one person is allowed to see ----------
    view(pid, now, since = 0) {
      const me = this.people[pid], my = me && this.P(me.seat), end = this.phase === 'end', all = end || (my && !my.alive);
      const seesSw = my && my.sw, R = this.result;
      const v = {
        phase: this.phase, left: Math.max(0, this.ends - now), len: this.len, round: this.round, tv: this.tv, clues: this.clues.map((c) => ({ r: c.r, type: c.type, x: c.x })), over: this.over, set: this.set, solo: this.solo, canon: this.canon,
        people: Object.entries(this.people).map(([k, x]) => ({ seat: x.seat, name: x.name, on: x.on, host: k === this.host, me: k === pid })), host: pid === this.host, seat: me ? me.seat : 0,
        ready: Object.keys(this.ready).length, need: this.reals().length,
        players: this.all().map((p) => {
          const q = { seat: p.seat, name: p.name, bot: p.bot, away: p.away, alive: p.alive, lines: p.lines, votes: this.phase === 'count' ? Object.assign({}, p.votes, { [this.round]: undefined }) : p.votes, death: p.death, voted: this.phase === 'vote' && this.votes[p.seat] !== undefined };
          if (all || !p.alive || p === my || (seesSw && p.sw)) { q.role = p.type || 'human'; q.ally = p.ally; }
          return q;
        }),
        result: R && (R.shown || R.night) ? R : R && this.phase === 'count' ? { votes: R.votes.map((x) => ({ s: x.s, t: x.t })) } : null,
        log: this.log.filter((e) => e.i >= since && (end || !e.w || e.w === (my && my.seat) || (e.w === 'sw' && (seesSw || all)) || (e.w === 'dead' && all))).map((e) => { const o = { i: e.i, r: e.r, k: e.k, s: e.s, x: e.x, t: e.t, w: e.w }; if (e.by && (all || e.by === (my && my.seat))) o.by = e.by; return o; }),
        seq: this.log.length,
      };
      if (my) v.me = { seat: my.seat, sw: my.sw, type: my.type, ally: my.ally, alive: my.alive, torch: my.torch, power: my.power, voice: !!(this.voice && this.voice[my.seat]), vote: this.votes[my.seat], pick: this.picks[my.seat], watch: my.watch || 0, ready: !!this.ready[my.seat], hunter: this.phase === 'night' && seesSw ? this.killer : 0, picks: this.phase === 'night' && seesSw ? Object.fromEntries(this.sws().map((s) => [s.seat, this.picks[s.seat] || 0])) : null, aim: my.used && my.used.r === this.round ? my.used.t : 0 };
      if (end) { v.hist = this.hist; v.used = this.all().filter((p) => p.used).map((p) => ({ s: p.seat, type: p.type, r: p.used.r, t: p.used.t })); }
      return v;
    }
  }
  Game.swCount = swCount;
  root.SPGame = Game;
  if (typeof module !== 'undefined') module.exports = Game;
})(typeof window !== 'undefined' ? window : globalThis);
