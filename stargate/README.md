# Stargate HD

A browser player for the 1981 Williams arcade game *Stargate*, built for iPhone. **No ROM is included.** You pick your own ROM zip, and it stays in your browser.

- `js/cpu6809.js`, `js/cpu6808.js`, `js/machine.js`: the arcade board (main CPU, sound CPU, PIAs, palette). The original program runs unmodified.
- `js/romset.js`: opens the zip and checks every chip by CRC-32.
- `js/art.js`: the HD sprites, drawn as vectors, and the table that maps ROM picture addresses to them.
- `js/hd.js`: reads the running game's memory each frame and draws it in WebGL, in widescreen.
- `js/app.js`: touch, keyboard and gamepad input, sound, saving, menus.

There is no build step. Serve this folder over HTTP and open it.
