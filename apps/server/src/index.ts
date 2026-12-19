import type { ServerMessage } from "@grid/shared";
import { BoardMirror } from "./board/mirror";
import { config } from "./config/env";
import { PALETTE } from "./config/palette";
import { handleRequest } from "./http/router";
import { createSocketHandlers, PIXELS_TOPIC } from "./ws/handlers";

const mirror = new BoardMirror();
await mirror.start();

const socket = createSocketHandlers(mirror);

const server = Bun.serve({
  port: config.port,
  fetch: handleRequest,
  websocket: socket.handlers,
});

setInterval(() => {
  const frame = mirror.flush();
  if (frame) server.publish(PIXELS_TOPIC, frame);
}, config.broadcastIntervalMs);

let lastOnline = -1;
setInterval(() => {
  const count = socket.onlineCount();
  if (count === lastOnline) return;
  lastOnline = count;
  const msg: ServerMessage = { t: "online", count };
  server.publish(PIXELS_TOPIC, JSON.stringify(msg));
}, config.onlineIntervalMs);

console.log(
  `grid listening on http://localhost:${server.port}  ` +
    `(${config.width}x${config.height}, ${PALETTE.length} colors, ${config.cooldownSeconds}s cooldown)`,
);
