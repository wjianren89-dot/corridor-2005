# Pacify

A browser-based 3D multiplayer hide-and-seek horror game. One player is the **Wretch**,
hiding somewhere on the map. Everyone else is a **Hunter**, trying to corner it and hold
`E` long enough to pacify it before the round timer runs out.

No accounts, no installs, no build step for players — just open a link.

**You don't need friends to try it.** Pick *Solo*, choose how many bots you want, and
you're in a round in one click.

![Pacify main menu](docs/menu.png)

---

## Play it in 30 seconds

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
git clone https://github.com/Awaneesh03/pacify.git
cd pacify
npm install
npm run dev
```

Open **http://localhost:5173**, type a name, and hit **Play now**. That's it — you're
playing against AI opponents immediately.

![A round ending](docs/round-end.png)

---

## How to play

![How to play](docs/how-to-play.png)

### Your goal depends on your role

Roles are assigned at the start of each round and **rotate**, so everyone gets a turn as
the Wretch.

|  | **Hunters** 🔦 | **The Wretch** 👹 |
|---|---|---|
| **You want to** | Find the Wretch and pacify it | Stay hidden until time runs out |
| **How** | Get within 2.5m and **hold `E`** to fill the pacify meter | Break line of sight, **crouch** behind low cover |
| **Your edge** | Numbers, and a flashlight (`F`) | You're faster, and you can **stun** hunters |
| **Your weakness** | The Wretch can stun you for 2s | No light, and the meter fills faster with more hunters |
| **You win when** | The pacify meter fills | The timer hits zero |

The pacify meter **drains** when nobody is holding `E`, so a hunter who gets scared off
loses progress. Two hunters holding at once fill it twice as fast — coordinate.

As the Wretch, **hold `E`** next to a hunter to stun them for 2 seconds (4s cooldown).
Use it to break a pacify that's nearly full.

### Controls

| Key | Action |
|---|---|
| `W` `A` `S` `D` | Move |
| Mouse | Look around |
| `Shift` | Sprint |
| `Ctrl` | Crouch — slower, but hides you behind low cover |
| `Space` | Jump |
| `E` | Pacify (hunter) / stun swipe (Wretch) — **hold it** |
| `F` | Toggle flashlight (hunters only, drains a battery) |
| `H` | Show the rules mid-game |
| `Esc` | Release the mouse cursor |

Click into the game window once to capture your mouse.

### Scoring

Scores carry across rounds.

| Result | Points |
|---|---|
| Hunter who lands the pacify | **+100** |
| Every other surviving hunter | **+25** |
| Wretch who survives the round | **+150** |

---

## Playing with friends

Everyone needs to be on **the same WiFi network**.

1. On the host machine, build and start the server:

   ```bash
   npm run build
   npm start
   ```

   You'll see `Pacify server listening on http://0.0.0.0:3000`.

2. Find the host machine's local IP address:
   - **macOS** — `ipconfig getifaddr en0`
   - **Windows** — `ipconfig`, look for "IPv4 Address"
   - **Linux** — `hostname -I`

3. Everyone opens `http://<host-IP>:3000` in a browser.

4. The host picks **Create**, shares the 4-letter room code, and everyone else picks
   **Join** and enters it.

![Lobby](docs/lobby.png)

Short on players? The host can **add bots** in the lobby to fill out the round — a game
needs 2 participants and bots count.

> **Port 3000 already in use?** Set a different one: `PORT=3001 npm run dev`. The Vite
> dev proxy reads the same variable, so both halves move together.

---

## Bots

Bots play both roles and use the same physics, collision and scoring code as human
players — they're ordinary players whose input is written by AI instead of a socket.

- **Bot hunters** sweep the map, chase the Wretch once they spot it, and hold `E` in range.
  Crouching cuts their spotting distance from 22m to 7m, so hiding genuinely works
  against them.
- **Bot Wretches** run from the nearest hunter, swipe when cornered, and crouch when
  nothing is close.

They're competent but beatable — in a 45-second bot-only test, hunters closed to under a
metre and drove the meter to 38% without finishing the job.

---

## Maps

Picked by the host in the lobby, or on the Solo screen.

| Map | Feel |
|---|---|
| **Forest** | Open and foggy, scattered trees and rocks, long sightlines |
| **Mansion** | Rooms and corridors, furniture to break line of sight |
| **Warehouse** | Crates and shelving, tight corners and ambushes |

---

## For developers

### Stack

[Three.js](https://threejs.org) for rendering, [Socket.io](https://socket.io) for
real-time multiplayer, TypeScript throughout, [Vite](https://vitejs.dev) for the client
build, Express serving the production bundle.

### Architecture

The server is **authoritative**: it owns the world, steps physics at 20Hz and broadcasts
snapshots. The client predicts its own movement locally so input feels instant.

The trick that makes that work is [`shared/movement.ts`](shared/movement.ts) — one pure
`stepPhysics()` function imported by *both* sides, so client prediction and server truth
can't drift apart.

```
client/          Browser game
  src/game/      Three.js scene, player controller, entities, audio
  src/ui/        Menu, lobby, HUD, round-end screens
server/          Authoritative game server
  index.ts       Express + Socket.io wiring
  rooms.ts       Room and player lifecycle
  gameLoop.ts    20Hz tick: physics, pacify, win conditions
  bots.ts        AI input generation
shared/          Imported by both sides
  movement.ts    The shared physics step
  maps.ts        Map layouts (deterministic, seeded)
  types.ts       Socket event and state contracts
```

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Server on `:3000` + Vite with hot reload on `:5173` |
| `npm run build` | Bundle the client to `dist/client` |
| `npm start` | Serve the built bundle on `:3000` |
| `npm test` | Smoke test: boots a server, plays a solo round, asserts bots spawn and move |

### Testing

[`test/solo.test.mjs`](test/solo.test.mjs) boots a real server on a scratch port, plays a
round over a real socket, and asserts that bots spawn, get roles and actually move. No
test framework — plain `node:assert`.

```bash
npm test
```

---

## License

MIT
