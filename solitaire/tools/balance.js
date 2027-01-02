// Offline: how far do simulated players get in a Journey?
require('../js/rules.js'); require('../js/solver.js'); require('../js/deals.js');
const R = Rules, runs = +process.argv[2] || 300;
const target = n => R.target(n);
function player(s, r, skill) {
  let g = 0;
  while (!s.done && g++ < 900) {
    const u = R.useful(s);
    if (skill && u.length) {
      // a better player keeps the chain: plays flips and deck cards first, saves easy homes for when a break is near
      const keep = u.filter(m => !(m.k === 'tf' && R.rank(s.t[m.from].at(-1)) > 1 && s.down[m.from] !== s.t[m.from].length - 1));
      if (keep.length) { R.play(s, keep[0]); continue; }
      if (s.pips > 0 && R.canDraw(s) && s.chain) { R.play(s, { k: 'draw' }); continue; }
      R.play(s, u[0]); continue;
    }
    if (u.length) R.play(s, u[u.length > 1 && r() < 0.15 ? 1 : 0]);
    else if (R.canDraw(s)) R.play(s, { k: 'draw' });
    else break;
  }
  return s;
}
for (const skill of [0, 1]) {
  const reach = [], per = {}, clears = {};
  const r = R.rng(5 + skill);
  for (let k = 0; k < runs; k++) {
    const charms = {}; let n = 1;
    for (; n < 40; n++) {
      const b = Deals.journey, seed = b[R.pickDeal(n, r, b.length)];
      const s = player(R.deal({ seed, draw: 1, passes: 2, charms, target: target(n), strict: n > 8 }), r, skill);
      (per[n] = per[n] || []).push(s.score); clears[n] = (clears[n] || 0) + s.done;
      if (!s.hit) break;
      for (const c of R.offer(charms, r, s.done ? 2 : 1).slice(0, 1)) charms[c] = (charms[c] || 0) + 1;
    }
    reach.push(n);
  }
  reach.sort((a, b) => a - b);
  console.log('skill', skill, 'ends at sky: p10', reach[runs * .1 | 0], 'p50', reach[runs / 2 | 0], 'p90', reach[runs * .9 | 0], 'max', reach.at(-1));
  for (const n of [1, 2, 3, 4, 5, 6, 8, 10, 12]) if (per[n]) { const p = per[n].sort((a, b) => a - b), q = x => p[p.length * x | 0]; console.log(' sky', n, 'target', target(n), 'n', p.length, 'score p10/50/90', q(.1), q(.5), q(.9), 'clear', (clears[n] / p.length).toFixed(2)); }
}
