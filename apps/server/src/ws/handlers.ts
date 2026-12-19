import type { ServerWebSocket, WebSocketHandler } from "bun";
import type { ClientMessage, RejectReason, ServerMessage } from "@grid/shared";
import type { BoardMirror } from "../board/mirror";
import { toPixel } from "../board/pixel";
import { config } from "../config/env";
import { PALETTE } from "../config/palette";
import { cooldownRemaining, placePixel } from "../redis/store";

export interface Session {
  userId: string;
  ip: string;
  lastMessageAt: number;
}

export const PIXELS_TOPIC = "pixels";
const MIN_MESSAGE_GAP_MS = 250;

export function createSocketHandlers(mirror: BoardMirror) {
  let online = 0;

  const handlers: WebSocketHandler<Session> = {
    data: {} as Session,
    maxPayloadLength: 1024,

    open(ws) {
      online++;
      ws.subscribe(PIXELS_TOPIC);
      send(ws, {
        t: "hello",
        width: config.width,
        height: config.height,
        palette: PALETTE,
        cooldownSeconds: config.cooldownSeconds,
      });
      ws.send(mirror.snapshotFrame());
      send(ws, { t: "online", count: online });
      cooldownRemaining(ws.data.userId).then(
        (remainingMs) => send(ws, { t: "cooldown", remainingMs }),
        (err) => console.error("cooldown lookup failed:", err),
      );
    },

    async message(ws, raw) {
      const now = performance.now();
      if (now - ws.data.lastMessageAt < MIN_MESSAGE_GAP_MS) {
        return reject(ws, "too_fast", MIN_MESSAGE_GAP_MS);
      }
      ws.data.lastMessageAt = now;

      const msg = parseClientMessage(raw);
      if (!msg) return reject(ws, "invalid", 0);

      try {
        const result = await placePixel(msg.x, msg.y, msg.c, ws.data.userId, ws.data.ip);
        if (result.ok) send(ws, { t: "placed", cooldownMs: result.cooldownMs });
        else reject(ws, result.reason, result.retryMs);
      } catch (err) {
        console.error("place failed:", err);
        reject(ws, "error", 0);
      }
    },

    close() {
      online--;
    },
  };

  return { handlers, onlineCount: () => online };
}

function send(ws: ServerWebSocket<Session>, msg: ServerMessage) {
  ws.send(JSON.stringify(msg));
}

function reject(ws: ServerWebSocket<Session>, reason: RejectReason, retryMs: number) {
  send(ws, { t: "rejected", reason, retryMs });
}

function parseClientMessage(raw: string | Buffer): ClientMessage | null {
  if (typeof raw !== "string") return null;
  let msg: unknown;
  try {
    msg = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof msg !== "object" || msg === null) return null;
  const { t, x, y, c } = msg as Record<string, unknown>;
  const pixel = toPixel(x, y, c);
  return t === "place" && pixel ? { t, ...pixel } : null;
}
