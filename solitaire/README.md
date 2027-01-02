# Lanternlight Solitaire

Klondike solitaire over a lake at night, made for iPhone and playable upright or sideways. No libraries and no build step: open `index.html`.

- **Journey**: pass a score goal to travel through eight skies, taking one charm after each. Two trips through the deck per deal.
- **Daily deal**: one deal and three charms a day, play for score.
- **Classic**: draw one or three, no limits.

Stars earned in any mode unlock card decks. Progress is saved in the browser, and to the player's account when the page is hosted where that is offered.

| File | What it does |
| --- | --- |
| `js/rules.js` | Rules, scoring, charms, goals. Runs in Node too |
| `js/solver.js` | Solver, used for hints and for choosing deals |
| `js/deals.js` | Deals proven winnable, written by `tools/bank.js` |
| `js/art.js` | Draws all the cards |
| `js/gl.js` | WebGL 2 sky, water, cards, lanterns and bloom |
| `js/audio.js` | All sound, made in code |
| `js/game.js` | Layout, motion, touch, screens, saving |

`node tools/test.js` checks the rules and deals. `node tools/balance.js` shows how far simulated players get, for tuning goals and charms.

Fonts: Abril Fatface and Jost, both SIL Open Font License 1.1, embedded in `fonts.css`.
