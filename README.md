# Farömi

**A Hungarian tile rummy (römi) for 2 to 4 players, played in the browser against friends or AI opponents.**

**Play it:** [faromi.ndavid.eu](https://faromi.ndavid.eu)

![A round of Farömi against three bots](docs/images/game.webp)

Farömi began as a board game I made by hand: a wooden set of 108 tiles and plywood racks, built
for the rummy variant my family plays. This project turns that table game into a videogame
that follows our house rules exactly, with online play, computer opponents and a rating ladder.

<p>
  <img src="docs/images/wooden-set.jpg" alt="The handmade wooden tile set laid out: four colours, 1 to 13 twice, and four smiley jokers" width="49%">
  <img src="docs/images/wooden-rack.jpg" alt="A handmade wooden rack with tiles and melds" width="49%">
</p>

## Features

- **The full rules, enforced.** A pure TypeScript rules engine checks every move: six rounds with
  a different first-meld requirement each, secret tile swaps, drawing from up to three piles,
  robbing other players' melds, joker swaps, and the bonus wins ("going rummy" in one turn).
- **AI opponents with personalities.** Five named bots on two levels: Kata the beginner, Bence the
  bold robber, Olga who is careful about what she discards, and more. They see only what a real
  player would see.
- **Online multiplayer.** Create a private table, share a 4-letter code or an invite link, and fill
  empty seats with bots. The server checks every move, and players who drop out get their seat
  back when they reconnect.
- **Accounts and ELO ranking.** Sign in with Google or an emailed code to play ranked matches with
  a turn clock, a pairwise ELO rating, a leaderboard and a match history. Guests can always play
  casual games.
- **Hot-seat play** on one device, with drag-and-drop tiles, one-tap sorting and an undo for the
  current turn.
- **Hungarian first, English too.** The game speaks Hungarian by default, with an English switch.
- **Wood or plastic tiles,** modelled on the real sets.
- **Coming next:** a 3D table view.

<img src="docs/images/setup-hu.webp" alt="The new-game screen in Hungarian: players, bots and rule settings" width="60%">

## How the game works, briefly

The set has 104 tiles (1 to 13, twice, in four colours) plus 2 or 4 jokers. A match is six rounds.
Each player builds runs (same colour, consecutive, and 12-13-1 wraps) and sets (same number,
different colours) on the table in front of them. Every round raises the bar for a player's first
meld, from a run of three in round 1 to a run of five plus a set of five in round 6. Once you have
melded, you can **rob**: add a tile to someone else's meld and take tiles of the same value for
yourself. The first player to empty their rack wins the round; everyone else scores their melds
minus what is left in their hand.

## Tech stack

| Part | Built with |
| --- | --- |
| Rules engine | TypeScript, no dependencies; deterministic, so a game replays exactly from its seed and moves |
| AI | TypeScript; a meld search plus rule-based personalities |
| Web client | React 19, Vite, a single self-contained HTML page |
| Server | Node.js 22, `ws` WebSockets, SQLite (`node:sqlite`) for accounts and ratings, bundled with esbuild |
| Tests | Vitest: rules, bot-vs-bot matches, server and account tests |
| Hosting | A Raspberry Pi 400 at home, behind a Cloudflare Tunnel |

The code is a monorepo of four npm workspaces:

| Package | What it is |
| --- | --- |
| [`packages/engine`](packages/engine) | The rules engine: no UI, no network. Used by the client, the server and the AI. |
| [`packages/ai`](packages/ai) | The computer players. |
| [`packages/web`](packages/web) | The game in React: hot-seat or online. |
| [`packages/server`](packages/server) | Serves the page, runs tables over a WebSocket, and handles accounts and ratings. |

## Run it locally

You need Node.js 22.13 or newer.

```sh
npm install
npm test                      # all tests
npm run dev -w @faromi/web    # hot-seat game with bots, at the address Vite prints
```

For online play, build and start the server:

```sh
npm run release               # builds release/server.mjs and release/index.html
npm run serve                 # http://localhost:2567
```

## More

- [Developer notes](docs/DEVELOPMENT.md): the engine API, the rule details we settled on, the bots,
  the online protocol, and how accounts and ELO work.
- [Deploying on a Raspberry Pi](deploy/README.md) with systemd and a Cloudflare Tunnel.
