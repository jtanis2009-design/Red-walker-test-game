/* Skinwalker's Paradise: everything you see and tap.
   Solo runs the rules right here. Online talks to the server. Both give the
   page the same "view" (only what you are allowed to know). */
(function () {
  'use strict';
  const { CAST, TYPES, TYPE_ORDER } = window.SPData, Game = window.SPGame, SFX = window.SFX, $ = (s) => document.querySelector(s);
  const h = (t, a = {}, ...kids) => { const e = document.createElement(t); for (const [k, v] of Object.entries(a)) { if (v == null || v === false) continue; if (k === 'on') e.addEventListener('click', v); else if (k === 'text') e.textContent = v; else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v); } e.append(...kids.flat().filter((x) => x != null && x !== false)); return e; };
  const btn = (text, cls, on, dis) => h('button', { type: 'button', class: 'btn ' + (cls || ''), text, on, disabled: dis });
  const store = { get(k, d) { try { const v = localStorage.getItem('spr:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { if (v == null) localStorage.removeItem('spr:' + k); else localStorage.setItem('spr:' + k, JSON.stringify(v)); } catch (e) { /* no storage */ } } };
  const PEN = 'M8 20L88 9L12 34L93 24L6 52L95 41L9 70L92 60L14 88L90 78';
  const img = (s) => h('img', { src: `assets/cast/${s}.jpg`, alt: CAST[s].look, draggable: 'false' });
  function face(s, name, on) {
    const e = h(on ? 'button' : 'div', { class: 'seat', 'data-seat': s, on, type: on ? 'button' : null }, h('span', { class: 'pic' }, img(s)), h('span', { class: 'tag' }, h('b', { text: s }), h('em', { text: name || CAST[s].nick })));
    e.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path pathLength="1" d="${PEN}"/></svg>`); return e;
  }
  const nm = (s) => { const p = V && V.players.find((x) => x.seat === s); return `#${s} ${p ? p.name : CAST[s].nick}`; };
  const roleName = (p) => (p.ally ? 'Chose their side' : p.role === 'human' ? 'Human' : TYPES[p.role].name);

  let V = null, link = null, sel = 0, mode = '', marks = {}, said = {}, shownPhase = '', got = 0, deadline = 0, cur = 'title', timers = [], talkT = 0, paused = false;
  function show(name) { cur = name; document.querySelectorAll('.screen').forEach((e) => { e.hidden = e.id !== 'screen-' + name; }); if (name !== 'game') document.body.className = ''; window.scrollTo(0, 0); if (name === 'title') title(); }

  // ---------- solo: the rules run on this device ----------
  function solo(o) {
    const g = o.load ? Game.from(o.load) : new Game({ solo: true, canon: o.canon, set: o.set });
    if (!o.load) { g.join('me', 'You'); g.people.me.seat = o.seat; g.start(Date.now(), o); } else { const d = Date.now() - o.at; g.ends += d; g.nextBot += d; for (const k in g.plan) g.plan[k] += d; }
    let last = '', savedAt = 0, stop = 0;
    const push = () => { const n = Date.now(); onView(g.view('me', n, got)); if (g.phase === 'end') store.set('save', null); else if (g.phase !== last || n - savedAt > 5000) { last = g.phase; savedAt = n; store.set('save', { at: n, g }); } };
    const id = setInterval(() => {
      const n = Date.now(), hold = paused || document.hidden || $('#sheet').open;
      if (hold) { if (!stop) stop = n; return; }
      if (stop) { const d = n - stop; stop = 0; g.ends += d; g.nextBot += d; for (const k in g.plan) g.plan[k] += d; push(); }
      if (g.tick(n)) push();
      // when you are dead the room talks faster
      if (g.phase === 'day' && g.players[g.people.me.seat] && !g.players[g.people.me.seat].alive && g.nextBot - n > 1100) g.nextBot = n + 1100;
    }, 150);
    link = { solo: true, send(a) { const n = stop || Date.now(), err = g.act(g.people.me.seat, a, n); if (err) toast(err); if (!stop) g.tick(n); push(); }, close() { clearInterval(id); }, again() { solo(Object.assign({}, o, { load: null, set: g.set, seat: g.people.me.seat, canon: g.canon })); } };
    got = 0; reset(); push();
  }

  // ---------- online ----------
  let api = false;
  const online = fetch('api/ping').then((r) => (r.ok ? r.text() : '')).then((t) => { api = t === 'paradise'; }).catch(() => {}).then(() => { $('#b-online').disabled = !api; $('#online-note').hidden = api; const c = location.hash.slice(1).toUpperCase(); if (api && /^[A-Z]{4}$/.test(c)) { setupOnline(); $('#in-code').value = c; } });
  function pid() { let p = store.get('pid'); if (!p) { p = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); store.set('pid', p); } return p; }
  function connect(code, name) {
    let ws, dead = false, tries = 0; got = 0; reset();
    const open = () => {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/room/${code}`);
      ws.onopen = () => { tries = 0; ws.send(JSON.stringify({ hello: pid(), name, since: got })); };
      ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.err) { if (d.fatal) { dead = true; ws.close(); setupOnline(); $('#join-err').textContent = d.err; } else toast(d.err); } else if (d.v) onView(d.v, code); };
      ws.onclose = () => { if (dead) return; if (++tries > 8) { toast('Connection lost. Join again with the same code.'); return; } toast('Reconnecting...'); setTimeout(open, 800 * tries); };
    };
    open();
    link = { code, send(a) { if (ws.readyState === 1) ws.send(JSON.stringify(a)); }, close() { dead = true; if (ws.readyState === 1) ws.send('{"bye":1}'); ws.close(); }, again() { this.send({ do: 'again' }); } };
    history.replaceState(null, '', '#' + code);
  }
  function reset() { sel = 0; mode = ''; marks = {}; said = {}; shownPhase = ''; V = null; paused = false; $('#chat').replaceChildren(); $('#seats').replaceChildren(); $('#curtain').hidden = true; $('#b-pause').textContent = 'Pause'; }
  function leave() { if (link) link.close(); link = null; V = null; timers.forEach(clearTimeout); SFX.drone(false); SFX.heartbeat(false); if (location.hash) history.replaceState(null, '', location.pathname); show('title'); }
  function toast(t) { const e = h('p', { class: 'sys private', text: t, role: 'status' }); if (cur === 'game') { $('#chat').append(e); $('#chat').scrollTop = 1e9; setTimeout(() => e.remove(), 4000); } else $('#join-err').textContent = t; }

  // ---------- title and setup ----------
  function title() {
    const s = store.get('save'); $('#b-continue').hidden = !s; const a = $('#audience'); if (!a.children.length) for (let i = 1; i <= 15; i++) a.append(h('i', { style: `--a:${((i * 37) % 9) - 4}deg` }, img(i)));
  }
  setInterval(() => { if (cur !== 'title') return; const l = $('#audience').children, x = l[Math.floor(Math.random() * l.length)]; if (x) { x.classList.add('bad'); setTimeout(() => x.classList.remove('bad'), 170); } }, 2600);
  let pickSeat = store.get('seat', 1), O = Object.assign({ side: 'random', total: 15, diff: 'normal', pace: 1, day: 90 }, store.get('opts', {}));
  const field = (id, label, list, val, on, dis) => { const s = h('select', { id, disabled: dis }, list.map(([v, t]) => h('option', { value: v, text: t }))); s.value = val; s.addEventListener('change', () => on(s.value)); return h('label', {}, label, s); };
  const seatInfo = (s) => { $('#look').textContent = `#${s} ${CAST[s].nick}. ${CAST[s].look}`; };
  const savO = (k, n) => (v) => { O[k] = n ? +v : v; store.set('opts', O); };
  function setupSolo() {
    show('setup'); $('#join-box').hidden = $('#lobby-code').hidden = true; $('#setup-title').textContent = 'Choose your face'; $('#faces').hidden = $('#opts').hidden = $('#b-start').hidden = false;
    const draw = () => { $('#faces').replaceChildren(...CAST.slice(1).map((c) => { const f = face(c.id, c.nick, () => { pickSeat = c.id; store.set('seat', pickSeat); draw(); }); f.classList.toggle('sel', c.id === pickSeat); return f; })); seatInfo(pickSeat); }; draw();
    $('#opts').replaceChildren(
      field('o-side', 'Play as', [['random', 'Surprise me'], ['human', 'A human'], ...TYPE_ORDER.map((t) => [t, TYPES[t].name])], O.side, savO('side')),
      field('o-total', 'People in the room', [[6, '6 (1 skinwalker)'], [9, '9 (2 skinwalkers)'], [12, '12 (3 skinwalkers)'], [15, '15 (4 skinwalkers)']], O.total, savO('total', 1)),
      field('o-diff', 'Difficulty', [['normal', 'Normal'], ['nightmare', 'Nightmare']], O.diff, savO('diff')),
      field('o-pace', 'Talking speed', [[1.5, 'Slow'], [1, 'Normal'], [0.6, 'Fast']], O.pace, savO('pace', 1)));
    $('#b-start').textContent = 'Sit down'; $('#b-start').disabled = false;
    $('#b-start').onclick = () => { SFX.init(); const t = TYPE_ORDER.includes(O.side); solo({ seat: pickSeat, side: t ? 'sw' : O.side, type: O.side, set: { total: O.total, diff: O.diff, pace: O.pace, day: O.pace > 1 ? 130 : 90 } }); };
  }
  function setupOnline() { show('setup'); $('#setup-title').textContent = 'Play with friends'; $('#join-box').hidden = false; for (const k of ['#lobby-code', '#faces', '#opts', '#b-start']) $(k).hidden = true; $('#look').textContent = 'One person makes a room and sends the code to everyone else. Computer players can fill the empty chairs.'; $('#in-name').value = store.get('name', ''); $('#join-err').textContent = ''; }
  const myName = () => { const n = $('#in-name').value.trim(); if (!n) { $('#join-err').textContent = 'Type your name first.'; $('#in-name').focus(); return ''; } store.set('name', n); SFX.init(); return n; };
  $('#b-create').onclick = async () => { const n = myName(); if (!n) return; try { const r = await fetch('api/new', { method: 'POST' }); if (!r.ok) throw 0; connect(await r.text(), n); } catch (e) { $('#join-err').textContent = 'Could not make a room. Try again.'; } };
  $('#b-join').onclick = () => { const n = myName(), c = $('#in-code').value.trim().toUpperCase(); if (!n) return; if (!/^[A-Z]{4}$/.test(c)) { $('#join-err').textContent = 'A room code is 4 letters.'; return; } connect(c, n); };
  function lobby(code) {
    if (cur !== 'setup') show('setup'); $('#join-box').hidden = true; for (const k of ['#lobby-code', '#faces', '#opts', '#b-start']) $(k).hidden = false; $('#setup-title').textContent = 'Waiting room'; seatInfo(V.seat);
    const url = `${location.origin}${location.pathname}#${code}`;
    $('#lobby-code').replaceChildren(h('span', { text: 'Room code' }), h('b', { text: code }), btn('Copy invite link', 'go', (e) => { const b = e.currentTarget; navigator.clipboard.writeText(url).then(() => { b.textContent = 'Link copied'; }, () => { b.textContent = url; }); }), h('span', { text: `${V.people.length} here: ${V.people.map((p) => p.name).join(', ')}` }));
    $('#faces').replaceChildren(...CAST.slice(1).map((c) => { const p = V.people.find((x) => x.seat === c.id), f = face(c.id, p ? p.name : 'Empty', () => { if (!p) link.send({ do: 'sit', t: c.id }); }); if (p && p.me) f.classList.add('me'); else if (p) f.classList.add('sel'); return f; }));
    const S = V.set, set = (k, n) => (v) => link.send({ do: 'set', k, v: n ? +v : v }), no = !V.host, n = V.people.length;
    if (!document.activeElement || document.activeElement.tagName !== 'SELECT') $('#opts').replaceChildren(
      field('l-total', 'People in the room', [[0, 'Only us'], [6, 'Fill up to 6'], [9, 'Fill up to 9'], [12, 'Fill up to 12'], [15, 'Fill up to 15']], S.total, set('total', 1), no),
      field('l-day', 'Time to talk', [[60, '1 minute'], [90, '1.5 minutes'], [180, '3 minutes'], [300, '5 minutes'], [600, '10 minutes (notebook rule)']], S.day, set('day', 1), no),
      field('l-diff', 'Difficulty', [['normal', 'Normal'], ['nightmare', 'Nightmare']], S.diff, set('diff'), no), field('l-torch', 'Flashlights', [[1, 'One each'], [0, 'None']], +S.torch, set('torch', 1), no));
    const few = Math.max(S.total, n) < 4; $('#b-start').disabled = no || few; $('#b-start').textContent = no ? 'Waiting for the host to start' : few ? 'You need 4 people, or fill the chairs' : 'Lock the doors'; $('#b-start').onclick = () => { SFX.init(); link.send({ do: 'start' }); };
  }

  // ---------- one new view ----------
  function onView(v, code) {
    const prev = V; V = v; deadline = Date.now() + v.left;
    if (v.phase === 'lobby') { got = 0; if (prev && prev.phase !== 'lobby') { const l = link; reset(); link = l; V = v; } lobby(code); return; }
    if (v.phase !== 'end' && cur !== 'game') { show('game'); SFX.drone(true); }
    if (v.phase === 'role' && shownPhase !== 'role') { $('#chat').replaceChildren(); said = {}; }
    const at = v.phase + v.round; const fresh = at !== shownPhase; if (fresh) { shownPhase = at; sel = 0; mode = ''; timers.forEach(clearTimeout); timers = []; }
    for (const e of v.log) if (e.i >= got) message(e); got = v.seq;
    if (v.phase === 'end') { if (cur !== 'end') ending(); return; }
    if ($('#tv').textContent !== v.tv) { $('#tv').textContent = v.tv; }
    seats(); if (fresh) enter(); bar();
    document.body.classList.toggle('night', v.phase === 'night'); document.body.classList.toggle('hunting', v.phase === 'night' && !!(v.me && v.me.sw && v.me.alive)); document.body.classList.toggle('voting', v.phase === 'vote' || v.phase === 'count');
    $('#h-phase').textContent = { role: 'Welcome', day: `Day ${v.round}`, vote: 'Vote', count: 'Counting', verdict: 'Verdict', night: `Night ${v.round}`, dawn: 'Morning' }[v.phase]; $('#h-alive').textContent = `${v.players.filter((p) => p.alive).length} alive`; $('#b-pause').hidden = !v.solo;
  }
  setInterval(() => { if (cur !== 'game' || !V) return; if (V.solo && (paused || $('#sheet').open)) { deadline += 200; return; } const l = Math.max(0, deadline - Date.now()), s = Math.ceil(l / 1000); $('#h-time').textContent = V.solo && V.phase === 'role' ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; $('#h-bar').style.transform = `scaleX(${V.len ? l / V.len : 0})`; }, 200);

  function seats() {
    const box = $('#seats'); if (!box.children.length) for (let s = 1; s <= 15; s++) { const p = V.players.find((x) => x.seat === s); box.append(p ? face(s, p.name, () => tap(s)) : h('div', { class: 'empty' })); }
    const m = V.me || {};
    for (const p of V.players) {
      const e = box.querySelector(`[data-seat="${p.seat}"]`), c = e.classList; c.toggle('dead', !p.alive); c.toggle('sw', !!p.role && p.role !== 'human'); c.toggle('me', p.seat === V.seat); c.toggle('sel', p.seat === sel);
      e.querySelectorAll('.mark,.chip').forEach((x) => x.remove());
      if (marks[p.seat]) e.append(h('span', { class: 'mark ' + marks[p.seat], text: { sus: 'Sus', trust: 'Trust', unsure: '?' }[marks[p.seat]] }));
      let chip = ''; if (V.phase === 'vote' && p.alive) chip = p.voted ? 'Voted' : ''; if (V.phase === 'vote' && m.vote === p.seat) chip = 'Your vote'; if (m.picks) { const by = Object.entries(m.picks).filter(([, t]) => t === p.seat).map(([s]) => '#' + s); if (by.length) chip = by.join(' '); }
      if (chip) e.append(h('span', { class: 'chip', text: chip }));
      e.setAttribute('aria-label', `${nm(p.seat)}${p.alive ? '' : ', dead'}${p.role && p.role !== 'human' ? ', ' + TYPES[p.role].name : ''}`);
    }
  }
  function message(e) {
    if (e.s) (said[e.s] = said[e.s] || []).push(e.x); const box = $('#chat'), low = box.scrollHeight - box.scrollTop - box.clientHeight < 90; let el;
    if (!e.s) el = h('p', { class: 'sys ' + (e.k === 'death' ? 'death' : e.k === 'private' ? 'private' : ''), text: e.x });
    else { el = h('div', { class: `msg ${e.k} ${e.w || ''} ${e.s === V.seat ? 'mine' : ''}`, on: () => file(e.s) }, img(e.s), h('div', {}, h('b', { text: nm(e.s) + (e.w === 'sw' ? ' whispers' : e.w === 'dead' ? ' (dead)' : '') }), h('p', { text: e.x }), e.by && h('span', { class: 'forged', text: e.by === V.seat ? 'You said this with their voice.' : `Really said by ${nm(e.by)}.` }))); }
    box.append(el); while (box.children.length > 400) box.firstChild.remove(); if (low || e.s === V.seat) box.scrollTop = box.scrollHeight;
    if (e.s && !e.w) { document.querySelectorAll('.talks').forEach((x) => x.classList.remove('talks')); const f = $(`#seats [data-seat="${e.s}"]`); if (f) { f.classList.add('talks'); clearTimeout(talkT); talkT = setTimeout(() => f.classList.remove('talks'), 1900); } if (e.s === V.seat) SFX.you(); else SFX.blip(); }
    if (e.k === 'clue') SFX.static(0.5, 0.15); if (e.k === 'private') SFX.sting();
  }
  function curtain(cls, ...kids) { const c = $('#curtain'); c.className = 'curtain ' + cls; c.replaceChildren(h('div', {}, ...kids)); c.hidden = false; }
  const later = (ms, f) => timers.push(setTimeout(f, ms));
  function enter() {
    const m = V.me, R = V.result; if (V.phase !== 'role' && V.phase !== 'verdict' && V.phase !== 'dawn') $('#curtain').hidden = true; SFX.heartbeat(false);
    if (V.phase === 'role') {
      const f = face(m.seat, nm(m.seat).replace(/^#\d+ /, '')); if (m.sw && !m.ally) { f.classList.add('sw'); SFX.sting(); } const mates = V.players.filter((p) => p.role && p.role !== 'human' && p.seat !== m.seat);
      const ok = btn('I am ready', 'hot big', () => { link.send({ do: 'ready' }); ok.disabled = true; ok.textContent = 'Waiting for the others'; });
      curtain(m.sw ? 'blood' : '', f, h('h2', { text: m.sw ? `You are ${TYPES[m.type].name.replace('The', 'the')}` : 'You are human' }), h('p', { text: m.sw ? 'This face is not yours. Keep it on. Win by leaving fewer humans than skinwalkers.' : `${V.players.length} people sit in this room. ${V.canon ? 'Four' : ['', 'One', 'Two', 'Three', 'Four'][Game.swCount(V.players.length)]} of them ${Game.swCount(V.players.length) === 1 && !V.canon ? 'is a skinwalker' : 'are skinwalkers'}. Vote them all out.` }), m.sw ? h('p', {}, h('b', { text: TYPES[m.type].power + '. ' }), TYPES[m.type].powerText) : V.set.torch && h('p', {}, h('b', { text: 'Your flashlight works once. ' }), 'Use it at night on one person. It shows if they left their chair to kill.'), mates.length ? h('p', { text: 'The others like you:' }) : null, mates.length ? h('div', { class: 'mates' }, mates.map((p) => { const x = face(p.seat, p.name); x.classList.add('sw'); return x; })) : null, ok);
    }
    if (V.phase === 'day') { SFX.lightsOn(); }
    if (V.phase === 'vote') { SFX.heartbeat(true); SFX.sting(); }
    if (V.phase === 'count' && R) { const n = {}; R.votes.forEach((v, i) => later(500 + i * 400, () => { SFX.vote(); $('#tv').textContent = v.t ? `#${v.s} VOTES FOR #${v.t}` : `#${v.s} DID NOT VOTE`; if (v.t) { n[v.t] = (n[v.t] || 0) + 1; const e = $(`#seats [data-seat="${v.t}"]`); let c = e.querySelector('.mark.cnt'); if (!c) { c = h('span', { class: 'mark cnt' }); e.append(c); } c.textContent = n[v.t]; } })); }
    if (V.phase === 'verdict') {
      const p = R.out && V.players.find((x) => x.seat === R.out);
      if (!p) { curtain('', h('h2', { text: R.tie ? 'A tie' : 'Nobody leaves' }), h('p', { class: 'tvline', text: V.tv })); return; }
      const f = face(p.seat, p.name); curtain('', h('p', { class: 'tvline', text: 'THE ROOM HAS CHOSEN' }), f, h('h2', { text: nm(p.seat) }));
      later(1900, () => { const bad = p.role !== 'human' && !p.ally; f.classList.add(bad ? 'sw' : 'dead'); if (bad) SFX.sting(); else SFX.human(); curtain(bad ? 'blood' : '', f, h('h2', { text: p.ally ? 'Not a skinwalker. He chose their side.' : bad ? `It was ${TYPES[p.role].name.replace('The', 'the')}` : `${nm(p.seat)} was human` }), R.led ? h('p', { text: `${R.led} silent ${R.led === 1 ? 'vote' : 'votes'} followed the shepherd. The Group Maker did that.` }) : null, R.saved ? h('p', { text: `${R.saved} ${R.saved === 1 ? 'vote was' : 'votes were'} forgiven. The Fake Friend did that.` }) : null); });
    }
    if (V.phase === 'night') { SFX.lightsOut(); later(700, () => SFX.heartbeat(true)); }
    if (V.phase === 'dawn') {
      const v = R && R.out; const kids = [];
      if (v) { SFX.scream(); const f = face(v, nm(v).replace(/^#\d+ /, '')); setTimeout(() => f.classList.add('dead'), 500); kids.push(f, h('h2', { text: v === V.seat ? 'They took you' : `${nm(v)} is dead` }), h('p', { class: 'tvline', text: V.tv })); } else kids.push(h('h2', { text: 'Nobody died' }));
      nightNotes().forEach((x) => kids.push(h('p', { class: 'priv', text: x }))); const c = V.clues[V.clues.length - 1]; if (v && c && c.r === V.round) kids.push(h('p', { class: 'tvline', text: 'NEW CLUE: ' + c.x })); curtain('', ...kids);
    }
  }
  const nightNotes = () => [...document.querySelectorAll('#chat .sys.private')].slice(-2).filter((e) => e.nextSibling === null || !e.dataset.old).map((e) => { if (e.dataset.old) return null; e.dataset.old = 1; return e.textContent; }).filter(Boolean);

  // ---------- what you can do right now ----------
  function bar() {
    const b = $('#bar'), m = V.me, k = [], P = (t) => k.push(h('p', { text: t })), B = (...a) => k.push(btn(...a)); const type = $('#type'), inp = $('#in-chat'); type.hidden = false;
    if (!m) P('You are watching.');
    else if (!m.alive) { P('You are dead. You can see everything now. Only the dead hear you.'); inp.placeholder = 'Talk to the dead'; if (V.solo && V.phase === 'day') B('Skip to the vote', '', () => link.send({ do: 'ready' })); }
    else if (V.phase === 'day') {
      inp.placeholder = 'Say something, like "#7 is lying"'; P('Tap a face to accuse, defend or ask.');
      if (m.type === 'mimic' && !m.voice) B('Borrow a voice', '', voice);
      B(m.ready ? `Ready (${V.ready}/${V.need})` : 'Vote now', m.ready ? 'on' : 'hot', () => link.send({ do: 'ready' }), m.ready);
    } else if (V.phase === 'vote') {
      P(mode === 'power' ? (m.type === 'groupmaker' ? 'Tap who the silent voters will vote for.' : 'Tap who to forgive.') : m.vote === undefined ? 'Tap the face you want gone.' : m.vote ? `You vote for ${nm(m.vote)}. Tap another face to change it.` : 'You will not vote.');
      if (m.power && (m.type === 'groupmaker' || m.type === 'fakefriend')) B(TYPES[m.type].power, mode === 'power' ? 'on' : '', () => { mode = mode ? '' : 'power'; bar(); }); else if (m.aim) P(`${TYPES[m.type].power}: ${nm(m.aim)}.`);
      B('No vote', m.vote === 0 ? 'on' : '', () => link.send({ do: 'vote', t: 0 }));
    } else if (V.phase === 'night') {
      if (m.sw) {
        inp.placeholder = 'Whisper to the other skinwalkers'; P(mode === 'watch' ? 'Tap who to watch.' : m.pick ? `Taking ${nm(m.pick)}. ${m.hunter === m.seat ? 'You leave your chair tonight.' : nm(m.hunter) + ' leaves their chair tonight.'}` : `Tap who dies. ${m.hunter === m.seat ? 'You leave your chair tonight.' : nm(m.hunter) + ' leaves their chair tonight.'}`);
        if (m.type === 'observer') B(m.watch ? `Watching #${m.watch}` : 'Watch', mode === 'watch' ? 'on' : '', () => { mode = mode ? '' : 'watch'; bar(); });
      } else {
        type.hidden = true;
        if (m.pick !== undefined) P(m.pick ? `Your light is on ${nm(m.pick)}. Wait for morning.` : 'You sit very still.');
        else if (m.torch) { P(sel ? `Use your only flashlight on ${nm(sel)}?` : 'Your flashlight works once. Tap a face to use it, or sit still.'); if (sel) B('Use flashlight', 'on', () => { SFX.whoosh(); link.send({ do: 'torch', t: sel }); }); B('Sit still', '', () => link.send({ do: 'still' })); } else { P('It is dark. Your flashlight is empty.'); B('Sit still', '', () => link.send({ do: 'still' })); }
      }
    } else P(V.phase === 'count' ? 'The votes are being counted.' : '');
    b.replaceChildren(...k);
  }
  function tap(s) {
    const m = V.me, p = V.players.find((x) => x.seat === s); if (!m || !m.alive || !p.alive || s === m.seat || !['vote', 'night'].includes(V.phase)) return file(s);
    if (V.phase === 'vote') { SFX.vote(); if (mode === 'power') { mode = ''; link.send({ do: 'power', t: s }); } else link.send({ do: 'vote', t: s }); return; }
    if (m.sw) { if (p.role && p.role !== 'human') return; if (mode === 'watch') { mode = ''; link.send({ do: 'watch', t: s }); } else { SFX.hit(); link.send({ do: 'kill', t: s }); } return; }
    if (m.torch && m.pick === undefined) { sel = s; seats(); bar(); }
  }
  const sheet = $('#sheet'); sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
  const openSheet = (...kids) => { sheet.replaceChildren(h('div', { class: 'in' }, ...kids)); if (!sheet.open) sheet.showModal(); };
  function file(s) {
    if (!V) return; const p = V.players.find((x) => x.seat === s), m = V.me, can = m && m.alive && p.alive && s !== m.seat && V.phase === 'day', act = (a) => { sheet.close(); link.send(a); };
    const votes = Object.entries(p.votes).filter(([, t]) => t !== undefined && t !== null).map(([r, t]) => `Round ${r}: ${t ? '#' + t : 'no vote'}`).join(', ');
    const why = h('div', { class: 'row', hidden: true }, [['quiet', 'Too quiet'], ['repeats', 'Repeats others'], ['defends', 'Defends everyone'], ['orders', 'Gives orders'], ['votes', 'Votes for humans'], ['screen', 'The screen says so'], ['gut', 'Just a feeling']].map(([w, t]) => btn(t, '', () => act({ do: 'accuse', t: s, why: w }))));
    openSheet(h('div', { class: 'file' }, img(s), h('div', {}, h('h2', { text: nm(s) }), h('p', { text: CAST[s].look }), h('p', { text: `${p.alive ? 'Alive' : p.death.how === 'vote' ? `Voted out in round ${p.death.r}` : `Taken on night ${p.death.r}`}. Spoke ${p.lines} times.` }), votes ? h('p', { text: 'Votes: ' + votes + '.' }) : null, p.role ? h('p', {}, h('b', { text: roleName(p) })) : null)),
      can ? h('div', { class: 'row' }, btn('Accuse', 'hot', () => { why.hidden = !why.hidden; }), btn('Defend', '', () => act({ do: 'defend', t: s })), btn('Ask', '', () => act({ do: 'ask', t: s })), V.round > 1 && V.set.torch ? btn('Say their chair was empty', '', () => act({ do: 'claim', t: s })) : null) : null, can ? why : null,
      s !== V.seat ? h('div', { class: 'row' }, h('span', { text: 'Your note:' }), [['trust', 'Trust'], ['unsure', 'Not sure'], ['sus', 'Sus']].map(([k, t]) => btn(t, marks[s] === k ? 'on' : '', () => { marks[s] = marks[s] === k ? '' : k; seats(); file(s); }))) : null,
      said[s] ? h('div', { class: 'quotes' }, h('h3', { text: 'What they said' }), said[s].slice(-8).map((x) => h('q', { text: x }))) : null, btn('Close', '', () => sheet.close()));
  }
  function voice() {
    const who = h('select', { id: 'v-who' }, V.players.filter((p) => p.alive && p.seat !== V.seat).map((p) => h('option', { value: p.seat, text: nm(p.seat) }))), what = h('input', { id: 'v-what', maxlength: 160, placeholder: 'What should they say?' });
    openSheet(h('h2', { text: 'Borrow a voice' }), h('p', { text: 'The room will think this person said it. Once a day.' }), h('label', {}, 'Whose face', who), h('label', {}, 'Words', what), btn('Say it', 'hot', () => { if (!what.value.trim()) return what.focus(); sheet.close(); link.send({ do: 'voice', t: +who.value, x: what.value }); }), btn('Cancel', '', () => sheet.close()));
  }
  function clues() { openSheet(h('h2', { text: 'Clues' }), V.clues.length ? h('div', { class: 'quotes' }, V.clues.map((c) => h('p', {}, h('b', { text: `Round ${c.r}: ` }), c.x))) : h('p', { text: 'No clues yet. The screens show one every time a human dies.' }), h('p', { text: `Row 1 is #1 to #5. Row 2 is #6 to #10. Row 3 is #11 to #15. "Beside" means the next chair in the same row.` }), h('h3', { text: 'The four kinds' }), TYPE_ORDER.map((t) => h('p', {}, h('b', { text: TYPES[t].name + ': ' }), TYPES[t].tell)), btn('Close', '', () => sheet.close())); }

  // ---------- the end ----------
  function ending() {
    show('end'); SFX.heartbeat(false); SFX.drone(false); const m = V.me, won = m && (V.over === 'humans') === !m.sw; if (V.over === 'humans') SFX.human(); else SFX.sting();
    const st = store.get('stats', { w: 0, l: 0 }); if (m) { st[won ? 'w' : 'l']++; store.set('stats', st); }
    const sws = V.players.filter((p) => p.role !== 'human'), left = sws.filter((p) => p.alive && p.seat !== 11), forged = V.log.filter((e) => e.by), S = [];
    for (const x of V.hist) S.push(h('div', {}, h('b', { text: x.k === 'vote' ? `Vote ${x.r}. ` : `Night ${x.r}. ` }), x.k === 'vote' ? (x.t ? `The room threw out ${nm(x.t)}, ${roleName(V.players.find((p) => p.seat === x.t)).toLowerCase()}.` : 'Nobody was thrown out.') : (x.t ? `${nm(x.by)} left their chair. ${nm(x.t)} died.` : 'Nobody died.'), (x.lit || []).map((l) => ` ${nm(l.s)} used a flashlight on ${nm(l.t)}${l.hit ? ' and found an empty chair.' : '.'}`).join('')));
    for (const u of V.used) S.push(h('div', {}, h('b', { text: TYPES[u.type].power + '. ' }), `${nm(u.s)} used it on ${nm(u.t)} in round ${u.r}.`)); for (const f of forged) S.push(h('div', {}, h('b', { text: 'Borrowed voice. ' }), `"${f.x}" came from ${nm(f.by)}, not ${nm(f.s)}.`));
    const hunt = V.over === 'skinwalkers' && left.length ? btn('Become the Red Walker', 'hot', () => { const o = { mode: 'epilogue', sws: left.map((p) => ({ id: p.seat, type: p.role })), humans: V.players.filter((p) => p.alive && p.role === 'human').map((p) => p.seat) }; leave(); goHunt(o); }) : null;
    $('#screen-end').replaceChildren(h('h2', { text: V.over === 'humans' ? 'The humans walked out of Paradise' : 'The skinwalkers kept every face' }),
      h('p', { text: (m ? (won ? 'You won. ' : 'You lost. ') + `You have won ${st.w} of ${st.w + st.l} games. ` : '') + (V.canon && V.over === 'skinwalkers' ? 'This is how the notebook ends too. But the Red Walker was never one of them, and he is the only one who really walks out.' : hunt ? 'They are still wearing the faces. Someone is coming for the skin.' : '') }),
      h('div', { class: 'pair' }, hunt, V.solo || V.host ? btn('Play again', 'go', () => { got = 0; link.again(); }) : h('p', { text: 'The host can start another game.' }), btn('Leave', '', leave)),
      h('div', { class: 'grid15' }, V.players.map((p) => { const f = face(p.seat, p.name); if (p.role !== 'human') f.classList.add('sw'); if (!p.alive) f.classList.add('dead'); return h('div', {}, f, h('small', { text: roleName(p) })); })), h('h3', { text: 'What really happened' }), h('div', { class: 'story' }, S));
  }

  // ---------- rules and files ----------
  function text(t, ...kids) { show('text'); $('#text-title').textContent = t; $('#text-body').replaceChildren(...kids.flat()); }
  const ul = (...x) => h('ul', {}, x.map((t) => h('li', { text: t })));
  $('#b-rules').onclick = () => text('How to play', h('p', { text: 'Up to 15 people are locked in a room with big TV screens. Some of them are skinwalkers with stolen faces. With 15 people there are 4.' }), h('h3', { text: 'Every round' }), h('ol', {}, ['Day: talk. Tap a face to accuse, defend or ask, or type your own words.', 'Vote: the person with the most votes is thrown out. They need at least 2 votes, and a tie saves everyone.', 'Night: the lights go out. One skinwalker leaves their chair and someone dies.', 'Morning: every time a human dies, the screens show a clue.'].map((t) => h('li', { text: t }))),
    h('h3', { text: 'Who wins' }), ul('Humans win when every skinwalker is gone.', 'Skinwalkers win when there are fewer humans than skinwalkers.'), h('h3', { text: 'Your flashlight' }), ul('Every human has one flashlight. It works for one night.', 'It shows if that person left their chair to kill that night.', 'Only one skinwalker leaves their chair each night. If you find them in their chair, they can still be a skinwalker.', 'If your light finds the killer, they will know someone saw them.'), h('h3', { text: 'The skinwalkers' }), TYPE_ORDER.map((t) => h('div', { class: 'threat' }, h('h3', { text: TYPES[t].name }), h('p', { text: TYPES[t].how }), h('p', {}, h('b', { text: TYPES[t].power + '. ' }), TYPES[t].powerText))), h('h3', { text: 'Nightmare' }), ul('The clues stop sooner, and skinwalkers already win when the teams are equal.'));
  $('#b-files').onclick = () => text('Case files', h('div', { class: 'file' }, h('img', { src: 'assets/red-walker.jpg', alt: 'Drawing of the Red Walker' }), h('div', {}, h('h2', { text: 'The Red Walker' }), h('p', { text: "Old ID 5942. Ability: Doom's Curse. Signature item: the Shield of Doom. He sat in chair 11 and played on the skinwalkers' team, but he was never one of them. He is the only one who walked out. After the game he killed #3 and #8." }))), h('div', { class: 'grid15' }, CAST.slice(1).map((c) => h('div', {}, face(c.id, c.nick), h('small', { text: c.look })))));
  function goHunt(o) { SFX.init(); show('hunt'); window.Hunt.open(o, () => show('title')); }
  $('#b-hunt').onclick = () => goHunt({ mode: 'endless' });
  $('#b-solo').onclick = setupSolo; $('#b-online').onclick = () => { if (api) setupOnline(); };
  $('#b-canon').onclick = () => { SFX.init(); solo({ canon: true, seat: 1, set: { total: 15, diff: O.diff, pace: O.pace } }); };
  $('#b-continue').onclick = () => { const s = store.get('save'); if (!s) return; SFX.init(); solo({ load: s.g, at: s.at }); };
  const snd = () => { SFX.setEnabled(store.get('sound', true)); $('#b-sound').textContent = store.get('sound', true) ? 'Sound on' : 'Sound off'; }; $('#b-sound').onclick = () => { store.set('sound', !store.get('sound', true)); SFX.init(); snd(); }; try { snd(); } catch (e) { /* sound starts after a tap */ }
  document.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => (link ? leave() : show(b.dataset.go)); });
  $('#b-clues').onclick = clues; $('#b-pause').onclick = () => { paused = !paused; $('#b-pause').textContent = paused ? 'Go on' : 'Pause'; };
  $('#b-exit').onclick = () => openSheet(h('h2', { text: 'Leave the room?' }), h('p', { text: link && link.solo ? 'Your game is saved. You can continue it from the title screen.' : 'A computer player will take over your chair.' }), h('div', { class: 'row' }, btn('Leave', 'hot', () => { sheet.close(); leave(); }), btn('Stay', '', () => sheet.close())));
  $('#type').addEventListener('submit', (e) => { e.preventDefault(); const i = $('#in-chat'); if (!i.value.trim() || !link) return; link.send({ do: 'chat', x: i.value }); i.value = ''; });
  const room = $('#room'); room.addEventListener('pointermove', (e) => { const r = room.getBoundingClientRect(); room.style.setProperty('--x', e.clientX - r.left + 'px'); room.style.setProperty('--y', e.clientY - r.top + 'px'); }); room.addEventListener('pointerdown', (e) => { const r = room.getBoundingClientRect(); room.style.setProperty('--x', e.clientX - r.left + 'px'); room.style.setProperty('--y', e.clientY - r.top + 'px'); });
  title(); window.SPtest = { view: () => V, online };
})();
