# Ledger & Crown

A Renaissance merchant-dynasty trading game for the browser, with online multiplayer lobbies.
It's an original game, inspired by the classic early-90s trading sims.

It's 1500 in Augsburg. Each turn is one month. Build farms, mines and workshops,
work the market, send caravans across Europe, and climb from **Burgher** to **Count Palatine**.
Keep your bloodline alive and undermine your rivals along the way.

## Features
- **Online lobbies**: public lobby browser, private lobbies with 5-letter codes and invite links, ready checks,
  host controls (kick, AI rivals), chat in the lobby and in game, automatic reconnect (your seat survives a page reload).
- **Simultaneous turns**: everyone acts at once, and the month ends when all players are ready or the timer runs out.
  If a player leaves, an AI steward takes over their house.
- **Living markets**: supply-and-demand prices in five cities (Augsburg, Venice, Antwerp, Lübeck, Lyon),
  seasons, harvests, and price history sparklines.
- **Production chains**: farm, sheepfold → weavery, mine → smithy, vineyard (harvest), saltworks; 3 upgrade levels.
- **Caravans**: sell abroad and bring goods back. Guards protect against bandits.
- **Status**: church alms, festivals, a family chapel, loans to the Emperor, six purchasable titles,
  and a yearly mayoral election (the Mayor sets taxes and keeps a cut).
- **Dynasty**: marriage, children, ageing, death, and succession by heirs. A house with no heir dies with its master.
- **Intrigue**: arson, slander and watchmen. Get caught and the whole city knows.
- **Random events**: plague, war, poor or good harvests, trade fairs, spice fleets, robber knights.
- A wooden-frame, early-90s style interface with four main screens: Market Square, Trade Map, Counting House and Society.
- Original procedurally generated pixel art (`tools/genart.py` draws the scenes, map and estates). Merchant portraits are generated in the browser, seeded by name and age. Works down to phone width.

## Run it
```bash
npm install
npm start            # http://localhost:3000  (PORT env var to change)
npm test             # engine + WebSocket integration tests
```
Or with Docker: `docker build -t ledger-and-crown . && docker run -p 3000:3000 ledger-and-crown`.

To play online with friends, deploy to any Node host that supports WebSockets (Render, Fly.io, Railway, a VPS)
and share an invite link from the lobby. State is kept in memory, so restarting the server ends running games.

## Layout
- `server/game.js` — the pure, deterministic-testable game engine (rules, economy, bots)
- `server/index.js` — HTTP static server + WebSocket lobbies and turn loop
- `public/` — client (vanilla JS, no build step) and `art/` (SVG icons, `px/` generated pixel art)
- `tools/genart.py` — regenerates the pixel art (`python3 tools/genart.py`, needs Pillow)
- `test/` — `node --test` suites
