/* Skinwalker Paradise — screens, the room UI, and the round loop. */
(function () {
  'use strict';
  const { CAST, TYPES, TYPE_ORDER, BROADCAST_OPEN, KILL_TEXT, WHISPERS } = window.SPData;
  const Engine = window.SPEngine;
  const SFX = window.SFX;

  // ---------- helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const img = (id) => `assets/cast/${id}.jpg`;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('sp:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('sp:' + k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } },
  };
  const fmt = (s) => { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

  const settings = { diff: store.get('diff', 'normal'), pace: store.get('pace', '1'), sound: store.get('sound', 'on') };

  // ---------- grain ----------
  (function grain() {
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const x = c.getContext('2d'); const d = x.createImageData(160, 160);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0);
    $('#grain').style.backgroundImage = `url(${c.toDataURL()})`;
  })();

  // ---------- audio unlock ----------
  let audioReady = false;
  document.addEventListener('pointerdown', () => {
    if (!audioReady) { audioReady = SFX.init(); SFX.setEnabled(settings.sound === 'on'); }
  }, { capture: true });

  // ---------- screens ----------
  let currentScreen = 'title';
  function show(name) {
    document.querySelectorAll('.screen').forEach((s) => { s.hidden = s.id !== 'screen-' + name; });
    currentScreen = name;
  }
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => show(b.dataset.go)));

  // ---------- title ----------
  (function buildTitle() {
    const wall = $('#title-wall');
    for (let i = 1; i <= 15; i++) wall.append(h('img', { src: img(i), alt: '' }));
    setInterval(() => {
      if (currentScreen !== 'title') return;
      const imgs = wall.querySelectorAll('img');
      const el = imgs[Math.floor(Math.random() * imgs.length)];
      el.classList.add('twitch');
      setTimeout(() => el.classList.remove('twitch'), 120 + Math.random() * 200);
    }, 1600);
    const sd = $('#set-diff'), sp = $('#set-pace'), ss = $('#set-sound');
    sd.value = settings.diff; sp.value = settings.pace; ss.value = settings.sound;
    sd.addEventListener('change', () => { settings.diff = sd.value; store.set('diff', sd.value); });
    sp.addEventListener('change', () => { settings.pace = sp.value; store.set('pace', sp.value); });
    ss.addEventListener('change', () => { settings.sound = ss.value; store.set('sound', ss.value); SFX.setEnabled(ss.value === 'on'); });
    $('#btn-play').addEventListener('click', () => { buildSelect(); show('select'); });
    $('#btn-canon').addEventListener('click', () => runGame('canon', 1));
    $('#btn-hunt').addEventListener('click', () => openHunt({ mode: 'endless' }));
    $('#btn-files').addEventListener('click', () => { buildFiles(); show('files'); });
    $('#btn-howto').addEventListener('click', () => { buildHowto(); show('howto'); });
  })();

  // ---------- face select ----------
  let chosenFace = null;
  function buildSelect() {
    const grid = $('#select-grid'); grid.innerHTML = '';
    chosenFace = null; $('#btn-select-go').disabled = true; $('#select-info').textContent = 'Tap a face.';
    for (let i = 1; i <= 15; i++) {
      const b = h('button', { class: 'face', 'aria-pressed': 'false', 'aria-label': `Seat ${i}, ${CAST[i].nick}` },
        h('img', { src: img(i), alt: '' }), h('span', { class: 'num', text: i }));
      b.addEventListener('click', () => {
        grid.querySelectorAll('.face').forEach((f) => f.setAttribute('aria-pressed', 'false'));
        b.setAttribute('aria-pressed', 'true'); chosenFace = i; $('#btn-select-go').disabled = false;
        $('#select-info').innerHTML = '';
        $('#select-info').append(h('b', { text: `#${i} · ${CAST[i].nick}. ` }), CAST[i].look);
        SFX.blip();
      });
      grid.append(b);
    }
  }
  $('#btn-select-go').addEventListener('click', () => { if (chosenFace) runGame('random', chosenFace); });

  // ---------- case files ----------
  function buildFiles() {
    const body = $('#files-body'); body.innerHTML = '';
    body.append(h('section', { class: 'rw-file' },
      h('img', { src: 'assets/red-walker.jpg', alt: 'The Red Walker, drawn in red and black pen' }),
      h('div', null,
        h('h3', { text: 'The Red Walker' }),
        h('dl', null,
          h('dt', { text: 'ID' }), h('dd', { text: '5942' }),
          h('dt', { text: 'Seat' }), h('dd', { text: '#11' }),
          h('dt', { text: 'Ability' }), h('dd', null, h('b', { text: "Doom's Curse. " }), 'Strength and speed beyond anything in the room. Each time it is used, it takes a piece of skin.'),
          h('dt', { text: 'Item' }), h('dd', null, h('b', { text: 'Shield of Doom. ' }), 'Red and green, edged like a blade. Thrown, it comes back.'),
          h('dt', { text: 'Record' }), h('dd', { text: 'After the notebook game ended, he killed #3 and #8 (IDs 5940 and 5941). One was shot. One was sliced by the shield.' }),
        ),
        h('div', { class: 'rw-items' },
          h('figure', null, h('img', { src: 'assets/shield-of-doom.jpg', alt: 'Shield of Doom' }), h('figcaption', { text: 'Signature item: Shield of Doom' })),
          h('figure', null, h('img', { src: 'assets/old-design.jpg', alt: 'Old design with hollow eyes and teeth' }), h('figcaption', { text: 'Old design' })),
        ),
      ),
    ));
    body.append(h('h3', { class: 'sheet-label', text: 'THREATS' }));
    const g = h('div', { class: 'files-grid' });
    for (const t of TYPE_ORDER) {
      const T = TYPES[t];
      g.append(h('article', { class: 'file-card' },
        h('h3', { text: T.name }), h('p', { class: 'motto', text: T.motto }),
        h('p', { text: T.how }), h('p', null, h('b', { text: 'Tell: ' }), T.tell), h('p', null, h('b', { text: 'Red herring: ' }), T.herring)));
    }
    body.append(g);
    body.append(h('h3', { class: 'sheet-label', text: 'THE FIFTEEN' }));
    const cl = h('div', { class: 'cast-list' });
    for (let i = 1; i <= 15; i++) cl.append(h('div', { class: 'cast-item' }, h('img', { src: img(i), alt: '' }), h('div', null, h('b', { text: `#${i} ${CAST[i].nick}` }), CAST[i].look)));
    body.append(cl);
  }

  function buildHowto() {
    $('#howto-body').innerHTML = `
<p>You are one of fifteen people sealed in <b>Paradise</b>, a room with big TV screens in the middle. Four of the others are <b>skinwalkers</b> wearing borrowed faces, one of each type. Find all four and vote them out. If the humans ever drop below the number of skinwalkers left, the room belongs to them.</p>
<h3>A round</h3>
<ol>
<li><b>Day (10 minutes on the clock).</b> The room talks. Read it. Every action you take uses up time.</li>
<li><b>Vote.</b> Everyone picks one face or skips. The most votes leaves, and the TV shows what they really were. A tie means nobody leaves.</li>
<li><b>Lights out.</b> You are blind and deaf. The skinwalkers talk freely and take one person. Good skinwalkers get two of you per round: one by your own vote, one in the dark.</li>
</ol>
<h3>Your moves</h3>
<p>Tap any face to open their file: how often they talk, who they accused, who they defended, how they voted. From there you can:</p>
<ul>
<li><b>Accuse</b> them and give a reason. A reason that matches what they actually did (too quiet, repeats others, defends everyone, gives orders, fits the clue, voted out a human) convinces people. A wrong reason makes you look desperate.</li>
<li><b>Defend</b> someone you trust.</li>
<li><b>Question</b> them. Skinwalkers often answer in character.</li>
<li><b>Mark</b> them in your notebook as suspect or trusted. Only you see marks.</li>
</ul>
<p>Accusing skinwalkers makes you a target in the dark. Every correct call raises your credibility; every human you send away lowers it.</p>
<h3>Clues on the screens</h3>
<p>Every time a human dies, the TV gives a clue about one skinwalker. Each type's clues get sharper: first a phrase, then how it behaves, then which row it sits in, then who it sits beside, then whether its number is odd or even. Rows follow the grid: 1 to 5, 6 to 10, 11 to 15.</p>
<h3>The four</h3>
<p><b>The Observer</b> barely speaks and sounds calm. <b>The Mimic</b> repeats lines you already heard. <b>The Fake Friend</b> defends whoever is accused and calls you friend. <b>The Group Maker</b> gives orders and sends you after humans. Some humans are shy, agreeable, kind or bossy too, so look for the pattern, not one line.</p>
<h3>Modes</h3>
<p><b>Enter Paradise</b> picks four random skinwalkers. <b>Case 5942</b> replays the notebook game: you are #1, and the four are the ones from the notebook. <b>Nightmare</b> gives fewer clues, smarter skinwalkers, and they come for you sooner.</p>
<h3>The Red Walker</h3>
<p>If the skinwalkers win, something wakes up. You play the Red Walker, ID 5942, and hunt the borrowed faces in the dark. Everyone looks human in the light; skinwalkers flicker and their eyes shine in the dark. Do not hit the real humans.</p>
<ul>
<li>Move: <kbd>WASD</kbd> or arrows, or the left stick on a phone.</li>
<li>Throw the Shield of Doom: click or <kbd>J</kbd>, or THROW. It comes back.</li>
<li>Doom's Curse: hold <kbd>Space</kbd>, <kbd>Shift</kbd> or <kbd>K</kbd>, or CURSE. Faster and stronger, but it eats your skin. Killing a skinwalker gives skin back.</li>
</ul>`;
  }

  // ---------- game state ----------
  const G = { eng: null, run: 0, phase: 'idle', paused: false, sheetOpen: false, marks: {}, spectate: false, callVote: false, mode: 'random', you: 1 };
  const pace = () => +settings.pace * (G.spectate ? 0.35 : 1);

  // ---------- seats ----------
  function buildSeats(container, opts = {}) {
    container.innerHTML = '';
    for (let i = 1; i <= 15; i++) {
      const b = h('button', { class: 'seat', 'data-id': i, 'aria-label': `Seat ${i}` },
        h('img', { src: img(i), alt: '' }), h('span', { class: 'num', text: i }));
      if (opts.onClick) b.addEventListener('click', () => opts.onClick(i));
      container.append(b);
    }
  }
  function updateSeats(container = $('#seats'), revealAll = false) {
    const eng = G.eng; if (!eng) return;
    container.querySelectorAll('.seat').forEach((b) => {
      const id = +b.dataset.id; const p = eng.P(id);
      b.classList.toggle('you', p.you);
      b.classList.toggle('dead', !p.alive);
      b.classList.toggle('revealed-sw', p.sw && (!p.alive || revealAll));
      b.classList.toggle('mark-sus', G.marks[id] === 'sus' && p.alive);
      b.classList.toggle('mark-safe', G.marks[id] === 'safe' && p.alive);
      b.querySelectorAll('.tag,.role').forEach((x) => x.remove());
      if (p.you) b.append(h('span', { class: 'tag', text: 'YOU' }));
      if (!p.alive || revealAll) {
        if (p.sw) b.append(h('span', { class: 'role', text: TYPES[p.type].short.toUpperCase() }));
        else if (!p.alive) b.append(h('span', { class: 'role human', text: 'HUMAN' }));
      }
      b.setAttribute('aria-label', `Seat ${id}, ${CAST[id].nick}${p.you ? ', you' : ''}${!p.alive ? ', dead' : ''}`);
    });
  }
  function flashSpeaker(id) {
    const b = $(`#seats .seat[data-id="${id}"]`); if (!b) return;
    b.classList.add('speaking');
    clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('speaking'), 1300);
  }

  // ---------- chat & tv ----------
  const chat = $('#chat');
  function scrollChat() {
    const near = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 160;
    if (near) chat.scrollTop = chat.scrollHeight;
  }
  function addSys(text, cls = '') { chat.append(h('div', { class: 'sysmsg ' + cls, text })); scrollChat(); }
  function addMsg(e) {
    if (!e.speaker) { addSys(e.text); return; }
    const p = G.eng.P(e.speaker);
    const el = h('div', { class: `msg ${p.you ? 'you' : ''} ${e.kind === 'answer' ? 'answer' : ''} ${G.spectate ? 'ghost' : ''}` },
      h('button', { class: 'av', 'aria-label': `Open file on #${p.id}`, onclick: () => openDossier(p.id) }, h('img', { src: img(p.id), alt: '' })),
      h('div', null,
        h('div', { class: 'who' }, h('b', { text: `#${p.id}` }), ' ', p.you ? 'you' : CAST[p.id].nick),
        h('p', { class: 'txt', text: e.text })));
    chat.append(el); scrollChat();
    flashSpeaker(p.id);
  }
  let tvTimer = null;
  function tv(text, flash = true) {
    const el = $('#tv-text');
    clearInterval(tvTimer);
    el.textContent = '';
    let i = 0;
    tvTimer = setInterval(() => { el.textContent = text.slice(0, ++i); if (i >= text.length) clearInterval(tvTimer); }, 22);
    if (flash) { const t = $('#tv'); t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash'); }
  }

  // ---------- hud & actions ----------
  function renderHud() {
    const eng = G.eng; if (!eng) return;
    const ph = { day: 'DAY', vote: 'VOTE', night: 'DARK', idle: '' }[G.phase] || '';
    $('#hud-round').textContent = `ROUND ${eng.round}${ph ? ' · ' + ph : ''}`;
    const left = eng.dayTimeLeft();
    const c = $('#hud-clock');
    c.textContent = G.phase === 'day' ? `LIGHTS OUT ${fmt(left)}` : '';
    c.classList.toggle('low', G.phase === 'day' && left <= 120);
    $('#hud-count').textContent = `${eng.alive().length} alive`;
  }
  function renderActions() {
    const a = $('#actions'); a.innerHTML = '';
    const eng = G.eng;
    if (G.spectate || (eng && !eng.youAlive())) {
      a.append(h('span', { class: 'hint', text: 'You are dead. The room goes on without you.' }),
        h('button', { class: 'act', text: 'Skip to the end', onclick: () => skipToEnd() }));
      return;
    }
    if (G.phase === 'day') {
      a.append(h('span', { class: 'hint', text: 'Tap a face to accuse, defend or question them.' }),
        h('button', { class: 'act', text: 'Clues', onclick: openClues }),
        h('button', { class: 'act red', text: 'Call the vote', onclick: () => { G.callVote = true; } }));
    } else if (G.phase === 'vote') a.append(h('span', { class: 'hint', text: 'The room is voting.' }));
    else if (G.phase === 'night') a.append(h('span', { class: 'hint', text: '...' }));
    else a.append(h('span', { class: 'hint', text: 'Listen to the screens.' }));
  }

  // ---------- sheet ----------
  let sheetResolve = null;
  function openSheet(build, { modal = false } = {}) {
    const s = $('#sheet'); s.innerHTML = '';
    build(s);
    $('#sheet-wrap').hidden = false; G.sheetOpen = true;
    $('#sheet-scrim').onclick = modal ? null : () => closeSheet();
    const f = s.querySelector('button'); if (f) f.focus({ preventScroll: true });
  }
  function closeSheet(val) {
    $('#sheet-wrap').hidden = true; G.sheetOpen = false;
    document.querySelectorAll('#seats .seat.selected').forEach((b) => b.classList.remove('selected'));
    if (sheetResolve) { const r = sheetResolve; sheetResolve = null; r(val); }
  }
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && G.sheetOpen && !sheetResolve) closeSheet(); });

  function listOf(items) { return items.length ? items.map((x) => `#${x.t} (R${x.round})`).join(', ') : 'nobody'; }

  function openDossier(id) {
    const eng = G.eng; if (!eng) return;
    const p = eng.P(id);
    openSheet((s) => {
      const status = p.you ? 'This is you.' : !p.alive ? `${p.death.cause === 'vote' ? 'Voted out' : 'Taken in the dark'} in round ${p.death.round}. ${p.sw ? 'It was ' + TYPES[p.type].name + '.' : 'Human.'}` : 'Alive.';
      s.append(h('div', { class: 'dossier-top' },
        h('img', { src: img(id), alt: '' }),
        h('div', null, h('h3', { text: `#${id} · ${CAST[id].nick}` }), h('p', { class: 'sub', text: CAST[id].look }), h('p', { class: 'sub', text: status }))));
      const votes = Object.entries(p.votes).map(([r, t]) => `R${r} → ${t ? '#' + t : 'skip'}`).join(', ') || 'none yet';
      s.append(h('dl', { class: 'stats' },
        h('dt', { text: 'LINES' }), h('dd', { text: `${p.lines}` }),
        h('dt', { text: 'ACCUSED' }), h('dd', { text: listOf(p.accuses) }),
        h('dt', { text: 'DEFENDED' }), h('dd', { text: listOf(p.defends) }),
        h('dt', { text: 'ORDERS' }), h('dd', { text: p.calls.length ? listOf(p.calls) : 'none' }),
        h('dt', { text: 'VOTES' }), h('dd', { text: votes })));
      const said = eng.log.filter((e) => e.speaker === id).slice(-3);
      if (said.length) {
        s.append(h('div', { class: 'sheet-label', text: 'LAST WORDS HEARD' }));
        s.append(h('div', { class: 'quotes' }, said.map((e) => h('q', { text: e.text }))));
      }
      if (!p.you && p.alive) {
        s.append(h('div', { class: 'sheet-label', text: 'YOUR NOTEBOOK' }));
        const mk = (val, label) => h('button', { class: 'act', 'aria-pressed': String((G.marks[id] || '') === val), text: label, onclick: () => { G.marks[id] = val; updateSeats(); openDossier(id); } });
        s.append(h('div', { class: 'sheet-row mark-row' }, mk('sus', 'Suspect'), mk('safe', 'Trust'), mk('', 'No mark')));
      }
      const canAct = G.phase === 'day' && eng.youAlive() && p.alive && !p.you && !G.spectate;
      const row = h('div', { class: 'sheet-row' });
      if (canAct) {
        row.append(
          h('button', { class: 'act red', text: 'Accuse', onclick: () => openAccuse(id) }),
          h('button', { class: 'act', text: 'Defend', onclick: () => act(() => eng.playerDefend(id)) }),
          h('button', { class: 'act', text: 'Question', onclick: () => act(() => eng.playerQuestion(id)) }));
      }
      row.append(h('button', { class: 'act', text: 'Close', onclick: () => closeSheet() }));
      s.append(row);
      if (canAct) s.append(h('p', { class: 'sub', text: `Each action takes about 40 seconds of the ${fmt(eng.dayTimeLeft())} left.` }));
    });
    document.querySelectorAll('#seats .seat').forEach((b) => b.classList.toggle('selected', +b.dataset.id === id));
  }
  const REASONS = [
    ['quiet', 'Too quiet', 'They have barely spoken.'],
    ['repeats', 'Repeats others', 'Their words are someone else\'s.'],
    ['defends', 'Defends everyone', 'They jump in whenever anyone is accused.'],
    ['orders', 'Gives orders', 'They keep telling the room who to vote for.'],
    ['screen', 'Fits the clue', 'A row, seat or number on the screen points at them.'],
    ['votes', 'Voted out a human', 'Their vote helped send a human away.'],
    ['gut', 'Gut feeling', 'No proof. Weak, but sometimes right.'],
  ];
  function openAccuse(id) {
    openSheet((s) => {
      s.append(h('h3', { text: `Accuse #${id}` }), h('p', { class: 'sub', text: 'Pick your reason. A reason that matches what they really did is far more convincing.' }));
      const list = h('div', { class: 'reason-list' });
      for (const [k, title, desc] of REASONS) list.append(h('button', { class: 'reason', onclick: () => act(() => G.eng.playerAccuse(id, k)) }, h('b', { text: title }), h('span', { text: desc })));
      s.append(list, h('div', { class: 'sheet-row' }, h('button', { class: 'act', text: 'Back', onclick: () => openDossier(id) })));
    });
  }
  function act(fn) {
    if (G.phase !== 'day') { closeSheet(); return; }
    const out = fn();
    closeSheet();
    document.querySelectorAll('#seats .seat.selected').forEach((b) => b.classList.remove('selected'));
    out.forEach((e, i) => setTimeout(() => { addMsg(e); if (i === 0) SFX.you(); }, i * 900));
    renderHud();
  }

  function openClues() {
    const eng = G.eng; if (!eng) return;
    openSheet((s) => {
      s.append(h('h3', { text: 'Threats' }));
      const th = h('div', { class: 'threats' });
      for (const t of TYPE_ORDER) {
        const p = eng.swOfType(t);
        const gone = p && !p.alive;
        th.append(h('div', { class: 'threat' + (gone ? ' gone' : '') }, h('b', { text: TYPES[t].name }), h('p', { text: gone ? `It was #${p.id}.` : TYPES[t].tell })));
      }
      s.append(th);
      s.append(h('div', { class: 'sheet-label', text: 'SIGNALS FROM THE SCREENS' }));
      const cl = h('div', { class: 'clue-list' });
      if (!eng.clues.length) cl.append(h('p', { class: 'sub', text: 'Nothing yet.' }));
      eng.clues.slice().reverse().forEach((c) => cl.append(h('div', { class: 'clue-item' }, h('small', { text: `ROUND ${c.round} · ${TYPES[c.type].name.toUpperCase()}` }), c.text)));
      s.append(cl, h('p', { class: 'sub', text: 'Rows: 1 to 5, 6 to 10, 11 to 15.' }));
      s.append(h('div', { class: 'sheet-row' }, h('button', { class: 'act', text: 'Close', onclick: () => closeSheet() })));
    });
  }
  $('#btn-clues').addEventListener('click', openClues);
  $('#btn-pause').addEventListener('click', () => {
    G.paused = !G.paused;
    $('#btn-pause').textContent = G.paused ? 'Resume' : 'Pause';
    if (G.paused) addSys('PAUSED', 'dim');
  });
  $('#btn-quit').addEventListener('click', () => {
    openSheet((s) => {
      s.append(h('h3', { text: 'Leave Paradise?' }), h('p', { class: 'sub', text: 'This game will be lost.' }),
        h('div', { class: 'sheet-row' },
          h('button', { class: 'act red', text: 'Leave', onclick: () => { closeSheet(); quitGame(); } }),
          h('button', { class: 'act', text: 'Stay', onclick: () => closeSheet() })));
    });
  });
  function quitGame() {
    G.run++; G.eng = null; G.phase = 'idle';
    SFX.drone(false); SFX.heartbeat(false);
    ['#ov-dark', '#ov-reveal', '#ov-end'].forEach((s) => { $(s).hidden = true; });
    show('title');
  }

  // ---------- vote sheet ----------
  function askVote() {
    return new Promise((resolve) => {
      const eng = G.eng;
      openSheet((s) => {
        s.append(h('h3', { text: 'Who leaves Paradise?' }), h('p', { class: 'sub', text: 'The most votes leaves. A tie means nobody does.' }));
        const g = h('div', { class: 'vote-grid' });
        for (let i = 1; i <= 15; i++) {
          const p = eng.P(i);
          const b = h('button', { class: 'seat' + (G.marks[i] === 'sus' ? ' mark-sus' : '') + (G.marks[i] === 'safe' ? ' mark-safe' : ''), disabled: !p.alive || p.you, 'aria-label': `Vote seat ${i}` },
            h('img', { src: img(i), alt: '' }), h('span', { class: 'num', text: i }));
          b.addEventListener('click', () => closeSheet(i));
          g.append(b);
        }
        s.append(g, h('div', { class: 'sheet-row' }, h('button', { class: 'act', text: 'Skip vote', onclick: () => closeSheet(null) })));
      }, { modal: true });
      sheetResolve = resolve;
    });
  }

  // ---------- reveal ----------
  function revealPanel(death, cause) {
    return new Promise(async (resolve) => {
      const run = G.run;
      const p = G.eng.P(death.id);
      const ov = $('#ov-reveal'), r = $('#reveal');
      r.className = 'reveal'; r.innerHTML = '';
      const first = cause === 'vote' ? `#${p.id} HAS BEEN VOTED OUT.` : G.eng.pick(KILL_TEXT).replace('{v}', p.id);
      r.append(h('div', { class: 'rv-pic' }, h('img', { src: img(p.id), alt: '' })), h('p', { class: 'rv-line', text: first }));
      ov.hidden = false;
      await wait(1700 * Math.min(1, pace() + 0.3));
      if (run !== G.run) return resolve();
      const big = p.sw ? TYPES[p.type].name.toUpperCase() : 'HUMAN';
      r.append(h('p', { class: 'rv-line', text: p.sw ? 'IT WAS' : (p.you ? 'YOU WERE' : 'THEY WERE') }), h('p', { class: 'rv-big', text: big }));
      r.classList.add(p.sw ? 'sw' : 'human');
      if (p.sw) SFX.sting(); else SFX.human();
      if (death.clue) {
        await wait(1100 * Math.min(1, pace() + 0.3));
        if (run !== G.run) return resolve();
        SFX.static(0.4, 0.15);
        r.append(h('p', { class: 'rv-clue' }, h('small', { text: 'NEW SIGNAL' }), death.clue.text));
      }
      const done = () => { ov.hidden = true; resolve(); };
      if (G.spectate) { await wait(2200); done(); return; }
      const b = h('button', { class: 'btn btn-main', text: 'Continue', onclick: done });
      r.append(b); b.focus({ preventScroll: true });
    });
  }

  async function handleDeath(death, cause) {
    const run = G.run;
    updateSeats();
    await revealPanel(death, cause);
    if (run !== G.run) return;
    const p = G.eng.P(death.id);
    addSys(`#${p.id} ${cause === 'vote' ? 'WAS VOTED OUT' : 'WAS TAKEN'} · ${p.sw ? TYPES[p.type].name.toUpperCase() : 'HUMAN'}`, p.sw ? 'red' : '');
    updateSeats();
    if (death.clue) { tv(death.clue.text); addSys('SIGNAL: ' + death.clue.text); }
    renderHud();
    if (p.you && !G.spectate) await youDied();
  }

  function youDied() {
    return new Promise((resolve) => {
      openSheet((s) => {
        s.append(h('h3', { text: 'You are gone.' }),
          h('p', { class: 'sub', text: 'Your chair is empty. The room keeps talking without you.' }),
          h('div', { class: 'sheet-row' },
            h('button', { class: 'act pale', text: 'Watch the rest', onclick: () => { G.spectate = true; closeSheet(); renderActions(); resolve(); } }),
            h('button', { class: 'act', text: 'Skip to the end', onclick: () => { G.spectate = true; closeSheet(); resolve(); skipToEnd(); } })));
      }, { modal: true });
    });
  }

  function skipToEnd() {
    const eng = G.eng; if (!eng) return;
    G.run++;
    let guard = 0;
    while (!eng.over && guard++ < 30) {
      while (eng.nextLine());
      eng.runVote(null);
      if (eng.over) break;
      eng.runNight();
      if (eng.over) break;
      eng.nextRound();
    }
    $('#ov-dark').hidden = true; $('#ov-reveal').hidden = true;
    SFX.heartbeat(false);
    showEnd();
  }

  // ---------- night ----------
  function garble(t) {
    return t.split('').map((ch) => (ch !== ' ' && Math.random() < 0.3 ? '▒' : ch)).join('');
  }
  async function night(run) {
    G.phase = 'night'; renderHud(); renderActions();
    addSys('LIGHTS OUT', 'red');
    SFX.lightsOut(); SFX.drone(false);
    const ov = $('#ov-dark'); ov.hidden = false;
    const wh = $('#dark-whispers'); wh.innerHTML = '';
    SFX.heartbeat(true);
    const res = G.eng.runNight();
    const total = G.spectate ? 2200 : 5200;
    const n = G.spectate ? 2 : 5;
    for (let i = 0; i < n; i++) {
      if (run !== G.run) return;
      const w = h('div', { class: 'whisper', text: garble(G.eng.pick(WHISPERS)) });
      w.style.left = (8 + Math.random() * 50) + '%'; w.style.top = (12 + Math.random() * 60) + '%';
      wh.append(w);
      await wait(total / n);
    }
    if (run !== G.run) return;
    SFX.heartbeat(false); SFX.lightsOn(); SFX.drone(true);
    ov.hidden = true;
    if (res) await handleDeath(res.death, 'night');
  }

  // ---------- day ----------
  async function day(run) {
    G.phase = 'day'; G.callVote = false; renderHud(); renderActions();
    const eng = G.eng;
    let lastMorning = eng.round > 1;
    while (true) {
      if (run !== G.run) return;
      if (G.paused || G.sheetOpen) { await wait(150); continue; }
      if (lastMorning) {
        lastMorning = false;
        const sp = eng.pick(eng.alive().filter((p) => !p.you));
        if (sp) addMsg(eng.say(sp.id, eng.pick(window.SPData.LINES.morning)));
        await wait(1200 * pace());
        continue;
      }
      const e = eng.nextLine();
      if (!e) break;
      addMsg(e); SFX.tick(); renderHud();
      await wait((1500 + e.text.length * 22) * pace());
      if (G.callVote) break;
    }
    eng.endDay();
  }

  async function vote(run) {
    const eng = G.eng;
    G.phase = 'vote'; renderHud(); renderActions();
    tv('TIME. THE ROOM MUST VOTE.');
    addSys('TIME. THE ROOM MUST VOTE.');
    SFX.static(0.4, 0.12);
    let choice = null;
    if (eng.youAlive() && !G.spectate) choice = await askVote();
    if (run !== G.run) return;
    const res = eng.runVote(choice);
    const box = h('div', { class: 'sysmsg dim', text: 'VOTES: ' });
    chat.append(box); scrollChat();
    for (const v of res.votes) {
      if (run !== G.run) return;
      box.append(h('span', { class: 'vote-chip', text: `#${v.voter}→${v.target ? '#' + v.target : 'skip'}  ` }));
      SFX.vote(); scrollChat();
      await wait(230 * pace());
    }
    const sorted = Object.entries(res.tally).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `#${k}: ${n}`).join('   ');
    tv(sorted ? `TALLY  ${sorted}` : 'NO VOTES.');
    await wait(900 * pace());
    if (res.eliminated) await handleDeath(res.death, 'vote');
    else { addSys(res.tie ? 'A TIE. NOBODY LEAVES.' : 'NOT ENOUGH VOTES. NOBODY LEAVES.', 'dim'); tv(res.tie ? 'A TIE. NOBODY LEAVES.' : 'NOBODY LEAVES.'); await wait(1200 * pace()); }
  }

  // ---------- main loop ----------
  async function runGame(mode, you) {
    G.run++; const run = G.run;
    G.mode = mode; G.you = you; G.marks = {}; G.spectate = false; G.paused = false; G.callVote = false; G.phase = 'idle';
    $('#btn-pause').textContent = 'Pause';
    G.eng = new Engine({ mode, diff: settings.diff, youSeat: you });
    chat.innerHTML = '';
    buildSeats($('#seats'), { onClick: openDossier });
    updateSeats(); renderHud(); renderActions();
    show('game');
    SFX.drone(true);
    addSys(mode === 'canon' ? 'CASE 5942 · YOU ARE #1' : `YOU ARE #${you} · ${CAST[you].nick.toUpperCase()}`, 'dim');
    for (const line of BROADCAST_OPEN) {
      if (run !== G.run) return;
      tv(line); addSys(line);
      await wait(1700 * Math.max(0.6, +settings.pace));
    }
    const [c] = G.eng.start();
    tv(c.text); addSys('SIGNAL: ' + c.text); SFX.static(0.5, 0.15);
    await wait(1600 * +settings.pace);
    while (!G.eng.over) {
      if (run !== G.run) return;
      await day(run); if (run !== G.run) return;
      await vote(run); if (run !== G.run) return;
      if (G.eng.over) break;
      await night(run); if (run !== G.run) return;
      if (G.eng.over) break;
      G.eng.nextRound();
      addSys(`ROUND ${G.eng.round}`, 'dim');
      tv(`ROUND ${G.eng.round}. ${G.eng.alive().length} FACES LEFT.`);
    }
    if (run !== G.run) return;
    showEnd();
  }

  function showEnd() {
    const eng = G.eng;
    G.phase = 'idle';
    SFX.drone(false); SFX.heartbeat(false);
    const win = eng.over === 'humans';
    const st = store.get('stats', { w: 0, l: 0 }); if (win) st.w++; else st.l++; store.set('stats', st);
    const humans = eng.humansAlive();
    const sws = eng.swAlive();
    const ov = $('#ov-end'), e = $('#end');
    e.className = 'end ' + (win ? 'win' : 'lose'); e.innerHTML = '';
    e.append(h('h2', { text: win ? 'Paradise is quiet' : 'The room is full of borrowed faces' }));
    e.append(h('p', { text: win ? `All four skinwalkers are on the floor. ${humans.length} human${humans.length === 1 ? '' : 's'} walked out after ${eng.round} round${eng.round === 1 ? '' : 's'}.` : `${sws.length} skinwalker${sws.length === 1 ? '' : 's'} outnumber the ${humans.length} human${humans.length === 1 ? '' : 's'} left. The screens go black.` }));
    const you = eng.P(eng.you);
    e.append(h('p', { text: you.alive ? 'You made it to the end with your own face.' : `You ${you.death.cause === 'vote' ? 'were voted out' : 'were taken in the dark'} in round ${you.death.round}.` }));
    const grid = h('div', { class: 'seats' }); e.append(grid);
    buildSeats(grid, {}); updateSeats(grid, true);
    grid.querySelectorAll('.seat').forEach((b) => { const p = eng.P(+b.dataset.id); if (p.sw) b.querySelector('img').style.filter = 'none'; });
    if (!win) {
      let ep;
      const gm = eng.swOfType('groupmaker');
      if (G.mode === 'canon' && gm && gm.alive && gm.id === 11) {
        const others = sws.filter((p) => p.id !== 11).map((p) => '#' + p.id);
        const list = others.length > 1 ? others.slice(0, -1).join(', ') + ' and ' + others[others.length - 1] : others.join('');
        ep = `After the game ended, #11 turned on his own kind${list ? ' and went for ' + list : ''}. His name is the Red Walker. ID 5942.`;
      } else ep = 'Somewhere past the screens, something red is walking. It does not like borrowed faces either.';
      e.append(h('p', { class: 'epilogue', text: ep }));
    } else {
      e.append(h('p', { class: 'epilogue', text: 'Paradise is quiet. But ID 5942 is still awake, and other rooms are not.' }));
    }
    const btns = h('div', { class: 'btns' });
    if (!win && sws.length) {
      btns.append(h('button', { class: 'btn btn-red', text: 'Become the Red Walker', onclick: () => { ov.hidden = true; openHunt({ mode: 'epilogue', sws: sws.map((p) => ({ id: p.id, type: p.type })), humans: humans.map((p) => p.id) }); } }));
    } else {
      btns.append(h('button', { class: 'btn btn-red', text: 'Night hunt', onclick: () => { ov.hidden = true; openHunt({ mode: 'endless' }); } }));
    }
    btns.append(
      h('button', { class: 'btn btn-main', text: 'Play again', onclick: () => { ov.hidden = true; if (G.mode === 'canon') runGame('canon', 1); else { buildSelect(); show('select'); } } }),
      h('button', { class: 'btn btn-ghost', text: 'Menu', onclick: () => { ov.hidden = true; show('title'); } }));
    e.append(btns);
    e.append(h('p', { class: 'sub', text: `Record: ${st.w} won, ${st.l} lost.` }));
    ov.hidden = false;
    e.scrollTop = 0;
  }

  // ---------- hunt ----------
  function openHunt(opts) {
    G.run++;
    SFX.drone(false); SFX.heartbeat(false);
    show('hunt');
    window.Hunt.open(opts, () => show('title'));
  }

  // ---------- expose for debugging ----------
  window.SP = { G, runGame, openHunt, show, skipToEnd };
})();
