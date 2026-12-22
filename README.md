# Farömi

**A Hungarian tile rummy (römi) for 2 to 4 players, played in the browser against friends or AI opponents.**

**Play it:** [faromi.ndavid.eu](https://faromi.ndavid.eu) · **Enjoying it?** [Buy me a coffee on Ko-fi](https://ko-fi.com/ndavid42) ☕

![A round of Farömi in the 3D view, with wooden tiles and racks](docs/images/game-3d.webp)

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
- **AI opponents with personalities.** Seven named bots on three levels: Kata the beginner, Bence the
  bold robber, Olga who is careful about what she discards, and on Hard, Zoli, who counts every
  tile he has seen and never feeds the next player. They see only what a real player would see,
  and they take part in the secret tile swap too. The hard bots even hold their melds back to go
  rummy when only a few tiles are missing, and bots agree to end a round that is truly stuck.
- **Online multiplayer.** Create a private table, share a 4-letter code or an invite link, and fill
  empty seats with bots. The server checks every move, and players who drop out get their seat
  back when they reconnect.
- **Accounts and ELO ranking.** Sign in with Google or an emailed code to play ranked matches with
  a turn clock, a pairwise ELO rating, a leaderboard and a match history. Guests can always play
  casual games.
- **A 3D table,** modelled on my wooden set and racks: the talon in stacks, the discard piles in
  the corners, everyone's melds in front of them. Switch between 3D and a flat 2D view at any time.
- **Your rack, as you see it from your chair.** The rack is drawn from photos of my own: a stepped
  plank with a lip at the front, tiles leaning on it with the striped end grain showing on their top
  edges. Every wooden tile has its own grain, so no two neighbours look like copies. Selected tiles
  glow yellow and lift a little; the tile you just drew glows blue.
- **Drag and drop.** Drag tiles from your rack, or straight from a discard pile, onto melds, jokers,
  your own table or your discard pile. Only the places a tile fits light up. Robbing is automatic:
  you always get the most points the added tile allows.
- **Hot-seat play** on one device, with one-tap sorting, free arrangement of your rack and an undo
  for the current turn. Pick a full six-round match or a quick one-round game with the first-meld
  rule of your choice. The device keeps its own scoreboard of the matches played on it.
- **Help when you need it.** A hint button shows what the hard bot would play (not at ranked
  tables), first-game tips explain the table as you go, and the illustrated rulebook has small
  animations of a turn, a robbery and a joker swap.
- **Rematch and reactions.** Start the next match with the same table in one tap, and send a quick
  emoji to the table; the bots react now and then too.
- **Installable.** Farömi works as an app on your phone's home screen or your desktop, and starts
  without internet for a game against the bots. Phones get their own layout: a compact 3D table,
  smaller tiles and a rack that stays at the bottom of the screen.
- **It feels like a table.** Tiles glide from the talon, from other players' racks and between
  melds, in 2D and 3D. Wooden clicks and chimes (made with Web Audio, with a mute button),
  confetti for a won round, a big golden banner when someone goes rummy, and a podium with medals
  and fireworks at the end of the match.
- **Hungarian first, English too.** The game follows your browser's language, with a flag to switch.
- **Your own look.** Wood or plastic tiles, a painted panel or coloured numbers, a green or black
  fourth colour, colour-blind friendly and high-contrast palettes with optional shapes, and a choice
  of tablecloth and rack, all picked from pictures with a live preview and changeable mid-game.
  Each player sees their own choice.
- **Achievements.** 34 of them, from your first robbery to a super rummy, each drawn as a little
  wooden tile like the ones in my set. A small popup at the top of the screen announces a new one,
  and signed-in players keep them, and their progress towards the rest, on their profile across
  devices.
- **Highlights and statistics.** At the end of a match, every round's points in a table (a box
  around going rummy, a double box around a super rummy) and the match's highlights: the top
  robber, the fastest way out, the best round. Your own statistics show your average points, wins
  and −100s per round type, so you can see which round is your weak spot: from this device, and
  for signed-in players from all their online matches.
- **A picture to share.** At the end of a match, one tap makes a picture of the result: the
  standings, every round's points, the final table with everyone's melds as little tiles, and the
  highlights. On a phone it opens the share sheet; on a computer it is downloaded.
- **What's new.** After an update, returning players get a short list of what changed, and the
  full version history is a click away.

<p>
  <img src="docs/images/game.webp" alt="The same game in the flat 2D view" width="49%">
  <img src="docs/images/home-hu.webp" alt="The start page in Hungarian: play on this device against bots or online" width="49%">
</p>
<p>
  <img src="docs/images/match-over-hu.webp" alt="The end of a match: the podium, every round's points and the match highlights" width="58%">
  <img src="docs/images/achievements-hu.webp" alt="The achievements page: badges drawn as small wooden tiles, locked ones in grey" width="39%">
</p>
<p>
  <img src="docs/images/share-card-hu.webp" alt="The share picture of a finished match: standings, round points, the final table's melds and the highlights" width="40%">
</p>
<p>
  <img src="docs/images/look-hu.webp" alt="The Look window: a live preview and picture cards for tile material, pattern and colours" width="62%">
  <img src="docs/images/phone.webp" alt="The game on a phone: compact 3D table and the rack at the bottom" width="30%">
</p>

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
| Web client | React 19, Vite, a single self-contained HTML page and a service worker for offline play; the 3D view in three.js with React Three Fiber; all textures, wood grain included, drawn in code |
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
