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
- **A clickable town view** as the main screen: Market, Counting House, City Gate (to the trade map), Town Hall, Church, Home, Tavern and Back Alley.
- **Setup**: up to 8 houses, a portrait choice, three difficulty levels (scheming, richer AI on Hard), and optional secret **ambitions** (3 per house).
- **Counting House**: workers per estate, a wage policy (low wages risk strikes; generous wages boost output), **letters** with choices each month, and automatic saving (games survive a server restart).
- **Town Hall**: titles, the Mayor's election (prestige plus **bribed votes**), and a December **auction** for three city offices (Customs, Mint, Watch).
- **Church**: alms, **confession** (schemes add sin; heavy sinners get denounced), **church ranks**, a family chapel, and arranged marriages for your children.
- **Tavern**: rounds of drinks, festivals, rumours about rivals, **courtship** with a choice of suitors, and **duels** with swords or pistols (rock-paper-scissors stances; losers may die and pass the house to an heir).
- **Back Alley**: **spies** who report monthly and gather evidence for **pressing charges**, a standing **robber band** for caravan ambushes and warehouse raids, arson, slander, and watchmen.
- **Home & Study**: family tree, lineage of past heads, ambitions and statistics.
- **Intrigue**: arson, slander, highwaymen who ambush rival caravans, and watchmen to defend yourself. If your agents are caught you face **trial**: bribe the judge, plead, or accept the verdict.
- **Random events**: plague, war, poor or good harvests, trade fairs, spice fleets, robber knights.
- A wooden-frame, early-90s style interface with a clickable town and separate rooms for each building.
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

## Godot / Android version
The `godot/` folder holds a Godot 4 client for the same server, so phone and browser players share lobbies.
See [godot/README.md](godot/README.md) for running it and exporting an Android APK.

## Layout
- `server/game.js` — the pure, deterministic-testable game engine (rules, economy, bots)
- `server/index.js` — HTTP static server + WebSocket lobbies and turn loop
- `public/` — client (vanilla JS, no build step) and `art/` (SVG icons, `px/` generated pixel art)
- `tools/genart.py` — regenerates the pixel art (`python3 tools/genart.py`, needs Pillow)
- `test/` — `node --test` suites
