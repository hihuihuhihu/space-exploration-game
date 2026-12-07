# space-exploration-game

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/hihuihuhihu/space-exploration-game/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/hihuihuhihu/space-exploration-game/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**HELIX DRIFT** — a complete, original space exploration game. Pilot the survey ship KSV Kestrel through a seeded star system: survey eight named worlds, mine the asteroid belt, board two derelict stations, chart the Helix Anomaly, and finish all five contracts before your fuel or hull runs out. Top-down 2D canvas play with inertia physics, a resource HUD (fuel, hull, credits, He-3, xenocrystals, salvage), a contracts board with a NEXT objective and an on-screen prompt for what E does in range, a ship log of every discovery, a system minimap, and synthesised sound. No libraries, no network — plain static files that open in a desktop browser.

v2 polish: richer sky (denser stars, stronger nebulae, glowing worlds), the contracts listed on the title screen, a planet preview in the survey card, a contracts checklist on the mission-complete screen, and a play screenshot picked as the richest frame of real autopilot play. The world, seed and rules are unchanged from v1 — still completable in about 80–90 seconds of autopilot play.

v3 polish: every world now has its own surface — bands on the ringed gas giant, lava cracks on the volcanic world, dune arcs, cloud arcs, an ice cap, jungle blotches, crater rings, glowing motes on the dark world — plus a spark burst when a survey, mine, dock or chart lands, a minimap with orbit rings and a gold ring on the next objective, and an eight-worlds legend on the title screen. World, seed and rules are unchanged from v2.
v4 polish: two screenshot defects fixed — world labels are clamped inside the viewport (no more clipped names at the screen edge) and the HUD panels are opaque with the top bar docked to the screen edge, so no world object shows through or peeks above a panel; a staged play shot ending on a fresh discovery replays that success burst. World, seed and rules are unchanged from v3.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or build the hand-in with:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## How to play

- **WASD / arrow keys** — steer and thrust (inertia physics; S brakes)
- **Click a world** — autopilot flies there
- **E / Space** — survey a world, mine an asteroid, dock a station, chart the anomaly (whichever is in range)
- **P** — pause, **M** — sound on/off

Five contracts: survey 3 worlds, mine 10 salvage, board a derelict, chart the anomaly, earn 500 credits. Finish them all and the mission is complete; lose your hull or run dry far from home and the Kestrel is lost. Best score is kept in the browser.

## Screenshots

Real renders of the game's own code, staged by `game/src/shots.js` from a fixed seed (`?shot=play|survey|title|complete&seed=1`):

- `1-play.jpg` — mid-flight at 0:40: the sun, Veyra Prime, the belt, the NEXT objective
- `2-survey.jpg` — the survey card for Veyra Prime, with the planet drawn in the card
- `3-title.jpg` — title screen over the Helix system
- `4-complete.jpg` — mission complete, score 2430

## Files

- `game/index.html` + `game/src/*.js` — the game (config, world rules, renderer, input, sound, screenshot scenes)
- `main.ts` — copies `game/` + `screenshots/` to `/output` and writes `dossier.json` with the vendored make.fun library
- `vendor/makefun-game.ts` — the kit's library, copied unchanged
- `serve.ts` — a tiny static server for local play

Owner: GitHub hihuihuhihu / make.fun @bulu-kuduk ("Bulu Kuduk").
Payout wallet: see `.makefun/owner.json` (public address only).
License: MIT.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
