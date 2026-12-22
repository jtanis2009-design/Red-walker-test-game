/* Skinwalker Paradise — the social deduction engine.
   No DOM in here: the UI asks for the next line, sends player actions,
   and runs votes and nights. That keeps it testable from Node (see tools/sim.js). */
(function (root) {
  'use strict';
  const D = root.SPData || (typeof require !== 'undefined' ? require('./data.js') : null);
  const { CAST, TYPES, TYPE_ORDER, CLUES, TRAITS, LINES } = D;

  const DAY_SECONDS = 600; // "every 10 minutes the room goes dark"
  const K = { clue: 0.45, reveal: 0.45, noise: 0.7, noiseN: 0.85, you: 1.7 }; // balance knobs (see tools/sim.js)
  const SEATS = 15;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rowOf = (id) => Math.ceil(id / 5);
  const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));

  class Engine {
    constructor(opts = {}) {
      this.rng = mulberry32(opts.seed != null ? opts.seed : (Date.now() ^ 0x5942));
      this.mode = opts.mode || 'random';
      this.diff = opts.diff || 'normal';
      this.you = this.mode === 'canon' ? 1 : (opts.youSeat || 1 + Math.floor(this.rng() * SEATS));
      this.round = 1;
      this.clock = 0;
      this.log = [];
      this.queue = [];
      this.clues = [];
      this.clueTier = { observer: 0, mimic: 0, fakefriend: 0, groupmaker: 0 };
      this.cred = this.diff === 'nightmare' ? 0.85 : 1;
      this.freshClue = null;
      this.dayLineCount = 0;
      this.lastSpeaker = 0;
      this.nightKillerIdx = 0;
      this.deaths = [];
      this.scapegoat = null;
      this.over = null;
      this._setupPlayers();
    }

    r() { return this.rng(); }
    pick(arr) { return arr[Math.floor(this.r() * arr.length)]; }
    shuffle(arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
    weighted(items, wf) {
      const ws = items.map(wf); const tot = ws.reduce((a, b) => a + Math.max(0, b), 0);
      if (tot <= 0) return this.pick(items);
      let x = this.r() * tot;
      for (let i = 0; i < items.length; i++) { x -= Math.max(0, ws[i]); if (x <= 0) return items[i]; }
      return items[items.length - 1];
    }

    _setupPlayers() {
      const roles = {};
      if (this.mode === 'canon') {
        Object.assign(roles, { 3: 'mimic', 5: 'fakefriend', 8: 'observer', 11: 'groupmaker' });
      } else {
        const others = this.shuffle([...Array(SEATS)].map((_, i) => i + 1).filter((i) => i !== this.you));
        const types = this.shuffle(TYPE_ORDER);
        types.forEach((t, i) => { roles[others[i]] = t; });
      }
      // human traits: guarantee the red herrings exist
      const npcHumans = this.shuffle([...Array(SEATS)].map((_, i) => i + 1).filter((i) => i !== this.you && !roles[i]));
      const base = ['shy', 'leader', 'kind', 'agreeable', 'logical', 'logical'];
      const extra = ['nervous', 'loud', 'joker', 'nervous', 'loud', 'joker', 'logical', 'kind'];
      const traits = base.concat(this.shuffle(extra)).slice(0, npcHumans.length);
      const traitOf = {}; npcHumans.forEach((id, i) => { traitOf[id] = traits[i]; });

      this.players = [null];
      for (let id = 1; id <= SEATS; id++) {
        const p = {
          id, nick: CAST[id].nick, alive: true, you: id === this.you,
          sw: !!roles[id], type: roles[id] || null, trait: traitOf[id] || null,
          sus: new Array(SEATS + 1).fill(0),
          lines: 0, echoes: 0, defends: [], accuses: [], calls: [], votes: {},
          death: null,
        };
        for (let j = 1; j <= SEATS; j++) p.sus[j] = j === id ? -9 : this.r() * 0.15;
        this.players.push(p);
      }
    }

    // ---------- queries ----------
    P(id) { return this.players[id]; }
    alive() { return this.players.filter((p) => p && p.alive); }
    aliveIds() { return this.alive().map((p) => p.id); }
    npcHumans() { return this.alive().filter((p) => !p.sw && !p.you); }
    swAlive() { return this.alive().filter((p) => p.sw); }
    humansAlive() { return this.alive().filter((p) => !p.sw); }
    swOfType(t) { return this.players.find((p) => p && p.sw && p.type === t); }
    publicSus(j) {
      const hs = this.npcHumans().filter((h) => h.id !== j);
      if (!hs.length) return 0;
      return hs.reduce((a, h) => a + h.sus[j], 0) / hs.length;
    }
    trust(h, s) {
      if (s === this.you) return clamp(this.cred - Math.max(0, h.sus[s]) * 0.8, 0.1, 1.6);
      return clamp(1 - h.sus[s], 0.1, 1);
    }
    youAlive() { return this.P(this.you).alive; }
    dayTimeLeft() { return Math.max(0, DAY_SECONDS - this.clock); }

    // ---------- influence ----------
    applyAccuse(s, t, strength, opts = {}) {
      for (const h of this.npcHumans()) {
        if (h.id === t || h.id === s) continue;
        let k = 0.22 * strength * this.trust(h, s) * TRAITS[h.trait].pers;
        if (opts.flock && (h.trait === 'agreeable' || h.trait === 'nervous')) k *= 1.4;
        h.sus[t] += k;
      }
      const tp = this.P(t);
      if (tp && !tp.sw && !tp.you && s) tp.sus[s] += 0.25;
    }
    applyDefend(s, t, strength) {
      for (const h of this.npcHumans()) {
        if (h.id === t || h.id === s) continue;
        h.sus[t] = Math.max(-0.5, h.sus[t] - 0.15 * strength * this.trust(h, s));
      }
    }

    // ---------- evidence ----------
    features(j) {
      const al = this.alive();
      const maxLines = Math.max(1, ...al.map((p) => p.lines));
      const p = this.P(j);
      const votesHuman = Object.entries(p.votes).filter(([r, t]) => t && this.P(t).death && this.P(t).death.cause === 'vote' && !this.P(t).sw && this.P(t).death.round === +r).length;
      return {
        quiet: 1 - p.lines / maxLines,
        quietRank: al.slice().sort((a, b) => a.lines - b.lines).findIndex((q) => q.id === j),
        repeats: p.echoes,
        defends: p.defends.length,
        orders: p.calls.length,
        votes: votesHuman,
        screen: this.screenMatch(j),
      };
    }
    screenMatch(j) {
      const alive = new Set(this.swAlive().map((p) => p.type));
      let m = 0;
      for (const c of this.clues) {
        if (!alive.has(c.type)) continue;
        if (c.row && rowOf(j) === c.row) m = Math.max(m, 0.5);
        if (c.beside && c.beside.cands.includes(j)) m = Math.max(m, 1);
        if (c.parity && (j % 2 === 0 ? 'EVEN' : 'ODD') === c.parity) m = Math.max(m, 0.2);
      }
      return m;
    }
    bestReason(j, rnd = 0.3) {
      const f = this.features(j);
      const cands = [
        ['quiet', f.quietRank <= 2 && this.round > 1 ? 0.9 : f.quietRank <= 2 ? 0.5 : 0],
        ['repeats', Math.min(1, f.repeats * 0.5)],
        ['defends', f.defends >= 2 ? 0.8 : 0],
        ['orders', f.orders >= 1 ? 0.8 : 0],
        ['votes', f.votes ? 0.9 : 0],
        ['screen', f.screen],
        ['gut', 0.35],
      ];
      let best = 'gut', bv = -1;
      for (const [k, v] of cands) { const x = v + this.r() * rnd; if (x > bv) { bv = x; best = k; } }
      return best;
    }
    matchFactor(reason, j) {
      const f = this.features(j);
      switch (reason) {
        case 'quiet': return f.quietRank <= 2 ? 1.5 : 0.5;
        case 'repeats': return f.repeats >= 1 ? 1.7 : 0.45;
        case 'defends': return f.defends >= 2 ? 1.5 : 0.55;
        case 'orders': return f.orders >= 1 ? 1.5 : 0.5;
        case 'screen': return f.screen >= 1 ? 1.8 : f.screen > 0 ? 1.2 : 0.4;
        case 'votes': return f.votes ? 1.4 : 0.5;
        default: return 0.9;
      }
    }

    // ---------- logging ----------
    say(speaker, text, kind = 'line', extra = {}) {
      const e = Object.assign({ i: this.log.length, round: this.round, clock: this.clock, speaker, text, kind }, extra);
      this.log.push(e);
      if (speaker) { this.P(speaker).lines++; this.lastSpeaker = speaker; }
      return e;
    }
    sys(text, kind = 'sys', extra = {}) { return this.say(0, text, kind, extra); }

    // ---------- round flow ----------
    start() {
      const out = [];
      const t = this.pick(TYPE_ORDER);
      const c = this.makeClue(t);
      out.push(c);
      this.startDay();
      return out;
    }
    startDay() {
      this.clock = 0;
      this.dayLineCount = 0;
      this.queue = [];
      this.usedFresh = false;
      // paranoia: every morning people mistrust someone new, mostly at random
      const noise = this.diff === 'nightmare' ? K.noiseN : K.noise;
      for (const h of this.npcHumans()) {
        const ins = TRAITS[h.trait].insight;
        for (const p of this.alive()) if (p.id !== h.id) h.sus[p.id] += (this.r() - 0.45) * noise * (1.2 - ins * 0.5);
      }
      this.pickScapegoat();
      // humans remember behaviour clues and re-weigh with what they have seen since
      for (const c of this.clues) if (c.tier <= 1 && this.swOfType(c.type) && this.swOfType(c.type).alive) this.applyBehaviourClue(c.type, 0.12);
    }

    pickScapegoat() {
      const humans = this.humansAlive();
      if (!humans.length) { this.scapegoat = null; return; }
      const swIds = new Set(this.players.filter((p) => p && p.sw).map((p) => p.id));
      this.scapegoat = this.weighted(humans, (h) => {
        const threat = h.accuses.filter((a) => swIds.has(a.t)).length * 0.25;
        let w = 0.3 + Math.max(0, this.publicSus(h.id)) * 2 + threat;
        if (h.you) w += this.diff === 'nightmare' ? 0.6 : 0.05;
        return w * w;
      }).id;
    }

    nextLine() {
      if (this.clock >= DAY_SECONDS) return null;
      let e = null;
      while (this.queue.length && !e) {
        const q = this.queue.shift();
        const sp = this.P(q.speaker);
        if (!sp || !sp.alive || sp.you) continue;
        e = this.realizeQueued(q);
      }
      if (!e) {
        const sp = this.chooseSpeaker();
        if (!sp) return null;
        e = sp.sw ? this.swTurn(sp) : this.humanTurn(sp);
      }
      this.dayLineCount++;
      if (this.dayLineCount % 5 === 0) this.pickScapegoat();
      this.clock += 26 + Math.floor(this.r() * 10);
      return e;
    }

    chooseSpeaker() {
      const npcs = this.alive().filter((p) => !p.you && p.id !== this.lastSpeaker);
      if (!npcs.length) return null;
      return this.weighted(npcs, (p) => {
        if (p.sw) {
          const base = { observer: 0.22, mimic: 0.7, fakefriend: 0.62, groupmaker: 0.85 }[p.type];
          if (p.type === 'groupmaker' && this.dayLineCount < 2) return base * 6;
          return base;
        }
        return TRAITS[p.trait].talk;
      });
    }

    // ---------- NPC human turn ----------
    topSuspect(h) {
      let best = null, bv = -99;
      for (const p of this.alive()) { if (p.id === h.id) continue; const v = h.sus[p.id] + this.r() * 0.08; if (v > bv) { bv = v; best = p; } }
      return best ? { id: best.id, v: h.sus[best.id] } : null;
    }
    lastAccusation(excludeSpeaker) {
      for (let i = this.log.length - 1; i >= Math.max(0, this.log.length - 6); i--) {
        const e = this.log[i];
        if (e.round !== this.round) break;
        if ((e.kind === 'accuse' || e.kind === 'call') && e.speaker !== excludeSpeaker && e.target !== excludeSpeaker) return e;
      }
      return null;
    }
    humanTurn(h) {
      const tr = h.trait;
      const top = this.topSuspect(h);
      const r = this.r();
      // fresh clue commentary
      if (this.freshClue && !this.usedFresh && (tr === 'logical' || r < 0.25)) {
        const e = this.clueComment(h, this.freshClue);
        if (e) { this.usedFresh = true; return e; }
      }
      const accuse = (minV) => (top && top.v > minV ? this.npcAccuse(h, top.id) : null);
      let e = null;
      switch (tr) {
        case 'shy': e = r < 0.72 ? this.say(h.id, this.pick(LINES.shy)) : accuse(0.55); break;
        case 'nervous': e = r < 0.4 ? this.say(h.id, this.pick(LINES.nervous)) : accuse(0.35); break;
        case 'joker': e = r < 0.4 ? this.say(h.id, this.pick(LINES.joker)) : accuse(0.4); break;
        case 'kind': {
          const la = this.lastAccusation(h.id);
          if (la && h.sus[la.target] < 0.3 && r < 0.6 && this.P(la.target).alive) e = this.npcDefend(h, la.target);
          else if (r < 0.75) e = this.say(h.id, fill(this.pick(LINES.kind), { you: this.you }));
          else e = accuse(0.4);
          break;
        }
        case 'agreeable': {
          const la = this.lastAccusation(h.id);
          if (la && la.speaker && this.P(la.target).alive && h.sus[la.target] > -0.1 && r < 0.7) {
            e = this.say(h.id, fill(this.pick(LINES.agree), { s: la.speaker, t: la.target }), 'agree', { target: la.target });
            this.applyAccuse(h.id, la.target, 0.6);
            this.reactTo(e);
          } else e = accuse(0.35);
          break;
        }
        case 'leader':
          if (r < 0.3) e = this.say(h.id, fill(this.pick(LINES.plan), { r: 1 + Math.floor(this.r() * 3) }), 'plan');
          else if (top && top.v > 0.3) {
            e = this.say(h.id, fill(this.pick(LINES.leaderCall), { t: top.id }), 'call', { target: top.id });
            h.calls.push({ round: this.round, t: top.id });
            this.applyAccuse(h.id, top.id, 1.0);
            this.reactTo(e);
          }
          break;
        case 'logical':
          if (r < 0.4) e = this.factLine(h);
          if (!e) e = accuse(0.3);
          break;
        default:
          e = accuse(0.28);
      }
      if (!e) e = this.say(h.id, this.pick(['Anyone? Anything?', 'I have nothing yet.', 'We need to pick someone.', 'Keep your eyes open.', '...'].concat(LINES[tr] || [])).replace('{you}', this.you).replace('#{you}', '#' + this.you));
      return e;
    }

    npcAccuse(h, t, reason) {
      reason = reason || this.bestReason(t);
      const pre = fill(this.pick(LINES.accusePrefix[h.sw ? 'sw' : h.trait] || ['']), { t });
      let body = fill(this.pick(LINES.reason[reason]), { t });
      if (pre.includes('#' + t) && body.startsWith('#' + t)) body = body.replace('#' + t, 'They');
      const e = this.say(h.id, (pre + body).trim(), 'accuse', { target: t, reason });
      h.accuses.push({ round: this.round, t });
      const f = h.sw ? 1 : this.matchFactor(reason, t) * 0.8 + 0.3;
      this.applyAccuse(h.id, t, f);
      this.reactTo(e);
      return e;
    }
    npcDefend(h, t, pool) {
      const e = this.say(h.id, fill(this.pick(pool || LINES.defend), { t }), 'defend', { target: t });
      h.defends.push({ round: this.round, t });
      this.applyDefend(h.id, t, h.sw ? 1.3 : 1);
      return e;
    }

    clueComment(h, c) {
      if (c.row) {
        const a = (c.row - 1) * 5 + 1;
        return this.say(h.id, fill(this.pick(LINES.clueRow), { r: c.row, a, b: a + 4 }), 'fact');
      }
      if (c.beside) {
        const l = c.beside.cands.map((x) => '#' + x).join(' or ').replace(/^#/, '');
        return this.say(h.id, fill(this.pick(LINES.clueBeside), { k: c.beside.k, l }), 'fact');
      }
      if (c.parity) return this.say(h.id, fill(LINES.clueParity[0], { p: c.parity.toLowerCase() }), 'fact');
      // behaviour clue: point at the best match
      const cand = this.alive().filter((p) => p.id !== h.id);
      const f = (p) => ({ observer: () => 1 - p.lines / Math.max(1, ...cand.map((q) => q.lines)), mimic: () => p.echoes, fakefriend: () => p.defends.length, groupmaker: () => p.calls.length })[c.type]();
      const best = cand.slice().sort((a, b) => f(b) - f(a) + (this.r() - 0.5) * 0.3)[0];
      if (!best || this.round === 1) return this.say(h.id, this.pick(['What does that even mean?', 'Read the screen. Think about who that fits.', "That clue... I've seen someone do that."]));
      if (best.id === this.you && this.r() < 0.5) return null;
      return this.npcAccuse(h, best.id, { observer: 'quiet', mimic: 'repeats', fakefriend: 'defends', groupmaker: 'orders' }[c.type]);
    }

    factLine(h) {
      const al = this.alive().filter((p) => p.id !== h.id);
      const opts = [];
      // quietest player (only meaningful after some talk)
      if (this.round > 1 || this.dayLineCount > 8) {
        const q = al.slice().sort((a, b) => a.lines - b.lines)[0];
        if (q && !q.you) opts.push(() => { const e = this.say(h.id, fill(LINES.factQuiet[0], { t: q.id, n: q.lines }), 'fact', { target: q.id }); this.applyAccuse(h.id, q.id, 0.4); return e; });
      }
      // defenders of revealed skinwalkers
      for (const p of al) for (const d of p.defends) {
        const dp = this.P(d.t);
        if (dp.sw && !dp.alive) opts.push(() => { const e = this.say(h.id, fill(LINES.factDefender[0], { t: p.id, d: d.t }), 'fact', { target: p.id }); this.applyAccuse(h.id, p.id, 1.2); this.reactTo(e); return e; });
      }
      // callers whose target was voted out human
      for (const p of al) for (const c of p.calls) {
        const cp = this.P(c.t);
        if (!cp.sw && cp.death && cp.death.cause === 'vote' && cp.death.round === c.round) opts.push(() => { const e = this.say(h.id, fill(LINES.factCaller[0], { t: p.id, d: c.t }), 'fact', { target: p.id }); this.applyAccuse(h.id, p.id, 1.0); this.reactTo(e); return e; });
      }
      if (!opts.length) return null;
      return this.pick(opts)();
    }

    // ---------- skinwalker turn ----------
    swTurn(s) {
      const r = this.r();
      const sg = this.scapegoat && this.P(this.scapegoat).alive ? this.scapegoat : null;
      const mates = this.swAlive().filter((p) => p.id !== s.id);
      switch (s.type) {
        case 'groupmaker': {
          if (this.dayLineCount < 2 && r < 0.7) return this.say(s.id, this.pick(LINES.groupOpen), 'plan');
          if (sg && r < 0.62) {
            const e = this.say(s.id, fill(this.pick(LINES.groupCall), { t: sg }), 'call', { target: sg });
            s.calls.push({ round: this.round, t: sg });
            this.applyAccuse(s.id, sg, 1.25, { flock: true });
            this.reactTo(e);
            return e;
          }
          const hot = mates.find((m) => this.publicSus(m.id) > 0.55);
          if (hot && r < 0.8) return this.npcDefend(s, hot.id);
          if (sg) return this.npcAccuse(s, sg);
          return this.say(s.id, this.pick(LINES.groupOpen), 'plan');
        }
        case 'fakefriend': {
          const recent = this.lastAccusation(s.id);
          const hotMate = mates.concat([]).filter((m) => this.publicSus(m.id) > 0.35).sort((a, b) => this.publicSus(b.id) - this.publicSus(a.id))[0];
          if (hotMate && r < 0.75) return this.npcDefend(s, hotMate.id, LINES.friendDefend);
          if (recent && this.P(recent.target).alive && recent.target !== s.id && r < 0.5) return this.npcDefend(s, recent.target);
          if (this.youAlive() && r < 0.75) return this.say(s.id, fill(this.pick(LINES.friend), { you: this.you }), 'friend');
          if (sg && sg !== this.you) return this.npcAccuse(s, sg);
          return this.say(s.id, LINES.friend[1], 'friend');
        }
        case 'mimic': {
          if (r < 0.66) { const e = this.echo(s); if (e) return e; }
          if (sg) return this.npcAccuse(s, sg);
          return this.say(s.id, this.pick(LINES.nervous));
        }
        case 'observer':
        default: {
          if (sg && r < 0.22) {
            const e = this.say(s.id, fill(this.pick(LINES.observerAccuse), { t: sg }), 'accuse', { target: sg, reason: 'gut' });
            s.accuses.push({ round: this.round, t: sg });
            this.applyAccuse(s.id, sg, 0.8);
            this.reactTo(e);
            return e;
          }
          return this.say(s.id, this.pick(LINES.observer), 'line');
        }
      }
    }

    distort(text) {
      const r = this.r();
      if (r < 0.5) return text;
      if (r < 0.8) {
        const w = text.split(' ');
        if (w.length > 2) { const i = 1 + Math.floor(this.r() * (w.length - 2)); w.splice(i, 0, w[i]); }
        return w.join(' ');
      }
      return text.toLowerCase().replace(/[.!?]+$/, '');
    }
    echo(m) {
      const swIds = new Set(this.players.filter((p) => p && p.sw).map((p) => p.id));
      const recent = this.log.slice(-9).filter((e) => e.speaker && e.speaker !== m.id && !e.echoed && e.round === this.round && e.text.length >= 10 && e.kind !== 'question' && !(e.kind === 'accuse' && swIds.has(e.target)) && !(e.kind === 'call' && swIds.has(e.target)));
      if (!recent.length) return null;
      const yours = recent.filter((e) => e.speaker === this.you);
      const src = yours.length && this.r() < 0.45 ? this.pick(yours) : this.pick(recent);
      src.echoed = true;
      const e = this.say(m.id, this.distort(src.text), src.kind === 'accuse' || src.kind === 'call' || src.kind === 'agree' ? 'accuse' : src.kind, { target: src.target, echoOf: src.i });
      m.echoes++;
      if (src.target && (src.kind === 'accuse' || src.kind === 'call' || src.kind === 'agree')) { m.accuses.push({ round: this.round, t: src.target }); this.applyAccuse(m.id, src.target, 0.7); }
      if (src.kind === 'defend' && src.target) { m.defends.push({ round: this.round, t: src.target }); this.applyDefend(m.id, src.target, 0.6); }
      // sharp humans may notice
      const seen = this.clues.some((c) => c.type === 'mimic');
      for (const h of this.npcHumans()) {
        h.sus[m.id] += 0.05 * TRAITS[h.trait].insight * (seen ? 2 : 1);
      }
      const noticers = this.npcHumans().filter((h) => (h.trait === 'logical' || h.trait === 'loud') && this.r() < 0.22 * (seen ? 2 : 1));
      if (noticers.length && src.speaker !== m.id) this.queue.push({ speaker: noticers[0].id, intent: 'notice', target: m.id, other: src.speaker });
      return e;
    }

    // ---------- reactions ----------
    reactTo(e) {
      const t = e.target; if (!t) return;
      const tp = this.P(t);
      if (!tp.alive) return;
      if (!tp.you && (e.speaker === this.you || this.r() < 0.55) && !this.queue.some((q) => q.speaker === t)) this.queue.push({ speaker: t, intent: 'self', by: e.speaker, src: e.i });
      const ff = this.swOfType('fakefriend');
      if (ff && ff.alive && tp.sw && ff.id !== t && this.r() < 0.6) this.queue.push({ speaker: ff.id, intent: 'friendDefend', target: t });
      if (e.speaker === this.you) {
        const ag = this.npcHumans().find((h) => h.trait === 'agreeable' && h.sus[t] > 0.1);
        if (ag && this.r() < 0.5) this.queue.push({ speaker: ag.id, intent: 'agree', target: t, other: this.you });
      }
    }
    realizeQueued(q) {
      const sp = this.P(q.speaker);
      switch (q.intent) {
        case 'self': {
          if (!sp.sw) {
            if (q.by && this.r() < 0.35 && this.P(q.by).alive) {
              const e = this.say(sp.id, this.pick(LINES.selfHuman) + ' ' + fill(this.pick(LINES.counter), { s: q.by }), 'accuse', { target: q.by, reason: 'gut' });
              this.applyDefend(sp.id, sp.id, 0.5);
              this.applyAccuse(sp.id, q.by, 0.5);
              return e;
            }
            const e = this.say(sp.id, this.pick(LINES.selfHuman), 'self');
            this.applyDefend(sp.id, sp.id, 0.6);
            return e;
          }
          let text = this.pick(LINES.swSelf[sp.type]);
          if (text === '{mirror}') {
            const src = this.log[q.src];
            if (src && q.by) text = src.text.split('#' + sp.id).join('#' + q.by);
            else text = this.pick(LINES.selfHuman);
            const e = this.say(sp.id, text, 'accuse', { target: q.by, echoOf: q.src });
            sp.echoes++;
            if (q.by) this.applyAccuse(sp.id, q.by, 0.6);
            return e;
          }
          text = fill(text, { t: this.scapegoat || q.by });
          this.applyDefend(sp.id, sp.id, 0.5);
          return this.say(sp.id, text, 'self');
        }
        case 'friendDefend':
          if (!this.P(q.target).alive) return null;
          return this.npcDefend(sp, q.target, LINES.friendDefend);
        case 'agree': {
          if (!this.P(q.target).alive) return null;
          const e = this.say(sp.id, fill(this.pick(LINES.agree), { s: q.other, t: q.target }), 'agree', { target: q.target });
          this.applyAccuse(sp.id, q.target, 0.6);
          return e;
        }
        case 'notice': {
          if (!this.P(q.target).alive) return null;
          const e = this.say(sp.id, fill(this.pick(LINES.noticeEcho), { t: q.target, s: q.other }), 'accuse', { target: q.target, reason: 'repeats' });
          sp.accuses.push({ round: this.round, t: q.target });
          this.applyAccuse(sp.id, q.target, 1.5);
          this.reactTo(e);
          return e;
        }
      }
      return null;
    }

    // ---------- player actions ----------
    playerAccuse(t, reason) {
      const out = [];
      const body = fill(this.pick(LINES.reason[reason] || LINES.reason.gut), { t });
      const e = this.say(this.you, body, 'accuse', { target: t, reason });
      out.push(e);
      const f = this.matchFactor(reason, t);
      if (f < 1) this.cred = Math.max(0.4, this.cred - 0.04);
      this.P(this.you).accuses.push({ round: this.round, t });
      this.applyAccuse(this.you, t, f * K.you);
      this.reactTo(e);
      this.clock += 40;
      return out;
    }
    playerDefend(t) {
      const e = this.say(this.you, fill(this.pick(LINES.defend), { t }), 'defend', { target: t });
      this.P(this.you).defends.push({ round: this.round, t });
      this.applyDefend(this.you, t, 1.1);
      this.clock += 40;
      return [e];
    }
    playerQuestion(t) {
      const out = [];
      const qtext = this.pick(['#{t}, who do you think it is?', '#{t}. Talk. Who are you watching?', 'What about you, #{t}? Where were you when it went dark?']);
      out.push(this.say(this.you, fill(qtext, { t }), 'question', { target: t }));
      const tp = this.P(t);
      let text;
      const sg = this.scapegoat && this.P(this.scapegoat).alive ? this.scapegoat : this.pick(this.humansAlive().filter((p) => p.id !== t)).id;
      const telling = this.r() < (this.diff === 'nightmare' ? 0.6 : 0.78);
      if (tp.sw && telling) {
        text = this.pick(LINES.answer[tp.type]);
        if (text === '{echo}') {
          const src = this.log.slice(-8).filter((e) => e.speaker && e.speaker !== t && e.kind !== 'question').pop();
          text = src ? this.distort(src.text) : 'Who do I suspect? Who do YOU suspect, #{you}?';
          if (src) tp.echoes++;
        }
        text = fill(text, { you: this.you, t: sg, n: this.P(this.you).lines });
      } else {
        const top = tp.sw ? { id: sg } : this.topSuspect(tp);
        text = fill(this.pick(LINES.answer.human), { t: top ? top.id : sg });
        if (!tp.sw && tp.trait === 'shy') text = '...' + text.toLowerCase();
        if (!tp.sw && tp.trait === 'nervous') text = text + ' Please believe me.';
      }
      const e = this.say(t, text, 'answer', { target: this.you });
      out.push(e);
      this.clock += 40;
      return out;
    }

    // ---------- vote ----------
    runVote(youVote) {
      const voters = this.shuffle(this.alive());
      voters.sort((a, b) => (a.type === 'observer') - (b.type === 'observer')); // observer waits
      const tally = {};
      const votes = [];
      const aliveIds = this.aliveIds();
      for (const v of voters) {
        let t = null;
        if (v.you) t = youVote && this.P(youVote).alive && youVote !== v.id ? youVote : null;
        else if (v.sw) t = this.swVote(v, tally, voters.length);
        else {
          let best = null, bv = -99;
          for (const j of aliveIds) {
            if (j === v.id) continue;
            const x = v.sus[j] + (tally[j] || 0) * 0.07 + this.r() * 0.12;
            if (x > bv) { bv = x; best = j; }
          }
          t = bv > 0.42 ? best : null;
        }
        v.votes[this.round] = t;
        if (t) tally[t] = (tally[t] || 0) + 1;
        votes.push({ voter: v.id, target: t });
      }
      let max = 0, top = [];
      for (const [k, n] of Object.entries(tally)) { if (n > max) { max = n; top = [+k]; } else if (n === max) top.push(+k); }
      const eliminated = top.length === 1 && max >= 2 ? top[0] : null;
      const res = { votes, tally, eliminated, tie: top.length > 1 && max >= 2 };
      if (eliminated) res.death = this.kill(eliminated, 'vote');
      return res;
    }
    swVote(v, tally, n) {
      const sg = this.scapegoat && this.P(this.scapegoat).alive ? this.scapegoat : (this.humansAlive()[0] || {}).id;
      // bus a doomed teammate to look clean
      for (const m of this.swAlive()) {
        if (m.id === v.id || v.type === 'fakefriend') continue;
        if ((tally[m.id] || 0) >= Math.ceil(n * 0.4) && (this.diff === 'nightmare' || this.r() < 0.6)) return m.id;
      }
      if (v.type === 'observer') {
        let lead = null, lv = 0;
        for (const [k, c] of Object.entries(tally)) if (c > lv && !this.P(+k).sw) { lv = c; lead = +k; }
        if (lead && lv >= 2) return lead;
      }
      return sg || null;
    }

    // ---------- night ----------
    runNight() {
      const sws = this.swAlive();
      const humans = this.humansAlive();
      if (!sws.length || !humans.length) return null;
      const killer = sws[this.nightKillerIdx++ % sws.length];
      const swIds = new Set(this.players.filter((p) => p && p.sw).map((p) => p.id));
      const maxLines = Math.max(1, ...humans.map((h) => h.lines));
      const victim = this.weighted(humans, (h) => {
        let w = 1 + this.r() * 0.5;
        w += h.accuses.filter((a) => swIds.has(a.t)).length * 0.6;
        if (!h.you) w += sws.reduce((a, s) => a + Math.max(0, h.sus[s.id]), 0) * 0.6;
        switch (killer.type) {
          case 'observer': w += (h.lines / maxLines) * 2; break;
          case 'mimic': w += this.log.filter((e) => e.speaker === killer.id && e.echoOf != null && this.log[e.echoOf] && this.log[e.echoOf].speaker === h.id).length * 0.8; break;
          case 'fakefriend': w += h.accuses.some((a) => a.t === killer.id) ? 2 : 0; break;
          case 'groupmaker': w += h.trait === 'leader' || h.trait === 'logical' ? 1.5 : 0; break;
        }
        if (h.you) {
          if (this.diff === 'nightmare') w += 1.5;
          else if (this.round === 1) w *= 0.15;
          else w *= 0.75;
        }
        return w;
      });
      const death = this.kill(victim.id, 'night', killer.type);
      return { victim: victim.id, killer: killer.type, death };
    }

    // ---------- deaths & clues ----------
    kill(id, cause, by) {
      const p = this.P(id);
      p.alive = false;
      p.death = { round: this.round, cause, by };
      this.deaths.push(id);
      const res = { id, sw: p.sw, type: p.type, cause, clue: null };
      if (cause === 'vote') this.afterVoteReveal(p);
      if (!p.sw) res.clue = this.nextClue();
      this.checkWin();
      return res;
    }
    afterVoteReveal(p) {
      const accusersToday = new Set(this.log.filter((e) => e.round === this.round && e.target === p.id && (e.kind === 'accuse' || e.kind === 'call')).map((e) => e.speaker));
      for (const h of this.npcHumans()) {
        for (const q of this.alive()) {
          if (q.id === h.id) continue;
          const def = q.defends.filter((d) => d.t === p.id).length;
          const calls = q.calls.filter((c) => c.t === p.id && c.round === this.round).length;
          const voted = q.votes[this.round] === p.id;
          if (p.sw) {
            h.sus[q.id] += (def * 0.45 * TRAITS[h.trait].insight + def * 0.15) * K.reveal;
            if (accusersToday.has(q.id)) h.sus[q.id] -= 0.2;
            if (voted) h.sus[q.id] -= 0.05;
          } else {
            h.sus[q.id] += (calls * 0.5 + (voted ? 0.12 : 0) + (accusersToday.has(q.id) ? 0.08 : 0)) * K.reveal;
          }
        }
      }
      if (accusersToday.has(this.you) || this.P(this.you).accuses.some((a) => a.t === p.id)) {
        this.cred = clamp(this.cred + (p.sw ? 0.3 : -0.2), 0.4, 1.8);
      }
    }

    nextClue() {
      const alive = this.swAlive().map((p) => p.type);
      if (!alive.length) return null;
      const cap = this.diff === 'nightmare' ? 3 : 5;
      const open = alive.filter((t) => this.clueTier[t] < cap);
      if (!open.length) return null;
      const minT = Math.min(...open.map((t) => this.clueTier[t]));
      const t = this.pick(open.filter((x) => this.clueTier[x] === minT));
      return this.makeClue(t);
    }
    makeClue(type) {
      const tier = this.clueTier[type]++;
      const sw = this.swOfType(type);
      const name = TYPES[type].name.toUpperCase();
      const c = { round: this.round, type, tier, text: '' };
      if (tier <= 1) c.text = CLUES[type][tier];
      else if (tier === 2) { c.row = rowOf(sw.id); c.text = `${name} SITS IN ROW ${c.row}.`; }
      else if (tier === 3) {
        const col = (sw.id - 1) % 5;
        const nb = [];
        if (col > 0) nb.push(sw.id - 1);
        if (col < 4) nb.push(sw.id + 1);
        const k = this.pick(nb.filter((x) => this.P(x).alive).length ? nb.filter((x) => this.P(x).alive) : nb);
        const kc = (k - 1) % 5;
        const cands = [];
        if (kc > 0) cands.push(k - 1);
        if (kc < 4) cands.push(k + 1);
        c.beside = { k, cands };
        c.text = `${name} SITS BESIDE #${k}.`;
      } else { c.parity = sw.id % 2 === 0 ? 'EVEN' : 'ODD'; c.text = `${name}'S NUMBER IS ${c.parity}.`; }
      this.clues.push(c);
      this.freshClue = c;
      this.usedFresh = false;
      this.applyClue(c);
      return c;
    }
    applyBehaviourClue(type, k) {
      const al = this.alive();
      const raw = (p) => ({ observer: () => 1 - p.lines / Math.max(1, ...al.map((q) => q.lines)), mimic: () => p.echoes + (p.trait === 'agreeable' ? 0.5 : 0), fakefriend: () => p.defends.length, groupmaker: () => p.calls.length })[type]();
      const vals = al.map(raw);
      const mx = Math.max(0.001, ...vals);
      for (const h of this.npcHumans()) {
        al.forEach((p, i) => {
          if (p.id === h.id) return;
          h.sus[p.id] += K.clue * k * TRAITS[h.trait].insight * (vals[i] / mx) + (this.r() - 0.5) * 0.05;
        });
      }
    }
    applyClue(c) {
      if (c.tier <= 1) { if (this.round > 1 || this.dayLineCount > 0) this.applyBehaviourClue(c.type, c.tier === 0 ? 0.25 : 0.4); return; }
      for (const h of this.npcHumans()) {
        const ins = TRAITS[h.trait].insight * K.clue;
        for (const p of this.alive()) {
          if (p.id === h.id) continue;
          if (c.row && rowOf(p.id) === c.row) h.sus[p.id] += 0.22 * ins;
          if (c.beside && c.beside.cands.includes(p.id)) h.sus[p.id] += 0.5 * ins;
          if (c.parity && (p.id % 2 === 0 ? 'EVEN' : 'ODD') === c.parity) h.sus[p.id] += 0.08 * ins;
        }
      }
    }

    checkWin() {
      const sw = this.swAlive().length, hu = this.humansAlive().length;
      if (sw === 0) this.over = 'humans';
      else if (hu < sw || (hu === sw && this.diff === 'nightmare')) this.over = 'skinwalkers';
      return this.over;
    }

    endDay() { this.clock = DAY_SECONDS; }
    nextRound() { this.round++; this.startDay(); }
  }

  Engine.DAY_SECONDS = DAY_SECONDS;
  Engine.K = K;
  Engine.rowOf = rowOf;
  Engine.fill = fill;
  root.SPEngine = Engine;
  if (typeof module !== 'undefined') module.exports = Engine;
})(typeof window !== 'undefined' ? window : globalThis);
