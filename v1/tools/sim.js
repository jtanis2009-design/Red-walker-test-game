// Balance check: node tools/sim.js [games]
// Plays many games with scripted players and prints win rates.
const Engine = require('../js/engine.js');
const N = +process.argv[2] || 400;

function play(strategy, diff, seed) {
  const g = new Engine({ seed, diff });
  g.start();
  let rounds = 0, youDied = false;
  while (!g.over && rounds < 15) {
    let acted = false;
    let e;
    while ((e = g.nextLine())) {
      if (strategy === 'oracle' && g.youAlive() && !acted && g.dayLineCount > 4) {
        const t = g.swAlive()[0];
        g.playerAccuse(t.id, g.bestReason(t.id, 0));
        acted = true;
      }
    }
    let vote = null;
    if (strategy === 'oracle' && g.youAlive()) vote = g.swAlive()[0].id;
    g.runVote(vote);
    if (g.over) break;
    g.runNight();
    if (!g.youAlive()) youDied = true;
    if (g.over) break;
    g.nextRound();
    rounds++;
  }
  return { win: g.over === 'humans', rounds: g.round, youDied, swVoted: g.deaths.filter((d) => g.P(d).sw && g.P(d).death.cause === 'vote').length, humansVoted: g.deaths.filter((d) => !g.P(d).sw && g.P(d).death.cause === 'vote').length, lines: g.log.length };
}
for (const diff of ['normal', 'nightmare']) for (const s of ['passive', 'oracle']) {
  let w = 0, r = 0, d = 0, sv = 0, hv = 0, l = 0;
  for (let i = 0; i < N; i++) { const x = play(s, diff, i * 7919 + 1); w += x.win; r += x.rounds; d += x.youDied; sv += x.swVoted; hv += x.humansVoted; l += x.lines; }
  console.log(`${diff.padEnd(9)} ${s.padEnd(8)} win ${(100 * w / N).toFixed(1)}%  rounds ${(r / N).toFixed(2)}  youDied ${(100 * d / N).toFixed(0)}%  swVoted ${(sv / N).toFixed(2)} humansVoted ${(hv / N).toFixed(2)} lines ${(l / N).toFixed(0)}`);
}
