# Rise from the Sump look test

A three.js test of the art direction: lighting, weather, materials and speed, set on Pier Nine in the Sump.
The look was approved on 27 December 2026, and the game now draws with its own copy of this code in `src/view/`. This page stays as the reference.

All art is original and drawn in code (`src/paint.js`, `src/set.js`, `src/cast.js`). There are no image files.

- `src/title.js`: the working title and the roof board. Rename the game here; also update the title and search text in `index.html`, which show before the scene loads.
- `src/gfx.js`: the drawing pipeline (sprites, lights, water, rain, smog Lid, sun shafts, glow, whole-number scaling)
- `src/set.js`: the tower. `PLAN` lists every module by deck, bay and width. One bay is 48 pixels wide, one deck 48 high.
- `src/crowd.js`: a stand-in crowd and lift line, used only here. The game keeps its own simulation.
- `src/main.js`: weather, time of day and controls
- `vendor/`: three.js 0.186.0 (MIT licence included)

Run it from this folder with any static web server, for example `python3 -m http.server`, then open the address shown.
