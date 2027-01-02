// Offline: finds deals that can be won and writes js/deals.js.  node tools/bank.js
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
require('../js/rules.js'); require('../js/solver.js');
const fs = require('fs'), path = require('path');
const R = Rules;
// a plain player: always makes the best-looking move, sometimes the second best
function greedy(s, r) {
  let g = 0;
  while (!s.done && g++ < 900) {
    const u = R.useful(s);
    if (u.length) R.play(s, u[u.length > 1 && r() < 0.15 ? 1 : 0]);
    else if (R.canDraw(s) && !(s.passes === 0 && s.pass > 6)) R.play(s, { k: 'draw' });
    else break;
  }
  return s;
}
if (!isMainThread) {
  const { a, b } = workerData, two = [], one = [], three = [];
  for (let seed = a; seed < b; seed++) {
    for (const [draw, passes, out] of [[1, 2, two], [1, 0, one], [3, 0, three]]) {
      if (out !== two && out.length > 450) continue;
      const s = R.deal({ seed, draw, passes }), v = Solver.solve(s, 30000);
      if (!v.won) continue;
      const q = R.copy(s); for (const m of v.path) if (!R.play(q, m)) throw new Error('bad path ' + seed);
      if (!q.done) throw new Error('not won ' + seed);
      let ease = 0; const r = R.rng(seed);
      for (let i = 0; i < 16; i++) ease += R.homeCount(greedy(R.copy(s), r));
      out.push([seed, ease / 16]);
    }
  }
  parentPort.postMessage({ two, one, three });
} else {
  const N = 8000, W = 4, step = N / W, all = { two: [], one: [], three: [] }; let left = W;
  for (let i = 0; i < W; i++) new Worker(__filename, { workerData: { a: 1 + i * step, b: 1 + (i + 1) * step } }).on('message', m => {
    all.two.push(...m.two); all.one.push(...m.one); all.three.push(...m.three);
    if (--left) return;
    const enc = l => l.sort((x, y) => y[1] - x[1]).slice(0, 1400).map(x => x[0].toString(36)).join(' ');
    console.log('journey', all.two.length, 'one', all.one.length, 'three', all.three.length);
    fs.writeFileSync(path.join(__dirname, '../js/deals.js'),
`// Deals checked by tools/bank.js: every one can be won. Each list runs from gentle to hard.
// journey: draw one card, two trips through the deck. one and three: draw one or three cards, no limit.
(function (root) {
const list = t => t.split(' ').map(x => parseInt(x, 36));
root.Deals = {
  journey: list('${enc(all.two)}'),
  one: list('${enc(all.one)}'),
  three: list('${enc(all.three)}'),
};
})(typeof globalThis !== 'undefined' ? globalThis : this);
`);
  });
}
module.exports = { greedy };
