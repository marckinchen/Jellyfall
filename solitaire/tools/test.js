// node tools/test.js : rules, scoring, deals and charms
require('../js/rules.js'); require('../js/solver.js'); require('../js/deals.js');
const R = Rules, assert = require('assert');
const all = s => [...s.t.flat(), ...s.deck, ...s.f.flatMap((n, q) => Array.from({ length: n }, (_, i) => q * 13 + i))].sort((a, b) => a - b).join();
const full = Array.from({ length: 52 }, (_, i) => i).join(), keys = Object.keys(R.CHARMS);
let games = 0, moves = 0;
for (let g = 0; g < 400; g++) {
  const r = R.rng(g + 1), charms = {}; if (g % 2) for (let i = 0; i < 6; i++) for (const k of R.offer(charms, r, 1).slice(0, 1)) charms[k] = (charms[k] || 0) + 1;
  for (const k in charms) assert(charms[k] <= R.CHARMS[k].max);
  const s = R.deal({ seed: g + 1, draw: g % 3 ? 1 : 3, passes: g % 4 ? 2 : 0, charms, undos: 5, target: 5000 }); let score = 0;
  for (let n = 0; n < 250 && !s.done; n++) {
    const u = R.useful(s); let m = u.length && r() < .8 ? u[r() * u.length | 0] : R.canDraw(s) ? { k: 'draw' } : u[0]; if (!m) break;
    if (r() < .1) { const q = r() * 4 | 0, m2 = { k: 'ft', suit: q, to: r() * 7 | 0 }; if (R.legal(s, m2)) m = m2; }
    const before = JSON.stringify(s), c = R.copy(s), ev = R.play(s, m); assert(ev, 'suggested move refused'); assert.equal(JSON.stringify(c), before, 'undo copy changed');
    assert.equal(all(s), full, 'cards lost'); assert(s.score >= score); score = s.score; assert(Number.isFinite(score)); assert(s.pips > 0 && s.pips <= R.pipsMax(s));
    for (let i = 0; i < 7; i++) assert(!s.t[i].length ? s.down[i] === 0 : s.down[i] < s.t[i].length, 'column with no open card');
    moves++;
  }
  games++;
}
// the same card never pays twice
{ const s = R.deal({ seed: 3 }); s.t = [[0], [], [], [], [], [], []]; s.down = [0, 0, 0, 0, 0, 0, 0]; s.deck = []; s.t[1] = [14]; R.play(s, { k: 'tf', from: 0 }); const a = s.score; assert(a > 0); R.play(s, { k: 'ft', suit: 0, to: 1 }); R.play(s, { k: 'tf', from: 1 }); assert.equal(s.score, a); }
// three draws without a play end the chain, an extra wick allows one more
for (const [charms, n] of [[{}, 3], [{ wick: 1 }, 4]]) { const s = R.deal({ seed: 9, charms }); s.chain = 5; for (let i = 1; i <= n; i++) { assert.equal(s.chain, 5); R.play(s, { k: 'draw' }); } assert.equal(s.chain, 0); }
// banked deals can be won under their own limits
let won = 0; for (const [list, draw, passes] of [[Deals.journey, 1, 2], [Deals.one, 1, 0], [Deals.three, 3, 0]]) for (let i = 0; i < list.length; i += Math.ceil(list.length / 60)) { const s = R.deal({ seed: list[i], draw, passes }), v = Solver.solve(s, 30000); assert(v.won, 'deal ' + list[i]); for (const m of v.path) assert(R.play(s, m)); assert(s.done); won++; }
console.log(`ok: ${games} games, ${moves} moves, ${won} deals won, lists ${Deals.journey.length}/${Deals.one.length}/${Deals.three.length}`);
