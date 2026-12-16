# Farömi

A Hungarian tile rummy (römi) for 2 to 4 players, as a browser game with online multiplayer,
AI players, ELO ranking and a 3D table. The game is Hungarian by default, with English as a second language.

- Rules spec and EN–HU dictionary: "Farömi rules and dictionary" (Claude Doc)
- Plan: "Farömi videogame plan" (Claude Doc)

## Packages

| Package | What it is |
| --- | --- |
| `packages/engine` | The rules engine: pure TypeScript, no UI, no network. Used by the client, the server and the AI. |
| `packages/ai` | Computer players (Easy and Normal). Bots decide from their own `PlayerView` only. |
| `packages/web` | The 2D game in React: hot-seat on one device, or online at a private table. |
| `packages/server` | Game server: serves the page and runs private tables over a WebSocket (`/ws`). |

## Development

```sh
npm install
npm test          # all tests
npm run typecheck
```

## Rules engine

`createGame({ playerCount, seed, settings })` deals round 1. `applyAction(state, seat, action)` checks a move
and returns the new state or a readable error; it never changes the state it is given. `viewFor(state, seat)`
gives what one player may see. Everything is plain JSON, and a game replays exactly from its seed and actions.

Actions: `offerSwap`, `draw` (talon or right DS), `drawOpposite`, `takeFaceUp`, `lay`, `extend` (own melds),
`rob`, `swapJoker`, `resetTurn` (undo this turn's lays), `discard` (ends the turn), `agreeToEnd`, `nextRound`.

### Details agreed with Dave (2026-12-15)

1. A robber may take fewer real tiles than possible and get a larger substitute tile (segédlap) for the rest.
2. Joker swaps follow the robbery timing: only from the cycle after the player's first meld.
3. The first meld's whole requirement is sent as one `lay` action (several melds at once).
4. Tiles are added to one's own runs at the ends only; gaps left by robberies are not filled.
5. Every meld needs at least one real tile (no all-joker melds).
6. Round 6: if only jokers stand for the doubled colour, the set cannot be robbed; swap a joker instead.
7. A stuck round ends when every player agrees (`agreeToEnd`): nobody wins, everyone scores the state of the game.
   If no tile can be drawn at all, a player may discard without drawing; if nobody can draw, the round ends the same way.
8. Stack N for the face-up tile is counted from a randomly chosen end.

## Web prototype (hot-seat)

`packages/web` is a 2D prototype for one device: players take turns and pass the device between them.
It is Hungarian by default, with an English switch. Each seat can be a human or a bot;
with one human there is no pass screen, and bots play one action at a time.

```sh
npm run dev -w @faromi/web     # local dev server
npm run build -w @faromi/web   # one self-contained file: packages/web/dist/index.html
```

## AI players

`packages/ai` holds the bots. `findMelds` searches the rack for the best set of melds
(most tiles, then most points) that meets the round's first-meld requirement.
`nextAction(view, personality, rng)` picks one action from a player's own view, and
`playBotTurn` plays a whole turn with safe fallbacks.

| Bot | Level | Style |
|---|---|---|
| Kata | Easy | Beginner, never robs |
| Tibi | Easy | Plays it simple |
| Bence | Normal | Bold robber |
| Olga | Normal | Careful, watches what she discards |
| Gizi | Normal | Collects from the discard stacks |

```sh
npm test -w @faromi/ai          # finder tests + bot-vs-bot matches
```

## Online play

`packages/server` runs private tables. The host creates a table and gets a 4-letter code and
an invite link (`?t=CODE`); friends join from their own devices, and bots fill the seats the
host gives them. The server deals and checks every move with the same engine and sends each
player only their own `PlayerView`. Players who lose the connection get their seat back
automatically (a token in `localStorage`), and tables are saved to a file so they survive a
restart. Protocol: `packages/engine/src/protocol.ts`.

```sh
npm run release    # release/server.mjs + release/index.html
npm run serve      # http://localhost:2567
npm test -w @faromi/server
```

Deploying on the Raspberry Pi: [deploy/README.md](deploy/README.md).

## Accounts and ELO

Players sign in with an emailed 6-digit code or with Google (`/api/auth/*`), or play as guests.
Signed-in players can open **ranked** tables: fixed rules (4 jokers, −5 penalty), a 120-second
turn clock, and the autopilot (the careful bot) plays for anyone whose time runs out or who has
been disconnected for 60 seconds (that applies at casual tables too, so a game never gets stuck).
After a ranked match every pair of players is a duel decided by the final totals (pairwise ELO,
start 1500, K 40 for the first 20 rated matches, then 24; bots fixed at 1100 Easy / 1400
Normal; a player who left counts as last). Accounts, match history and ratings are in one
SQLite file (`node:sqlite`, Node 22.13+). Code: `packages/server/src/{db,auth,elo}.ts`.
