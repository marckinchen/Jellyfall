# Donkey Kong HD

A browser player for the 1981 arcade game *Donkey Kong*, built for iPhone. **No ROM is included.** You pick your own ROM zip, and it stays in your browser.

- `js/z80.js`, `js/i8035.js`, `js/machine.js`: the arcade board (main CPU, sound CPU, sprite DMA, palette, the analog sound effects). The original program runs unmodified.
- `js/romset.js`: opens the zip and checks every chip by CRC-32.
- `js/art.js`: every sprite, drawn in code as vectors and baked into one texture when the page loads. There are no image files.
- `js/hd.js`: WebGL renderer. It reads the running game's screen memory and sprite list each frame, draws the HD scene, and smooths whatever is left of the original lettering.
- `js/app.js`: touch, keyboard and gamepad input, sound, saving, menus.

There is no build step. Serve this folder over HTTP and open it.

Unofficial fan project, not affiliated with or endorsed by Nintendo, which owns Donkey Kong.
