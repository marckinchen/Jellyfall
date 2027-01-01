# Donkey Kong HD

A browser player for the 1981 arcade game *Donkey Kong*, built for iPhone. **No ROM is included.** You pick your own ROM zip, and it stays in your browser.

- `js/z80.js`, `js/i8035.js`, `js/machine.js`: the arcade board (main CPU, sound CPU, sprite DMA, palette, the analog sound effects). The original program runs unmodified.
- `js/romset.js`: opens the zip and checks every chip by CRC-32.
- `art/`: the 2027 artwork, rendered from 3D models and packed into a few pages. `js/atlas.js` says where each picture is.
- `js/hd.js`: reads the running game's screen memory each frame and draws the same scene from that artwork.
- `js/app.js`: touch, keyboard and gamepad input, sound, saving, menus.

There is no build step. Serve this folder over HTTP and open it.

## Credits

The renders use MakeHuman body models. Dress: "F_Dress_03" by Mindfront, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), recoloured. Only rendered pictures are here, not the models.

Unofficial fan project, not affiliated with or endorsed by Nintendo, which owns Donkey Kong.
