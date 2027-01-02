// Depth-first Klondike solver. Used for hints in the game and, offline, to pick deals that can be won.
(function (root) {
'use strict';
const R = root.Rules;
const rank = c => c % 13, red = c => ((c / 13) | 0) & 1, suit = c => (c / 13) | 0;

// Returns {won, path, nodes}. path holds rule moves: draws are spelled out one by one.
function solve(s0, limit) {
  const any = R.lv(s0, 'free') > 0, open = R.lv(s0, 'house') > 0, draw = s0.draw, maxPass = s0.passes || 0;
  const seen = new Set();
  let nodes = 0;
  const path = [];
  const st = { t: s0.t.map(x => x.slice()), down: s0.down.slice(), f: s0.f.slice(), deck: s0.deck.slice(), pos: s0.pos, pass: s0.pass };
  const fits = (c, on) => rank(on) === rank(c) + 1 && (any || red(on) !== red(c));

  const key = s => {
    const cols = [];
    for (let i = 0; i < 7; i++) cols.push(s.down[i] + String.fromCharCode(...s.t[i].slice(s.down[i]).map(c => c + 48)));
    cols.sort();
    return s.f.join('') + '|' + cols.join(',') + '|' + String.fromCharCode(...s.deck.map(c => c + 48)) + '|' + s.pos + (maxPass ? '/' + s.pass : '');
  };
  const safe = (s, c) => {
    const r = rank(c);
    if (r <= 1) return true;
    const a = red(c) ? 0 : 1;
    return s.f[a] >= r - 1 && s.f[a + 2] >= r - 1 && s.f[(suit(c) + 2) % 4] >= r - 2;
  };

  // cards the deck can offer: [card, draws needed, position in deck, pass]
  function offers(s) {
    const out = [], n = s.deck.length, got = new Set();
    let pos = s.pos, pass = s.pass, k = 0;
    if (pos > 0) { out.push([s.deck[pos - 1], 0, pos, pass]); got.add(pos); }
    let wrapped = false;
    while (n) {
      if (pos < n) { pos = Math.min(pos + draw, n); k++; }
      else {
        if (wrapped || (maxPass && pass >= maxPass)) break;
        wrapped = true; pos = 0; pass++; k++; continue;
      }
      if (got.has(pos)) { if (wrapped) break; continue; }
      got.add(pos); out.push([s.deck[pos - 1], k, pos, pass]);
    }
    return out;
  }

  function moves(s) {
    const out = [], of = offers(s);
    for (let i = 0; i < 7; i++) {
      const t = s.t[i]; if (!t.length) continue;
      const c = t[t.length - 1];
      if (s.f[suit(c)] === rank(c)) {
        if (safe(s, c)) return [[999, 'tf', i]];
        out.push([s.down[i] && t.length - 1 === s.down[i] ? 70 : 45, 'tf', i]);
      }
    }
    for (const o of of) if (s.f[suit(o[0])] === rank(o[0])) {
      if (o[1] === 0 && safe(s, o[0]) && draw === 1) return [[999, 'wf', o]];
      out.push([(draw === 1 && rank(o[0]) < 2 ? 75 : 48) - o[1] * 0.3, 'wf', o]);
    }
    const empty = s.t.findIndex(t => !t.length);
    for (let i = 0; i < 7; i++) {
      const t = s.t[i], d = s.down[i]; if (!t.length) continue;
      const c = t[d];
      for (let j = 0; j < 7; j++) {
        if (j === i) continue;
        const u = s.t[j];
        if (u.length) {
          const top = u[u.length - 1];
          if (fits(c, top)) out.push([d ? 65 + d : 35, 'tt', i, t.length - d, j]);
          for (let q = d + 1; q < t.length; q++) if (fits(t[q], top)) {
            const freed = t[q - 1], ok = s.f[suit(freed)] === rank(freed);
            out.push([ok ? 40 : 4, 'tt', i, t.length - q, j]);
          }
        } else if (j === empty && d > 0 && (open || rank(c) === 12)) out.push([rank(c) === 12 ? 55 + d : 15 + d, 'tt', i, t.length - d, j]);
      }
    }
    for (const o of of) {
      const c = o[0];
      for (let j = 0; j < 7; j++) {
        const u = s.t[j];
        if (u.length ? fits(c, u[u.length - 1]) : (j === empty && (open || rank(c) === 12)))
          out.push([(rank(c) === 12 ? 30 : u.length ? 28 : 6) - o[1] * 0.25, 'wt', o, j]);
      }
    }
    return out.sort((a, b) => b[0] - a[0]);
  }

  function rec(s, depth) {
    if (s.f[0] + s.f[1] + s.f[2] + s.f[3] === 52) return true;
    if (++nodes > limit || depth > 260) return false;
    const k = key(s);
    if (seen.has(k)) return false;
    seen.add(k);
    for (const m of moves(s)) {
      const n = { t: s.t.slice(), down: s.down.slice(), f: s.f.slice(), deck: s.deck, pos: s.pos, pass: s.pass };
      const mark = path.length;
      if (m[1] === 'tf') { n.f[suit(s.t[m[2]][s.t[m[2]].length - 1])]++; n.t[m[2]] = s.t[m[2]].slice(0, -1); turn(n, m[2]); path.push({ k: 'tf', from: m[2] }); }
      else if (m[1] === 'tt') {
        const cut = s.t[m[2]].length - m[3];
        n.t[m[4]] = s.t[m[4]].concat(s.t[m[2]].slice(cut)); n.t[m[2]] = s.t[m[2]].slice(0, cut); turn(n, m[2]);
        path.push({ k: 'tt', from: m[2], n: m[3], to: m[4] });
      } else {
        const o = m[2];
        for (let i = 0; i < o[1]; i++) path.push({ k: 'draw' });
        n.deck = s.deck.slice(); n.deck.splice(o[2] - 1, 1); n.pos = o[2] - 1; n.pass = o[3];
        if (m[1] === 'wf') { n.f[suit(o[0])]++; path.push({ k: 'wf' }); }
        else { n.t[m[3]] = s.t[m[3]].concat(o[0]); path.push({ k: 'wt', to: m[3] }); }
      }
      if (rec(n, depth + 1)) return true;
      path.length = mark;
      if (nodes > limit) return false;
    }
    return false;
  }
  const turn = (n, i) => { if (n.down[i] && n.down[i] >= n.t[i].length) n.down[i] = n.t[i].length - 1; };
  const won = rec(st, 0);
  return { won, path: won ? path.slice() : null, nodes };
}
root.Solver = { solve };
})(typeof globalThis !== 'undefined' ? globalThis : this);
