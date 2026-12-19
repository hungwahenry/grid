# grid

A shared pixel canvas. Anyone who opens the site can place one pixel, then waits out a cooldown before placing the next. Everyone sees every pixel live.

## Run it

Requires [Bun](https://bun.sh) and a Redis server (7+) on `localhost:6379`.

```sh
bun install
bun run dev        # server on :3000 + Vite on :5173 → open http://localhost:5173
```

| Script | |
|---|---|
| `bun run dev` | Server (watch mode) and Vite dev server together |
| `bun run build` | Build the web app to `apps/web/dist` |
| `bun run start` | Production server: serves the built web app and the socket on `PORT` |
| `bun run test` | Run the test suites (the server tests need Redis running) |
| `bun run typecheck` | Typecheck every workspace |

## Project layout

Bun workspaces: two apps and one shared package.

```
apps/
  server/                   @grid/server: Bun HTTP + WebSocket server
    src/
      index.ts              entry: starts the board mirror, server and broadcast timers
      config/               env.ts (settings), palette.ts
      board/                mirror.ts (in-memory board, batching, snapshots), history.ts (timelapse cache), pixel.ts (validation)
      redis/                client.ts (connections, keys), store.ts (queries), place.lua
      http/                 router.ts, api.ts (/api/*), identity.ts (cookie, IP, origin), static.ts
      turnstile/            siteverify.ts
      ws/                   handlers.ts (socket lifecycle and placement)
    test/                   integration tests (start a real server on a spare port) and unit tests
  web/                      @grid/web: Vite client
    index.html
    public/                 static assets
    src/
      main.ts               entry
      app.ts                state, placement and cooldown flow
      canvas/               board.ts (pixel data), view.ts (pan, zoom, render)
      net/                  connection.ts (socket, reconnect), api.ts (HTTP), gzip.ts
      timelapse/            player.ts (playback), mode.ts (switching boards and controls)
      ui/                   hud.ts, keyboard.ts, format.ts, human-check.ts, permalink.ts, pixel-info.ts
      styles/               main.css
packages/
  shared/                   @grid/shared: wire protocol used by both apps
```

## How it works

```
Browser ──WebSocket /ws──► Bun server ──Lua script──► Redis
   ▲                           │  ▲                     │
   └── snapshot + pixel diffs ─┘  └──── pub/sub ────────┘
```

- **Board**: one Redis string, one byte per pixel (a palette index): `grid:board:1000x1000`, 1 MB, written with `BITFIELD`.
- **Placing**: the client sends `{t:"place",x,y,c}`. [place.lua](apps/server/src/redis/place.lua) runs atomically: check the user's cooldown, check the per-IP cap, start the cooldown, write the pixel, append to the log, publish.
- **Broadcast**: every server instance subscribes to `grid:pixels`, keeps the board in memory, and every 100 ms sends one binary frame with the batch of changes (5 bytes per pixel) to its sockets.
- **Joining**: on connect the server sends `hello` (size, palette, cooldown), then the gzipped board from memory, then the user's remaining cooldown. Snapshot and diffs come from the same in-memory board on the same socket, so a client never misses or reorders a pixel.
- **Log**: every placement is appended to the Redis Stream `grid:log` (`x, y, c, u`), for timelapses, rollbacks and moderation.
- **Pixel info**: the same script stamps the pixel's time (`grid:times:…`, 4 bytes per pixel) and bumps its paint count (`grid:changes:…`, 2 bytes per pixel, stops at 65535).
- **Identity**: anonymous. A random id in an HttpOnly cookie (`grid_uid`) carries the cooldown. Clearing cookies gets a new id, so placements are also capped per IP (`IP_MAX_PER_COOLDOWN`, IPv6 counted per /64).
- **Human check** (optional): with Turnstile keys set, a new id must pass a [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) check before placing. The client runs it on connect, mostly invisibly; the server confirms the token with Cloudflare and grants the id a pass for `TURNSTILE_PASS_SECONDS`. Every fresh identity a bot mints costs it a challenge.

The wire format is in [packages/shared/src/protocol.ts](packages/shared/src/protocol.ts).

### Sharing, pixel info and timelapse

- **Links**: the address bar follows the view as `#x=500&y=500&z=16` (zoom in screen pixels per board pixel). **Share** copies a link to the selected pixel, or to the view if nothing is selected.
- **Pixel info**: selecting a pixel shows when it was last painted and how many times. Pixels painted before this was added show "painted before history was kept".
- **Timelapse**: replays `grid:log` from a blank board on the client, at 1×–8×, with a scrubber. The server builds the replay from the whole log and caches it for 15 s, so every viewer in that window shares one build. Once the log passes `LOG_MAX_ENTRIES` the oldest placements are trimmed, and the replay no longer ends on the live board.

### HTTP API

| Endpoint | Returns |
|---|---|
| `GET /api/pixel?x=&y=` | `{"placedAt": ms \| null, "changes": n}`; 400 if `x`/`y` is not a pixel on the board |
| `GET /api/history` | The placement log, gzipped: 9 bytes per placement (`x` u16, `y` u16, `c` u8, `t` u32 seconds, little-endian), oldest first |
| `GET /healthz` | `ok` |

## Configuration

Put a `.env` in the repo root (see [.env.example](.env.example)); the server and the Vite proxy both read it. Every value is optional.

| Variable | Default | |
|---|---|---|
| `PORT` | `3000` | |
| `REDIS_URL` | `redis://127.0.0.1:6379` | |
| `REDIS_PREFIX` | `grid` | Key prefix, so several boards can share one Redis. |
| `CANVAS_WIDTH` / `CANVAS_HEIGHT` | `1000` | Max 65535 each. Changing the size starts a fresh board (the size is in the key). |
| `COOLDOWN_SECONDS` | `5` | |
| `IP_MAX_PER_COOLDOWN` | `10` | Placements per IP per cooldown window. Raise it if many players share a network (schools, offices, mobile carriers). |
| `LOG_MAX_ENTRIES` | `1000000` | Placement log length (trimmed approximately). |
| `IP_HEADER` | unset | Behind a proxy, the header with the real client IP: `cf-connecting-ip`, `fly-client-ip`, … Only set it if the proxy overwrites that header, or clients can fake their IP. |
| `ALLOWED_ORIGINS` | unset | Extra origins allowed to open the socket. Same-host is always allowed. |
| `WEB_DIST` | `apps/web/dist` | Where the production server finds the built web app. |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | unset | Turns on the human check. Set both or neither. |
| `TURNSTILE_PASS_SECONDS` | `3600` | How long a passed check lasts. |
| `TURNSTILE_VERIFY_URL` | Cloudflare's siteverify | Override for tests. |

The palette is in [apps/server/src/config/palette.ts](apps/server/src/config/palette.ts): up to 256 colors, index 0 is the empty background. Reordering it recolors existing pixels; only append.

### Turnstile

1. In the Cloudflare dashboard, open **Turnstile → Add widget**, add your hostname(s) (and `localhost` to try it in development), and choose **Managed** mode.
2. Put the site key and secret key in `.env` as `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`, then restart.

To try it without an account, use Cloudflare's [test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/): site key `1x00000000000000000000AA` with secret `1x0000000000000000000000000000000AA` always passes; site key `3x00000000000000000000FF` always asks for an interaction.

## Controls

Drag to pan, scroll or pinch to zoom, click a pixel to select it, pick a color, press **Place pixel** (or Enter). Arrow keys move the selection (Shift for 10), `+`/`-` zoom, Esc deselects. In the timelapse, Space plays and pauses, Esc closes.

## Deploying

The server needs a long-running process (WebSockets), so use Fly.io, Railway, Render or a VPS, not serverless functions. Point `REDIS_URL` at a managed Redis that supports Lua and pub/sub. Several instances can run behind a load balancer: they share state through Redis. The "online" count is per instance until it is summed in Redis.

## Next steps

- Sign-in (Google/Discord OAuth) if anonymous play still gets abused.
- Moderation: a script that rolls a region back using `grid:log`.
- Timelapse export to video or GIF.
- Stream the timelapse in pages once the log gets large (a million placements is about 9 MB before gzip).
