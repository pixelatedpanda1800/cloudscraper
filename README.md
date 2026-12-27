# Rise from the Sump

An original cyberpunk tower management game for the browser. Grow a neon tower out of a drowned city, through smog and rain, until it breaks into sunlight. *Working title; the repository and folder still use older names.*

- **Platform:** desktop browser (TypeScript, three.js on WebGL 2, simulation in a web worker)
- **Model:** one-time purchase, with server-held saves planned
- **Status:** the first chapter, the Sump, is playable from an empty pier to breaking the Lid. The chapters above it are designed and not built yet

## Documentation

- [Game design document](docs/game-design-document.md)
- [Project plan and status](docs/project-plan.md)
- [Earlier design (v1.1)](docs/archive/game-design-document-v1.1.md) and [research brief](docs/simtower-research-brief.md), kept for history

## Commands

`npm run dev`, `npm test`, `npm run build`, `npm run sim:bench`. `npx tsx scripts/autoplay.ts` plays the chapter by script and prints each day.

## How to play

Extend the spine, hang decks on it, place homes and draw a lift line. Odalys, top right, suggests the next step. Click anyone or anything to see what is wrong and why. The three dials at the top are the tests you need to pass to break the Lid.

Drag or use the arrow keys to look around, and scroll or press + and - to zoom. Space pauses, 1 to 4 set the speed, B goes to the build menu, L draws a lift line, X removes, U undoes, C opens the charter, Tab changes the overlay and Escape puts a tool away. Keys can be changed in Settings. Towers save in the browser at each dawn and when the page is closed.

---

© 2026 pixelatedpanda1800. All rights reserved.
