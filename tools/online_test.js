// Online test: four people, one room, real sockets. Also checks nobody can see secrets.
// Needs: npm i miniflare@4 esbuild ws   then: node tools/online_test.js
const { Miniflare } = require('miniflare'), esbuild = require('esbuild'), WebSocket = require('ws'), path = require('path'), assert = require('assert');
(async () => {
  const root = path.join(__dirname, '..'), out = await esbuild.build({ entryPoints: [root + '/server/worker.js'], bundle: true, format: 'esm', write: false });
  const mf = new Miniflare({ modules: true, script: out.outputFiles[0].text, compatibilityDate: '2025-06-01', durableObjects: { ROOMS: { className: 'Room', useSQLite: true } }, serviceBindings: { ASSETS: () => new Response('x') } });
  const url = await mf.ready, code = await (await fetch(new URL('/api/new', url), { method: 'POST' })).text(); assert.match(code, /^[A-Z]{4}$/);
  let leaks = 0, checks = 0; const seen = new Set();
  const mk = (n, pid = String(n).repeat(32)) => new Promise((res) => {
    const c = { n, pid, v: null, errs: [], log: [] }; c.ws = new WebSocket(`ws://${url.host}/api/room/${code}`); c.send = (o) => c.ws.send(JSON.stringify(o));
    c.ws.on('open', () => c.send({ hello: pid, name: 'P' + n }));
    c.ws.on('message', (m) => { const raw = m.toString(), d = JSON.parse(raw); if (d.err) { c.errs.push(d.err); res(c); return; } const v = c.v = d.v; c.log.push(...v.log); seen.add(v.phase); checks++;
      if (raw.includes(pid)) leaks++; if (v.me && v.me.alive && v.phase !== 'end') { for (const p of v.players) if (p.alive && p.role && p.seat !== v.me.seat && !(v.me.sw && p.role !== 'human')) leaks++; for (const e of v.log) { if (e.by && e.by !== v.me.seat) leaks++; if (e.w && e.w !== v.me.seat && !(e.w === 'sw' && v.me.sw)) leaks++; } if (!v.me.sw && (v.me.picks || v.me.hunter)) leaks++; } res(c); });
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), P = []; for (const n of [1, 2, 3, 4]) P.push(await mk(n));
  P[1].send({ do: 'set', k: 'total', v: 6 }); await sleep(100); assert.equal(P[0].v.set.total, 9, 'only the host changes settings');
  P[0].send({ do: 'set', k: 'total', v: 6 }); P[2].send({ do: 'sit', t: P[0].v.seat }); await sleep(100); assert.equal(P[0].v.set.total, 6); assert.equal(new Set(P[0].v.people.map((x) => x.seat)).size, 4);
  P[1].send({ do: 'start' }); await sleep(100); assert.equal(P[0].v.phase, 'lobby'); P[0].send({ do: 'start' }); await sleep(200); assert.equal(P[0].v.phase, 'role'); assert.equal(P[0].v.players.length, 6);
  const late = await mk(5); assert.match(late.errs[0], /already started/);
  const t0 = Date.now(); let back = false, last = '';
  while (P[0].v.phase !== 'end' && Date.now() - t0 < 230000) {
    for (const c of P) { const v = c.v, m = v.me; if (!m) continue; if (v.phase === 'role' || v.phase === 'day') { if (v.phase === 'day' && !m.said) c.send({ do: 'chat', x: 'I am ' + c.n }); if (!m.ready) c.send({ do: 'ready' }); } else if (m.alive && v.phase === 'vote' && m.vote === undefined) { const o = v.players.filter((p) => p.alive && p.seat !== m.seat); c.send({ do: 'vote', t: o[0].seat }); } else if (m.alive && v.phase === 'night' && m.pick === undefined) { const o = v.players.filter((p) => p.alive && p.seat !== m.seat && p.role === undefined); if (m.sw) c.send({ do: 'kill', t: o[0].seat }); else c.send({ do: 'torch', t: o[0].seat }); } }
    if (P[0].v.phase === 'night' && !back) { back = true; const seat = P[3].v.seat; P[3].ws.close(); await sleep(400); P[3] = await mk(4); assert.equal(P[3].v.seat, seat, 'same chair after reconnect'); }
    await sleep(900);
  }
  assert.equal(P[0].v.phase, 'end'); assert.equal(leaks, 0); assert.ok(back);
  P[0].send({ do: 'again' }); await sleep(200); assert.equal(P[1].v.phase, 'lobby'); console.log('OK', code, 'phases', [...seen].join(' '), 'views checked', checks, 'leaks', leaks, 'winner known, back in lobby', Math.round((Date.now() - t0) / 1000) + 's'); await mf.dispose(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
