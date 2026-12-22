/* Skinwalker Paradise — THE RED WALKER: a top-down hunt in the dark room.
   You are ID 5942. Everyone looks human in your light. Skinwalkers flicker,
   and their eyes shine once they step outside it. */
(function () {
  'use strict';
  const { CAST, TYPES, TYPE_ORDER } = window.SPData;
  const SFX = window.SFX;
  const W = 1400, H = 900;
  const TVB = { x: 610, y: 380, w: 180, h: 140 };
  const SEAT_POS = (id) => {
    const col = (id - 1) % 5, row = Math.floor((id - 1) / 5);
    return { x: 380 + col * 160, y: [170, 285, 650][row] };
  };
  const $ = (s) => document.querySelector(s);
  const cv = $('#hunt-canvas');
  const ctx = cv.getContext('2d');
  const dark = document.createElement('canvas');
  const dctx = dark.getContext('2d');

  const faces = {};
  for (let i = 1; i <= 15; i++) { const im = new Image(); im.src = `assets/cast/${i}.jpg`; faces[i] = im; }

  let S = null, raf = 0, last = 0, onExit = null, running = false, cssW = 0, cssH = 0, dpr = 1;
  const keys = {};
  const input = { curse: false, throwQ: false, mouse: null, stick: { dx: 0, dy: 0, id: null } };
  const store = {
    get(k, d) { try { const v = localStorage.getItem('sp:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('sp:' + k, JSON.stringify(v)); } catch (e) { /* blocked */ } },
  };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // ---------- setup ----------
  function makeState(opts, night) {
    let swList = (opts.sws || []).filter((s) => s.id !== 11);
    let humanList = (opts.humans || []).filter((id) => id !== 11);
    const epilogue = opts.mode === 'epilogue' && swList.length > 0 && night === 1;
    if (!epilogue) {
      const seats = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15]);
      const n = Math.min(9, 3 + night);
      const types = [];
      for (let i = 0; i < n; i++) types.push(i < 4 ? TYPE_ORDER[i] : TYPE_ORDER[Math.floor(Math.random() * 4)]);
      swList = types.map((t, i) => ({ id: seats[i], type: t }));
      humanList = seats.slice(n, n + Math.max(2, 6 - Math.floor(night / 2)));
    }
    const spawnAway = () => {
      for (let k = 0; k < 40; k++) {
        const x = rnd(120, W - 120), y = rnd(100, H - 260);
        if (x > TVB.x - 40 && x < TVB.x + TVB.w + 40 && y > TVB.y - 40 && y < TVB.y + TVB.h + 40) continue;
        if (Math.hypot(x - 700, y - 800) < 330) continue;
        return { x, y };
      }
      return { x: rnd(150, 1250), y: rnd(120, 300) };
    };
    const ents = [];
    for (const s of swList) {
      const p = spawnAway();
      ents.push({ id: s.id, sw: true, type: s.type, x: p.x, y: p.y, vx: 0, vy: 0, r: 15, hp: 3, maxhp: 3, dead: false, atk: 1.5, glitchT: 0, glitchNext: rnd(1, 4), state: 'idle', st: 0, flash: 0, haste: 0, callT: rnd(3, 6), dashT: rnd(2, 5), wx: p.x, wy: p.y, bob: Math.random() * 6 });
    }
    for (const id of humanList) {
      const p = spawnAway();
      ents.push({ id, sw: false, x: p.x, y: p.y, vx: 0, vy: 0, r: 15, hp: 1, dead: false, flash: 0, wx: p.x, wy: p.y, wt: 0, bob: Math.random() * 6 });
    }
    return {
      opts, night, epilogue,
      p: { x: 700, y: 800, vx: 0, vy: 0, r: 16, skin: 12, max: 12, face: -Math.PI / 2, curse: false, drain: 0, inv: 0, kx: 0, ky: 0, moving: false, walk: 0 },
      shield: { state: 'held', x: 0, y: 0, vx: 0, vy: 0, t: 0, hits: new Set(), spin: 0 },
      ents, fx: [], texts: [], shake: 0, time: 0, over: null,
      taken: [], humansKilled: 0, eaten: 0, ring: [],
      tvFlick: 1,
    };
  }

  // ---------- public ----------
  function open(opts, exitCb) {
    onExit = exitCb;
    S = makeState(opts, 1);
    resize();
    buildHud();
    intro();
    render(0);
  }
  function intro() {
    const ov = $('#hunt-over');
    ov.innerHTML = '';
    const e = el('div', { class: 'end' });
    const head = S.epilogue ? 'After the game ended' : 'The Red Walker';
    const sub = S.epilogue
      ? `The skinwalkers think they won. ${S.ents.filter((x) => x.sw).map((x) => '#' + x.id).join(', ')} are still wearing their faces. He is coming for the skin.`
      : 'Every night the Red Walker walks Paradise looking for borrowed faces. Each kill feeds the curse.';
    e.append(el('h2', { text: head }));
    const intro = el('div', { class: 'hunt-intro' });
    intro.append(el('img', { src: 'assets/red-walker.jpg', alt: 'The Red Walker' }));
    const col = el('div');
    col.append(el('p', { text: sub }));
    const ul = el('ul');
    [
      'ID 5942. Ability: Doom\'s Curse. Signature item: Shield of Doom.',
      'Everyone looks human in your light. Skinwalkers flicker, and their eyes shine in the dark.',
      'Throw the shield: click, J, or THROW. It comes back to you.',
      'Doom\'s Curse: hold Space, Shift, K, or CURSE. Faster, double damage, but it eats your skin.',
      'Each skinwalker you kill gives 3 skin back. Hitting a human costs 2.',
      'Move: WASD or arrows, or the stick on a phone.',
    ].forEach((t) => ul.append(el('li', { text: t })));
    col.append(ul);
    intro.append(col);
    e.append(intro);
    const best = store.get('huntBest', 0);
    if (best) e.append(el('p', { class: 'sub', text: `Best: ${best} night${best === 1 ? '' : 's'} survived.` }));
    const btns = el('div', { class: 'btns' });
    const go = el('button', { class: 'btn btn-red', text: 'Begin the hunt' });
    go.addEventListener('click', () => { ov.hidden = true; start(); });
    const back = el('button', { class: 'btn btn-ghost', text: 'Back' });
    back.addEventListener('click', exit);
    btns.append(go, back);
    e.append(btns);
    ov.append(e);
    ov.hidden = false;
    setTimeout(() => go.focus({ preventScroll: true }), 30);
  }
  function start() {
    running = true; last = performance.now();
    SFX.init(); SFX.heartbeat(false);
    message(`NIGHT ${S.night}`, 1.6);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }
  function exit() {
    running = false; cancelAnimationFrame(raf);
    $('#hunt-over').hidden = true;
    if (onExit) onExit();
  }
  $('#hunt-exit').addEventListener('click', exit);

  function el(tag, attrs) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v); }
    return e;
  }

  // ---------- HUD ----------
  let hudSig = '';
  function buildHud() {
    hudSig = '';
    const t = $('#hunt-targets'); t.innerHTML = '';
    for (const e of S.ents.filter((x) => x.sw)) {
      const s = el('span'); s.dataset.id = e.id;
      s.append(el('img', { src: `assets/cast/${e.id}.jpg`, alt: `#${e.id}` }));
      t.append(s);
    }
    $('#hunt-night').textContent = `NIGHT ${S.night}`;
    updateHud();
  }
  function updateHud() {
    const sig = S.p.skin + '|' + S.ents.filter((e) => e.sw && e.dead).length;
    if (sig === hudSig) return;
    hudSig = sig;
    const b = $('#hunt-skin'); b.innerHTML = '';
    for (let i = 0; i < S.p.max; i++) b.append(el('i', { class: i < S.p.skin ? '' : 'gone' }));
    b.setAttribute('aria-label', `Skin ${S.p.skin} of ${S.p.max}`);
    document.querySelectorAll('#hunt-targets span').forEach((s) => {
      const e = S.ents.find((x) => x.sw && x.id === +s.dataset.id);
      s.classList.toggle('dead', !!(e && e.dead));
    });
  }
  let msgT = 0;
  function message(html, secs = 1.4) {
    const m = $('#hunt-msg'); m.innerHTML = html; m.style.opacity = 1; msgT = secs;
  }

  // ---------- input ----------
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  $('#hunt-touch').classList.toggle('off', !coarse);
  window.addEventListener('touchstart', () => $('#hunt-touch').classList.remove('off'), { passive: true, once: true });
  window.addEventListener('keydown', (e) => {
    if (!running) return;
    keys[e.code] = true;
    if (e.code === 'KeyJ' || e.code === 'Enter') input.throwQ = true;
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyK') input.curse = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyK') input.curse = !!(keys.Space || keys.ShiftLeft || keys.ShiftRight || keys.KeyK);
  });
  cv.addEventListener('mousemove', (e) => { input.mouse = { x: e.clientX, y: e.clientY }; });
  cv.addEventListener('mousedown', (e) => { if (e.button === 0) { input.mouse = { x: e.clientX, y: e.clientY }; input.throwQ = true; } if (e.button === 2) input.curse = true; });
  cv.addEventListener('mouseup', (e) => { if (e.button === 2) input.curse = false; });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  const stick = $('#stick'), knob = $('#stick-knob');
  function stickMove(e) {
    const r = stick.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const m = Math.hypot(dx, dy), max = 50;
    if (m > max) { dx = dx / m * max; dy = dy / m * max; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    input.stick.dx = dx / max; input.stick.dy = dy / max;
  }
  stick.addEventListener('pointerdown', (e) => { input.stick.id = e.pointerId; stick.setPointerCapture(e.pointerId); stickMove(e); input.mouse = null; });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === input.stick.id) stickMove(e); });
  const stickEnd = (e) => { if (e.pointerId !== input.stick.id) return; input.stick.id = null; input.stick.dx = input.stick.dy = 0; knob.style.transform = ''; };
  stick.addEventListener('pointerup', stickEnd); stick.addEventListener('pointercancel', stickEnd);
  const tThrow = $('#tb-throw'), tCurse = $('#tb-curse');
  tThrow.addEventListener('pointerdown', (e) => { e.preventDefault(); input.throwQ = true; input.mouse = null; });
  tCurse.addEventListener('pointerdown', (e) => { e.preventDefault(); input.curse = true; tCurse.classList.add('on'); tCurse.setPointerCapture(e.pointerId); });
  const curseOff = () => { input.curse = false; tCurse.classList.remove('on'); };
  tCurse.addEventListener('pointerup', curseOff); tCurse.addEventListener('pointercancel', curseOff);

  // ---------- geometry ----------
  function collide(o) {
    const pad = 40;
    o.x = Math.max(pad + o.r, Math.min(W - pad - o.r, o.x));
    o.y = Math.max(pad + o.r, Math.min(H - pad - o.r, o.y));
    const cx = Math.max(TVB.x, Math.min(TVB.x + TVB.w, o.x)), cy = Math.max(TVB.y, Math.min(TVB.y + TVB.h, o.y));
    const dx = o.x - cx, dy = o.y - cy, d = Math.hypot(dx, dy);
    if (d < o.r) {
      if (d === 0) { o.y = TVB.y + TVB.h + o.r; return; }
      o.x = cx + dx / d * o.r; o.y = cy + dy / d * o.r;
    }
  }
  function inTV(x, y) { return x > TVB.x && x < TVB.x + TVB.w && y > TVB.y && y < TVB.y + TVB.h; }
  function moveToward(e, tx, ty, sp, dt) {
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy) || 1;
    e.vx += (dx / d * sp - e.vx) * Math.min(1, dt * 6);
    e.vy += (dy / d * sp - e.vy) * Math.min(1, dt * 6);
  }

  // ---------- update ----------
  function loop(t) {
    if (!running) return;
    const dt = Math.min(0.033, (t - last) / 1000); last = t;
    update(dt);
    render(dt);
    if (running) raf = requestAnimationFrame(loop);
  }
  function screenToWorld(sx, sy) { const cam = camera(); return { x: (sx - cam.ox) / cam.s, y: (sy - cam.oy) / cam.s }; }

  function update(dt) {
    if (S.over) return;
    S.time += dt;
    const p = S.p;
    // movement
    let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + input.stick.dx;
    let my = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) + input.stick.dy;
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    // curse
    const wantCurse = input.curse && p.skin > 1;
    if (wantCurse && !p.curse) SFX.curse(true);
    p.curse = wantCurse;
    if (p.curse) {
      p.drain += dt;
      if (p.drain >= 1.25) { p.drain = 0; p.skin -= 1; floatText(p.x, p.y - 30, '-1 SKIN', '#e5464e'); }
    }
    const sp = 175 * (p.curse ? 1.75 : 1);
    p.moving = ml > 0.1;
    p.vx = mx * sp; p.vy = my * sp;
    p.x += (mx * sp + p.kx) * dt; p.y += (my * sp + p.ky) * dt;
    p.kx *= 0.86; p.ky *= 0.86;
    collide(p);
    if (p.moving) { p.walk += dt * (p.curse ? 16 : 10); }
    if (input.mouse && !coarseActive()) { const w = screenToWorld(input.mouse.x, input.mouse.y); p.face = Math.atan2(w.y - p.y, w.x - p.x); }
    else if (p.moving) p.face = Math.atan2(my, mx);
    p.inv = Math.max(0, p.inv - dt);

    // shield
    const sh = S.shield;
    sh.spin += dt * 22;
    if (input.throwQ) {
      input.throwQ = false;
      if (sh.state === 'held') {
        const a = input.mouse && !coarseActive() ? p.face : autoAim();
        const v = p.curse ? 720 : 560;
        sh.state = 'out'; sh.t = 0; sh.hits = new Set();
        sh.x = p.x + Math.cos(a) * 18; sh.y = p.y + Math.sin(a) * 18; sh.vx = Math.cos(a) * v; sh.vy = Math.sin(a) * v;
        sh.power = p.curse ? 2 : 1;
        p.face = a;
        SFX.whoosh();
      }
    }
    if (sh.state === 'out' || sh.state === 'back') {
      if (sh.state === 'out') {
        sh.t += dt;
        sh.x += sh.vx * dt; sh.y += sh.vy * dt;
        if (sh.t > 0.45 || sh.x < 40 || sh.x > W - 40 || sh.y < 40 || sh.y > H - 40 || inTV(sh.x, sh.y)) { sh.state = 'back'; if (sh.t <= 0.45) SFX.clang(); }
      } else {
        const dx = p.x - sh.x, dy = p.y - sh.y, d = Math.hypot(dx, dy) || 1;
        const v = 700;
        sh.x += dx / d * v * dt; sh.y += dy / d * v * dt;
        if (d < 24) { sh.state = 'held'; SFX.clang(); }
      }
      for (const e of S.ents) {
        if (e.dead || sh.hits.has(e)) continue;
        if (Math.hypot(e.x - sh.x, e.y - sh.y) < e.r + 14) { sh.hits.add(e); hitEnt(e, sh); }
      }
    }

    // entities
    const alive = S.ents.filter((e) => !e.dead);
    const sws = alive.filter((e) => e.sw), hums = alive.filter((e) => !e.sw);
    for (const e of alive) {
      e.flash = Math.max(0, e.flash - dt);
      e.bob += dt * 6;
      if (e.sw) swAI(e, dt, hums, sws); else humanAI(e, dt, sws);
      e.x += e.vx * dt; e.y += e.vy * dt;
      collide(e);
    }
    // separate bodies
    for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i], b = alive[j]; const d = dist(a, b);
      if (d > 0 && d < a.r + b.r) { const push = (a.r + b.r - d) / 2; const ux = (a.x - b.x) / d, uy = (a.y - b.y) / d; a.x += ux * push; a.y += uy * push; b.x -= ux * push; b.y -= uy * push; }
    }
    // effects
    S.fx = S.fx.filter((f) => (f.t -= dt) > 0);
    for (const f of S.fx) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.9; f.vy *= 0.9; }
    S.texts = S.texts.filter((f) => (f.t -= dt) > 0);
    for (const f of S.texts) f.y -= 22 * dt;
    S.ring = S.ring.filter((r) => (r.t -= dt) > 0);
    S.shake = Math.max(0, S.shake - dt);
    if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('#hunt-msg').style.opacity = 0; }
    S.tvFlick = Math.random() < 0.06 ? rnd(0.3, 1) : Math.min(1, S.tvFlick + dt * 2);

    updateHud();
    if (!S.ents.some((e) => e.sw && !e.dead)) finish(true);
    else if (p.skin <= 0) finish(false);
  }

  function coarseActive() { return input.stick.id !== null || !input.mouse; }

  function autoAim() {
    const p = S.p;
    let best = null, bv = Infinity;
    for (const e of S.ents) {
      if (e.dead) continue;
      const d = dist(p, e); if (d > 340) continue;
      let da = Math.abs(Math.atan2(e.y - p.y, e.x - p.x) - p.face); if (da > Math.PI) da = 2 * Math.PI - da;
      if (da > 1.2) continue;
      const score = d * (1 + da);
      if (score < bv) { bv = score; best = e; }
    }
    return best ? Math.atan2(best.y - p.y, best.x - p.x) : p.face;
  }

  function hitEnt(e, sh) {
    const a = Math.atan2(sh.vy, sh.vx);
    if (e.sw) {
      e.hp -= sh.power; e.flash = 0.25;
      e.vx += Math.cos(a) * 320; e.vy += Math.sin(a) * 320;
      blood(e.x, e.y, 10);
      SFX.hit();
      S.shake = 0.15;
      if (e.hp <= 0) {
        e.dead = true;
        S.taken.push(e.id);
        const gain = Math.min(3, S.p.max - S.p.skin);
        S.p.skin += gain;
        blood(e.x, e.y, 30);
        floatText(e.x, e.y - 28, `+${gain} SKIN`, '#e5464e');
        message(`TOOK <span class="red">#${e.id}</span>'S SKIN · ${TYPES[e.type].name.toUpperCase()}`, 2);
        SFX.scream();
      } else {
        floatText(e.x, e.y - 28, TYPES[e.type].short.toUpperCase(), '#e5464e');
      }
    } else {
      e.dead = true; S.humansKilled++;
      S.p.skin -= 2;
      blood(e.x, e.y, 18);
      floatText(e.x, e.y - 28, '-2 SKIN', '#e5464e');
      message(`#${e.id} WAS HUMAN`, 2);
      SFX.hurt(); SFX.human();
    }
  }

  function swAI(e, dt, hums, sws) {
    const p = S.p;
    const night = S.night;
    e.atk = Math.max(0, e.atk - dt);
    e.haste = Math.max(0, e.haste - dt);
    e.glitchNext -= dt;
    if (e.glitchNext <= 0) { e.glitchT = 0.28; e.glitchNext = rnd(1.6, 4.4) / (1 + night * 0.1); }
    e.glitchT = Math.max(0, e.glitchT - dt);
    const mult = (1 + 0.07 * (night - 1)) * (e.haste > 0 ? 1.4 : 1);
    const d = dist(e, p);
    const fx = Math.cos(p.face), fy = Math.sin(p.face);
    const looking = ((e.x - p.x) * fx + (e.y - p.y) * fy) / (d || 1);
    e.st += dt;
    switch (e.type) {
      case 'observer': {
        const sp = 120 * mult;
        if (looking < 0.2 && d < 380) moveToward(e, p.x, p.y, sp * 1.25, dt);
        else {
          const ang = Math.atan2(e.y - p.y, e.x - p.x) + 0.6;
          const want = 230;
          const tx = p.x + Math.cos(ang) * want, ty = p.y + Math.sin(ang) * want;
          moveToward(e, tx, ty, sp, dt);
        }
        break;
      }
      case 'mimic': {
        const sp = 150 * mult;
        e.dashT -= dt;
        if (e.state === 'dash') { if (e.st > 0.6) { e.state = 'idle'; e.st = 0; } moveToward(e, p.x, p.y, sp * 2, dt); break; }
        if (e.dashT <= 0 && d < 320) { e.state = 'dash'; e.st = 0; e.dashT = rnd(3, 5); break; }
        // copies your movement while keeping its distance
        const tx = p.x + (e.x - p.x) / (d || 1) * 120, ty = p.y + (e.y - p.y) / (d || 1) * 120;
        moveToward(e, tx, ty, sp * 0.6, dt);
        e.vx = e.vx * 0.55 + p.vx * 0.55; e.vy = e.vy * 0.55 + p.vy * 0.55;
        break;
      }
      case 'fakefriend': {
        if (e.state === 'windup') { e.vx *= 0.8; e.vy *= 0.8; if (e.st > 0.55) { e.state = 'lunge'; e.st = 0; const a = Math.atan2(p.y - e.y, p.x - e.x); e.vx = Math.cos(a) * 430; e.vy = Math.sin(a) * 430; } break; }
        if (e.state === 'lunge') { if (e.st > 0.32) { e.state = 'recover'; e.st = 0; } break; }
        if (e.state === 'recover') { moveToward(e, e.x - (p.x - e.x), e.y - (p.y - e.y), 70, dt); if (e.st > 1.2) { e.state = 'idle'; e.st = 0; } break; }
        if (d < 85) { e.state = 'windup'; e.st = 0; break; }
        // wanders toward you like a frightened human would
        if (e.st > 1.5) { e.st = 0; e.wx = p.x + rnd(-80, 80); e.wy = p.y + rnd(-80, 80); }
        moveToward(e, e.wx, e.wy, 72 * mult, dt);
        break;
      }
      case 'groupmaker': {
        e.callT -= dt;
        if (e.callT <= 0) {
          e.callT = rnd(5.5, 7.5);
          for (const o of sws) o.haste = 3;
          S.ring.push({ x: e.x, y: e.y, t: 0.9 });
          SFX.vote();
        }
        if (d < 300) moveToward(e, e.x - (p.x - e.x), e.y - (p.y - e.y), 135 * mult, dt);
        else if (hums.length) { const h = hums.reduce((a, b) => (dist(a, e) < dist(b, e) ? a : b)); moveToward(e, h.x, h.y, 95 * mult, dt); }
        else moveToward(e, p.x, p.y, 110 * mult, dt);
        break;
      }
    }
    // hits on you
    if (d < e.r + p.r + 2 && e.atk <= 0 && p.inv <= 0) {
      const dmg = e.state === 'lunge' ? 2 : 1;
      p.skin -= dmg; p.inv = 0.7; e.atk = 1.3;
      const a = Math.atan2(p.y - e.y, p.x - e.x); p.kx = Math.cos(a) * 380; p.ky = Math.sin(a) * 380;
      S.shake = 0.35; SFX.hurt();
      floatText(p.x, p.y - 30, `-${dmg} SKIN`, '#e5464e');
      if (e.type === 'fakefriend') { e.state = 'recover'; e.st = 0; }
    }
    // feeding on humans
    for (const h of hums) {
      if (h.dead) continue;
      if (dist(e, h) < e.r + h.r + 1 && e.atk <= 0) {
        e.atk = 2.2;
        if (Math.random() < 0.6) {
          h.dead = true; S.eaten++;
          blood(h.x, h.y, 16);
          message(`#${h.id} WAS TAKEN`, 1.6);
          SFX.scream();
        }
      }
    }
  }

  function humanAI(e, dt, sws) {
    const p = S.p;
    let threat = null, td = 150;
    for (const s of sws) { const d = dist(e, s); if (d < td) { td = d; threat = s; } }
    if (p.curse && dist(e, p) < 130) { threat = p; }
    if (threat) { moveToward(e, e.x - (threat.x - e.x), e.y - (threat.y - e.y), 110, dt); return; }
    e.wt -= dt;
    if (e.wt <= 0 || Math.hypot(e.wx - e.x, e.wy - e.y) < 10) { e.wt = rnd(2, 5); e.wx = rnd(100, W - 100); e.wy = rnd(100, H - 100); if (inTV(e.wx, e.wy)) e.wy = TVB.y - 40; }
    moveToward(e, e.wx, e.wy, 62, dt);
  }

  function blood(x, y, n) { for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = rnd(40, 220); S.fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: rnd(0.4, 1.2), r: rnd(1.5, 4) }); } S.stains = S.stains || []; S.stains.push({ x, y, r: rnd(10, 22) }); }
  function floatText(x, y, text, color) { S.texts.push({ x, y, text, color, t: 1.1 }); }

  function finish(win) {
    S.over = win ? 'win' : 'lose';
    running = false;
    setTimeout(() => endScreen(win), 900);
  }
  function endScreen(win) {
    const ov = $('#hunt-over'); ov.innerHTML = '';
    const e = el('div', { class: 'end ' + (win ? 'win' : 'lose') });
    const best = store.get('huntBest', 0);
    if (win && S.night > best) store.set('huntBest', S.night);
    if (win) {
      e.append(el('h2', { text: S.epilogue ? 'He kept count' : `Night ${S.night} is clean` }));
      const ids = S.taken.map((id, i) => `#${id} (ID ${5940 + i})`).join(', ');
      e.append(el('p', { text: `Skins taken: ${ids}.` }));
    } else {
      e.append(el('h2', { text: 'The curse took the last piece' }));
      e.append(el('p', { text: `The Red Walker fell on night ${S.night}. ${S.taken.length} skin${S.taken.length === 1 ? '' : 's'} taken.` }));
    }
    const lost = S.humansKilled + S.eaten;
    e.append(el('p', { text: lost ? `Humans lost: ${S.eaten} taken by skinwalkers, ${S.humansKilled} hit by your shield.` : 'No humans were lost.' }));
    const btns = el('div', { class: 'btns' });
    const add = (text, cls, fn) => { const b = el('button', { class: 'btn ' + cls, text }); b.addEventListener('click', fn); btns.append(b); return b; };
    let first;
    if (win) first = add('Next night', 'btn-red', () => { S = makeState({ mode: 'endless' }, S.night + 1); buildHud(); ov.hidden = true; start(); });
    else first = add('Try again', 'btn-red', () => { S = makeState(S.epilogue ? S.opts : { mode: 'endless' }, 1); buildHud(); ov.hidden = true; start(); });
    add('Menu', 'btn-ghost', exit);
    e.append(btns);
    ov.append(e); ov.hidden = false;
    first.focus({ preventScroll: true });
  }

  // ---------- render ----------
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cssW = cv.clientWidth || window.innerWidth; cssH = cv.clientHeight || window.innerHeight;
    cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
    dark.width = cv.width; dark.height = cv.height;
  }
  window.addEventListener('resize', () => { if (S) { resize(); if (!running) render(0); } });

  function camera() {
    const s = Math.max(0.8, Math.min(1.7, Math.min(cssW, cssH) / 390));
    const vw = cssW / s, vh = cssH / s;
    let cx = S.p.x, cy = S.p.y;
    cx = vw >= W ? W / 2 : Math.max(vw / 2, Math.min(W - vw / 2, cx));
    cy = vh >= H ? H / 2 : Math.max(vh / 2, Math.min(H - vh / 2, cy));
    let ox = cssW / 2 - cx * s, oy = cssH / 2 - cy * s;
    if (S.shake > 0) { ox += rnd(-6, 6) * S.shake * 3; oy += rnd(-6, 6) * S.shake * 3; }
    return { s, ox, oy };
  }

  function render() {
    if (!S) return;
    if (cv.width !== Math.round((cv.clientWidth || 1) * dpr)) resize();
    const cam = camera();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cssW, cssH);
    ctx.setTransform(dpr * cam.s, 0, 0, dpr * cam.s, dpr * cam.ox, dpr * cam.oy);
    drawRoom();
    const order = S.ents.slice().sort((a, b) => a.y - b.y);
    for (const e of order) if (e.dead) drawBody(e);
    for (const e of order) if (!e.dead) drawFigure(e);
    drawPlayer();
    if (S.shield.state !== 'held') drawShield(S.shield.x, S.shield.y, S.shield.spin, 1);
    for (const f of S.fx) { ctx.fillStyle = '#8f1218'; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill(); }
    for (const r of S.ring) { ctx.strokeStyle = `rgba(229,70,78,${r.t})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(r.x, r.y, (1 - r.t) * 260, 0, 7); ctx.stroke(); }

    // darkness
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.globalCompositeOperation = 'source-over';
    dctx.clearRect(0, 0, dark.width, dark.height);
    dctx.fillStyle = 'rgba(2,1,1,0.965)';
    dctx.fillRect(0, 0, dark.width, dark.height);
    dctx.globalCompositeOperation = 'destination-out';
    const k = dpr * cam.s;
    const hole = (x, y, r, a = 1) => {
      const sx = (x * cam.s + cam.ox) * dpr, sy = (y * cam.s + cam.oy) * dpr, sr = r * k;
      const g = dctx.createRadialGradient(sx, sy, sr * 0.15, sx, sy, sr);
      g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(0.65, `rgba(0,0,0,${a * 0.75})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      dctx.fillStyle = g; dctx.beginPath(); dctx.arc(sx, sy, sr, 0, 7); dctx.fill();
    };
    const lightR = S.p.curse ? 250 : 200;
    hole(S.p.x, S.p.y, lightR);
    hole(TVB.x + TVB.w / 2, TVB.y + TVB.h / 2, 170, 0.75 * S.tvFlick);
    if (S.shield.state !== 'held') hole(S.shield.x, S.shield.y, 60, 0.6);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(dark, 0, 0);
    ctx.setTransform(dpr * cam.s, 0, 0, dpr * cam.s, dpr * cam.ox, dpr * cam.oy);

    // eyes in the dark
    for (const e of S.ents) {
      if (e.dead || !e.sw) continue;
      const d = dist(e, S.p);
      if (d < lightR * 0.75) continue;
      const a = 0.5 + 0.5 * Math.sin(S.time * 3 + e.bob);
      ctx.fillStyle = `rgba(240,236,220,${0.35 + a * 0.6})`;
      ctx.beginPath(); ctx.arc(e.x - 4, e.y - 22, 1.8, 0, 7); ctx.arc(e.x + 4, e.y - 22, 1.8, 0, 7); ctx.fill();
    }
    for (const t of S.texts) {
      ctx.globalAlpha = Math.min(1, t.t * 2);
      ctx.fillStyle = t.color; ctx.font = '16px VT323, monospace'; ctx.textAlign = 'center';
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
    // curse vignette
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (S.p.curse) {
      const g = ctx.createRadialGradient(cssW / 2, cssH / 2, Math.min(cssW, cssH) * 0.3, cssW / 2, cssH / 2, Math.max(cssW, cssH) * 0.7);
      g.addColorStop(0, 'rgba(120,0,10,0)'); g.addColorStop(1, 'rgba(150,10,20,0.45)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, cssW, cssH);
    }
    if (S.p.inv > 0.4) { ctx.fillStyle = `rgba(200,20,30,${(S.p.inv - 0.4) * 0.6})`; ctx.fillRect(0, 0, cssW, cssH); }
  }

  function drawRoom() {
    ctx.fillStyle = '#2a201c'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,240,220,0.06)'; ctx.lineWidth = 1;
    for (let x = 40; x <= W - 40; x += 60) { ctx.beginPath(); ctx.moveTo(x, 40); ctx.lineTo(x, H - 40); ctx.stroke(); }
    for (let y = 40; y <= H - 40; y += 60) { ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(W - 40, y); ctx.stroke(); }
    ctx.fillStyle = '#060404'; ctx.fillRect(0, 0, W, 40); ctx.fillRect(0, H - 40, W, 40); ctx.fillRect(0, 0, 40, H); ctx.fillRect(W - 40, 0, 40, H);
    ctx.strokeStyle = '#2a2220'; ctx.lineWidth = 3; ctx.strokeRect(40, 40, W - 80, H - 80);
    if (S.stains) for (const s of S.stains) { ctx.fillStyle = 'rgba(110,10,16,0.55)'; ctx.beginPath(); ctx.ellipse(s.x, s.y + 6, s.r, s.r * 0.6, 0, 0, 7); ctx.fill(); }
    // chairs
    ctx.font = '13px VT323, monospace'; ctx.textAlign = 'center';
    for (let id = 1; id <= 15; id++) {
      const c = SEAT_POS(id);
      ctx.fillStyle = '#2b2321'; ctx.fillRect(c.x - 14, c.y - 12, 28, 24);
      ctx.fillStyle = '#3a302d'; ctx.fillRect(c.x - 14, c.y - 18, 28, 7);
      ctx.fillStyle = '#7d7069'; ctx.fillText(String(id), c.x, c.y + 5);
    }
    // TV block
    ctx.fillStyle = '#0d0b0b'; ctx.fillRect(TVB.x, TVB.y, TVB.w, TVB.h);
    ctx.strokeStyle = '#3a302d'; ctx.lineWidth = 2; ctx.strokeRect(TVB.x, TVB.y, TVB.w, TVB.h);
    const screens = [[TVB.x + 10, TVB.y + 10], [TVB.x + 95, TVB.y + 10], [TVB.x + 10, TVB.y + 75], [TVB.x + 95, TVB.y + 75]];
    screens.forEach(([x, y], i) => {
      ctx.fillStyle = `rgba(190,230,200,${0.12 + 0.2 * S.tvFlick})`; ctx.fillRect(x, y, 75, 55);
      ctx.fillStyle = `rgba(220,245,225,${0.25 * S.tvFlick})`;
      for (let l = 0; l < 6; l++) ctx.fillRect(x + 3, y + 4 + Math.random() * 47, 69 * Math.random(), 1.5);
      if (i === Math.floor(S.time / 2) % 4) { ctx.fillStyle = `rgba(229,70,78,${0.8 * S.tvFlick})`; ctx.font = '22px VT323, monospace'; ctx.fillText('5942', x + 37, y + 34); }
    });
  }

  function drawFace(id, x, y, r, mode) {
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.closePath(); ctx.clip();
    const im = faces[id];
    if (im && im.complete && im.naturalWidth) ctx.drawImage(im, im.naturalWidth * 0.18, im.naturalHeight * 0.08, im.naturalWidth * 0.64, im.naturalHeight * 0.64, x - r, y - r, r * 2, r * 2);
    else { ctx.fillStyle = '#ddd5c6'; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
    if (mode === 'glitch') {
      ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x - 4, y - 2, 3, 4.5, 0, 0, 7); ctx.ellipse(x + 4, y - 2, 3, 4.5, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath();
      for (let i = -6; i <= 6; i += 2) { ctx.moveTo(x + i, y + 5); ctx.lineTo(x + i + 1, y + 8); }
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
  }

  function drawFigure(e) {
    const [c1, c2] = CAST[e.id].colors;
    const bob = Math.sin(e.bob) * 1.2;
    let x = e.x, y = e.y + bob;
    const glitch = e.sw && e.glitchT > 0;
    if (e.sw && e.state === 'windup') x += rnd(-2.5, 2.5);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.ellipse(e.x, e.y + 14, 14, 5, 0, 0, 7); ctx.fill();
    const body = (ox, oy, col1, col2, alpha) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = col1;
      ctx.beginPath(); ctx.moveTo(x + ox - 13, y + oy + 14); ctx.lineTo(x + ox - 10, y + oy - 6); ctx.lineTo(x + ox + 10, y + oy - 6); ctx.lineTo(x + ox + 13, y + oy + 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = col2; ctx.fillRect(x + ox - 11, y + oy + 3, 22, 4);
      ctx.globalAlpha = 1;
    };
    if (glitch) { body(-5, 0, '#e5464e', '#e5464e', 0.6); body(5, 0, '#6fd0c8', '#6fd0c8', 0.5); }
    body(0, 0, e.flash > 0 ? '#fff' : c1, c2, 1);
    drawFace(e.id, x + (glitch ? rnd(-3, 3) : 0), y - 16, 11, glitch ? 'glitch' : null);
    ctx.fillStyle = 'rgba(236,230,218,0.75)'; ctx.font = '13px VT323, monospace'; ctx.textAlign = 'center';
    ctx.fillText('#' + e.id, x, y - 31);
    if (e.sw && e.hp < e.maxhp) {
      for (let i = 0; i < e.maxhp; i++) { ctx.fillStyle = i < e.hp ? '#e5464e' : '#3a1214'; ctx.fillRect(x - 9 + i * 7, y + 18, 5, 3); }
    }
  }
  function drawBody(e) {
    ctx.fillStyle = 'rgba(70,8,12,0.9)'; ctx.beginPath(); ctx.ellipse(e.x, e.y + 8, 20, 9, 0, 0, 7); ctx.fill();
    ctx.fillStyle = CAST[e.id].colors[0]; ctx.globalAlpha = 0.55; ctx.fillRect(e.x - 10, e.y + 2, 20, 8); ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(236,230,218,0.35)'; ctx.font = '12px VT323, monospace'; ctx.textAlign = 'center'; ctx.fillText('#' + e.id, e.x, e.y - 4);
  }

  function drawPlayer() {
    const p = S.p;
    if (p.inv > 0 && Math.floor(p.inv * 20) % 2 === 0) return;
    const x = p.x, y = p.y + (p.moving ? Math.sin(p.walk) * 1.5 : 0);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 17, 17, 6, 0, 0, 7); ctx.fill();
    if (p.curse) { ctx.fillStyle = 'rgba(229,70,78,0.18)'; ctx.beginPath(); ctx.arc(x, y, 30 + Math.sin(S.time * 20) * 2, 0, 7); ctx.fill(); }
    // jagged black legs
    ctx.fillStyle = '#0c0a0a';
    ctx.beginPath(); ctx.moveTo(x - 16, y + 4);
    for (let i = 0; i <= 6; i++) { const lx = x - 16 + i * 5.3; ctx.lineTo(lx, y + 20 + (i % 2 ? 0 : 5) + (p.moving ? Math.sin(p.walk + i) * 2 : 0)); }
    ctx.lineTo(x + 16, y + 4); ctx.closePath(); ctx.fill();
    // striped poncho
    ctx.save();
    ctx.beginPath(); ctx.moveTo(x - 17, y + 8); ctx.lineTo(x - 12, y - 10); ctx.lineTo(x + 12, y - 10); ctx.lineTo(x + 17, y + 8); ctx.closePath(); ctx.clip();
    for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#141010' : '#c4262f'; ctx.fillRect(x - 18, y - 10 + i * 3.4, 36, 3.4); }
    ctx.restore();
    ctx.strokeStyle = '#2c8a4a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 10, y - 9); ctx.lineTo(x, y - 1); ctx.lineTo(x + 10, y - 9); ctx.stroke();
    drawFace(11, x, y - 19, 12, null);
    // held shield on the facing side
    if (S.shield.state === 'held') drawShield(x + Math.cos(p.face) * 18, y + Math.sin(p.face) * 14, p.face, 0.75);
    ctx.fillStyle = 'rgba(229,70,78,0.9)'; ctx.font = '13px VT323, monospace'; ctx.textAlign = 'center'; ctx.fillText('5942', x, y - 35);
  }

  function drawShield(x, y, rot, scale) {
    const r = 11 * scale;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.fillStyle = '#b32029'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#3fbf62'; ctx.lineWidth = 2.6 * scale;
    ctx.beginPath(); ctx.moveTo(-r * 0.8, -r * 0.8); ctx.lineTo(r * 0.8, r * 0.8); ctx.moveTo(r * 0.8, -r * 0.8); ctx.lineTo(-r * 0.8, r * 0.8); ctx.moveTo(0, -r); ctx.lineTo(0, r); ctx.stroke();
    ctx.strokeStyle = '#120c0c'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
    ctx.fillStyle = '#120c0c'; ctx.beginPath(); ctx.arc(0, 0, r * 0.25, 0, 7); ctx.fill();
    ctx.restore();
  }

  window.Hunt = { open };
})();
