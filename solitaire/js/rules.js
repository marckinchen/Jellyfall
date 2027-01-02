// Solitaire rules, scoring and charms. No drawing and no page access, so it also runs in Node.
(function (root) {
'use strict';

// Card ids 0..51. Suits: 0 spade, 1 heart, 2 club, 3 diamond. Ranks: 0 ace .. 12 king.
const suit = c => (c / 13) | 0;
const rank = c => c % 13;
const red = c => suit(c) & 1;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(seed) {
  const r = rng(seed * 7919 + 17), d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) { const j = (r() * (i + 1)) | 0; [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

// ---------------------------------------------------------------- charms
// tier 1 common, 2 rare, 3 brilliant. max = how many times it can be taken.
const CHARMS = {
  wick:    { name: 'Long Wick',     tier: 1, max: 3, text: 'Your chain survives one more draw.' },
  wind:    { name: 'Second Wind',   tier: 1, max: 3, text: 'One more trip through the deck.' },
  ruby:    { name: 'Ruby Fire',     tier: 1, max: 2, text: 'Hearts and diamonds sent home score double.' },
  oil:     { name: 'Midnight Oil',  tier: 1, max: 2, text: 'Spades and clubs sent home score double.' },
  leaf:    { name: 'Turning Leaf',  tier: 1, max: 2, text: 'Turning over a hidden card scores triple.' },
  court:   { name: 'Court Favor',   tier: 1, max: 2, text: 'Kings, queens and jacks score four times as much.' },
  small:   { name: 'Small Lights',  tier: 1, max: 2, text: 'Aces to fives sent home score triple.' },
  steady:  { name: 'Steady Hands',  tier: 1, max: 2, text: 'Three more undos and hints every deal.' },
  warm:    { name: 'Warm Start',    tier: 1, max: 3, text: 'Every chain starts three higher.' },
  house:   { name: 'Open House',    tier: 2, max: 1, text: 'Any card can go on an empty column.' },
  glass:   { name: 'Moon Glass',    tier: 2, max: 1, text: 'See the next hidden card in every column.' },
  head:    { name: 'Head Start',    tier: 2, max: 2, text: 'Two aces begin each deal at home.' },
  gold:    { name: 'Gold Leaf',     tier: 2, max: 3, text: 'Six gilded cards each deal, worth five times as much.' },
  slow:    { name: 'Slow Burn',     tier: 2, max: 1, text: 'A broken chain keeps half its length.' },
  sweep:   { name: 'Clean Sweep',   tier: 2, max: 2, text: 'Emptying a column adds ten to your chain.' },
  seven:   { name: 'Lucky Sevens',  tier: 2, max: 2, text: 'Every seven you play adds seven to your chain.' },
  twin:    { name: 'Twin Flames',   tier: 2, max: 2, text: 'Cards sent home add one extra to your chain.' },
  free:    { name: 'Free Hand',     tier: 3, max: 1, text: 'Stack cards without matching colors.' },
  fire:    { name: 'Bonfire',       tier: 3, max: 2, text: 'Everything scores double.' },
  forever: { name: 'Eternal Flame', tier: 3, max: 1, text: 'Your chain cannot break on the first trip through the deck.' },
};

const lv = (s, k) => (s.charms && s.charms[k]) || 0;

// ---------------------------------------------------------------- deal
// opts: {seed, draw, passes (0 = no limit), charms, undos, hints (-1 = no limit), target}
function deal(opts) {
  const d = shuffled(opts.seed), charms = opts.charms || {};
  const s = {
    seed: opts.seed, draw: opts.draw || 1, passes: opts.passes || 0, pass: 1, charms,
    t: [[], [], [], [], [], [], []], down: [0, 1, 2, 3, 4, 5, 6], f: [0, 0, 0, 0],
    deck: [], pos: 0, score: 0, chain: 0, pips: 0, best: 0, moves: 0, counted: {}, gold: [],
    undos: opts.undos == null ? -1 : opts.undos, hints: opts.hints == null ? -1 : opts.hints,
    target: opts.target || 0, strict: !!opts.strict, hit: false, done: false,
  };
  let k = 0;
  for (let r = 0; r < 7; r++) for (let c = r; c < 7; c++) s.t[c].push(d[k++]);
  s.deck = d.slice(k);
  const r = rng(opts.seed * 31 + 7);
  if (s.passes) s.passes += lv(s, 'wind');
  if (s.undos >= 0) s.undos += 3 * lv(s, 'steady');
  if (s.hints >= 0) s.hints += 3 * lv(s, 'steady');
  s.pips = pipsMax(s);
  // Head Start: take aces out of wherever they lie
  let aces = Math.min(4, 2 * lv(s, 'head'));
  const order = [0, 1, 2, 3].sort(() => r() - 0.5);
  for (const a of order) {
    if (!aces) break;
    const id = a * 13; aces--;
    let i = s.deck.indexOf(id);
    if (i >= 0) s.deck.splice(i, 1);
    else for (let c = 0; c < 7; c++) {
      i = s.t[c].indexOf(id);
      if (i >= 0) { s.t[c].splice(i, 1); if (s.t[c].length <= s.down[c]) s.down[c] = Math.max(0, s.t[c].length - 1); }
    }
    s.f[a] = 1; s.counted['h' + id] = 1;
  }
  let g = 6 * lv(s, 'gold');
  while (g > 0) { const c = (r() * 52) | 0; if (!s.gold.includes(c)) { s.gold.push(c); g--; } }
  return s;
}

const pipsMax = s => 3 + lv(s, 'wick');
const waste = s => (s.pos > 0 ? s.deck[s.pos - 1] : -1);
const homeCount = s => s.f[0] + s.f[1] + s.f[2] + s.f[3];
const fits = (s, c, on) => rank(on) === rank(c) + 1 && (lv(s, 'free') > 0 || red(on) !== red(c));
const opens = (s, c) => rank(c) === 12 || lv(s, 'house') > 0;
const canHome = (s, c) => s.f[suit(c)] === rank(c);

function canLand(s, c, col) {
  const t = s.t[col];
  return t.length ? t.length > s.down[col] && fits(s, c, t[t.length - 1]) : opens(s, c);
}

const canDraw = s => s.pos < s.deck.length || (s.deck.length > 0 && (!s.passes || s.pass < s.passes));

function legal(s, m) {
  if (s.done) return false;
  const t = s.t[m.from];
  switch (m.k) {
    case 'draw': return canDraw(s);
    case 'wt': return s.pos > 0 && canLand(s, waste(s), m.to);
    case 'wf': return s.pos > 0 && canHome(s, waste(s));
    case 'tf': return t.length > 0 && canHome(s, t[t.length - 1]);
    case 'tt': return m.from !== m.to && m.n > 0 && m.n <= t.length - s.down[m.from] && canLand(s, t[t.length - m.n], m.to);
    case 'ft': return s.f[m.suit] > 0 && canLand(s, m.suit * 13 + s.f[m.suit] - 1, m.to);
  }
  return false;
}

// ---------------------------------------------------------------- play
// Changes s and returns what happened, in order, for the screen and the sound.
function play(s, m) {
  const ev = [];
  if (!legal(s, m)) return null;
  s.moves++;

  const grow = n => {
    s.chain = s.chain ? s.chain + n : n + 3 * lv(s, 'warm');
    s.pips = pipsMax(s);
    if (s.chain > s.best) s.best = s.chain;
  };
  const pay = (type, card, base, extra, where) => {
    grow(1 + (extra || 0) + (rank(card) === 6 && type !== 'flip' ? 7 * lv(s, 'seven') : 0));
    if (s.gold.includes(card)) base *= 5;
    if (rank(card) >= 10 && type !== 'flip' && lv(s, 'court')) base *= 4 * lv(s, 'court');
    const pts = base * s.chain * Math.pow(2, lv(s, 'fire'));
    s.score += pts;
    ev.push({ e: type, card, pts, chain: s.chain, gold: s.gold.includes(card), ...where });
  };
  const home = (card, where) => {
    s.f[suit(card)]++;
    if (s.counted['h' + card]) { ev.push({ e: 'home', card, pts: 0, chain: s.chain, ...where }); return; }
    s.counted['h' + card] = 1;
    let base = 50;
    const col = red(card) ? lv(s, 'ruby') : lv(s, 'oil');
    base *= Math.pow(2, col);
    if (rank(card) <= 4 && lv(s, 'small')) base *= 3 * lv(s, 'small');
    pay('home', card, base, lv(s, 'twin'), where);
  };
  const exposed = col => {
    const t = s.t[col];
    if (!t.length) {
      if (lv(s, 'sweep') && !s.counted['s' + col]) { s.counted['s' + col] = 1; grow(10 * lv(s, 'sweep')); ev.push({ e: 'sweep', col, chain: s.chain }); }
      return;
    }
    if (s.down[col] >= t.length) {
      s.down[col] = t.length - 1;
      pay('flip', t[t.length - 1], 30 * (lv(s, 'leaf') ? 3 * lv(s, 'leaf') : 1), 0, { col });
    }
  };

  switch (m.k) {
    case 'draw':
      if (s.pos < s.deck.length) {
        const a = s.pos;
        s.pos = Math.min(s.pos + s.draw, s.deck.length);
        ev.push({ e: 'draw', cards: s.deck.slice(a, s.pos) });
        if (s.chain && !(lv(s, 'forever') && s.pass === 1)) {
          if (--s.pips <= 0) {
            const was = s.chain;
            s.chain = lv(s, 'slow') ? was >> 1 : 0; s.pips = pipsMax(s);
            ev.push({ e: 'break', was, chain: s.chain });
          }
        }
      } else { s.pos = 0; s.pass++; ev.push({ e: 'redeal', pass: s.pass }); }
      break;
    case 'wt': case 'wf': {
      const c = s.deck.splice(--s.pos, 1)[0];
      if (m.k === 'wf') home(c, { from: 'w' });
      else {
        s.t[m.to].push(c);
        if (!s.counted['w' + c]) { s.counted['w' + c] = 1; pay('place', c, 20, 0, { col: m.to }); }
        else ev.push({ e: 'move', cards: [c], col: m.to });
      }
      break;
    }
    case 'tf': { const c = s.t[m.from].pop(); home(c, { from: m.from }); exposed(m.from); break; }
    case 'tt': {
      const cs = s.t[m.from].splice(-m.n); s.t[m.to].push(...cs);
      ev.push({ e: 'move', cards: cs, col: m.to }); exposed(m.from); break;
    }
    case 'ft': { const c = m.suit * 13 + --s.f[m.suit]; s.t[m.to].push(c); ev.push({ e: 'move', cards: [c], col: m.to }); break; }
  }
  if (s.target && !s.hit && s.score >= s.target) { s.hit = true; ev.push({ e: 'target' }); }
  if (homeCount(s) === 52) { s.done = true; if (s.target && !s.strict) s.hit = true; ev.push({ e: 'clear' }); }
  return ev;
}

const copy = s => ({ ...s, t: s.t.map(x => x.slice()), down: s.down.slice(), f: s.f.slice(), deck: s.deck.slice(), counted: { ...s.counted } });

// ---------------------------------------------------------------- choosing moves
// Where a tapped card goes. from: 'w', 'f', or a column; i = index in that column.
function best(s, from, i) {
  if (from === 'w') {
    if (legal(s, { k: 'wf' })) return { k: 'wf' };
    const c = waste(s), to = landing(s, c, -1, false);
    return to < 0 ? null : { k: 'wt', to };
  }
  const t = s.t[from], n = t.length - i;
  if (i < s.down[from]) return null;
  if (n === 1 && legal(s, { k: 'tf', from })) return { k: 'tf', from };
  const to = landing(s, t[i], from, i === 0);
  return to < 0 ? null : { k: 'tt', from, n, to };
}
function landing(s, c, skip, wholeColumn) {
  let pick = -1, score = -1;
  for (let to = 0; to < 7; to++) {
    if (to === skip || !canLand(s, c, to)) continue;
    const empty = !s.t[to].length;
    if (empty && wholeColumn) continue;
    const v = empty ? 0 : 10 + s.t[to].length - s.down[to];
    if (v > score) { score = v; pick = to; }
  }
  return pick;
}

// All cards face up and the deck spent or freely reachable: the rest plays itself.
function runsOut(s) {
  if (s.done || s.down.some(n => n > 0)) return false;
  if (!s.deck.length) return true;
  return s.draw === 1 && !s.passes;
}
function nextHome(s) {
  if (legal(s, { k: 'wf' })) return { k: 'wf' };
  let b = null, lo = 99;
  for (let c = 0; c < 7; c++) if (legal(s, { k: 'tf', from: c })) { const r = rank(s.t[c][s.t[c].length - 1]); if (r < lo) { lo = r; b = { k: 'tf', from: c }; } }
  return b || (canDraw(s) ? { k: 'draw' } : null);
}

// Moves worth making right now, best first (the deck is not included).
function useful(s) {
  const out = [];
  if (s.pos > 0) {
    if (canHome(s, waste(s))) out.push([60, { k: 'wf' }]);
    for (let to = 0; to < 7; to++) if (canLand(s, waste(s), to)) { out.push([40, { k: 'wt', to }]); if (!s.t[to].length) break; }
  }
  for (let from = 0; from < 7; from++) {
    const t = s.t[from], d = s.down[from];
    if (!t.length) continue;
    if (canHome(s, t[t.length - 1])) out.push([t.length - 1 === d && d ? 90 : 70, { k: 'tf', from }]);
    let sawEmpty = false;
    for (let to = 0; to < 7; to++) {
      if (to === from) continue;
      const empty = !s.t[to].length;
      if (empty && sawEmpty) continue;
      if (canLand(s, t[d], to) && !(empty && d === 0)) out.push([80 + d, { k: 'tt', from, n: t.length - d, to }]);
      if (empty) { sawEmpty = true; continue; }
      // splitting a run only helps when it frees a card that can go home
      for (let i = d + 1; i < t.length; i++) if (canLand(s, t[i], to) && canHome(s, t[i - 1])) out.push([50, { k: 'tt', from, n: t.length - i, to }]);
    }
  }
  return out.sort((a, b) => b[0] - a[0]).map(x => x[1]);
}

// True when neither the table nor any card still reachable in the deck can be played.
function stuck(s) {
  if (s.done) return false;
  if (useful(s).length) return false;
  const q = copy(s); q.target = 0;
  let guard = 0;
  while (canDraw(q) && guard++ < 120) {
    play(q, { k: 'draw' });
    if (q.pos > 0) {
      const c = waste(q);
      if (canHome(q, c)) return false;
      for (let to = 0; to < 7; to++) if (canLand(q, c, to)) return false;
    }
    if (guard > 60 && !q.passes) break;
  }
  return true;
}

// ---------------------------------------------------------------- the journey
// Points needed to leave the nth sky.
const target = n => { const v = 3000 * Math.pow(1.7, n - 1), k = Math.pow(10, Math.max(2, Math.floor(Math.log10(v)) - 1)); return Math.round(v / k) * k; };
// Which deal to use: later skies draw from the harder end of the bank.
const pickDeal = (n, r, len) => { const lo = Math.min(.72, (n - 1) * .09); return ((lo + r() * .26) * len) | 0; };

// Three different charms to choose from. luck 2 (a cleared table) makes the better ones likelier.
function offer(owned, r, luck) {
  const pool = Object.keys(CHARMS).filter(k => (owned[k] || 0) < CHARMS[k].max), out = [];
  const w = luck > 1 ? [0, 3, 6, 3.5] : [0, 7, 3, 0.7];
  while (out.length < 3 && pool.length) {
    let sum = 0; for (const k of pool) sum += w[CHARMS[k].tier];
    let x = r() * sum, i = 0;
    while (i < pool.length - 1 && (x -= w[CHARMS[pool[i]].tier]) > 0) i++;
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

root.Rules = { target, pickDeal, offer, suit, rank, red, rng, shuffled, CHARMS, lv, deal, play, legal, copy, best, runsOut, nextHome, useful, stuck, canDraw, canLand, canHome, waste, homeCount, pipsMax };
})(typeof globalThis !== 'undefined' ? globalThis : this);
