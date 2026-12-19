import type { Result } from "ioredis";
import { config } from "../config/env";
import { keys, redis } from "./client";

type PlaceReply = [ok: 0 | 1, ms: number, reason: string];

declare module "ioredis" {
  interface RedisCommander<Context> {
    placePixel(
      board: string, cooldown: string, ip: string, log: string,
      offset: number, color: number, cooldownMs: number, ipMax: number,
      x: number, y: number, userId: string, channel: string, logMax: number,
    ): Result<PlaceReply, Context>;
  }
}

redis.defineCommand("placePixel", {
  numberOfKeys: 4,
  lua: await Bun.file(`${import.meta.dir}/place.lua`).text(),
});

export type PlaceResult =
  | { ok: true; cooldownMs: number }
  | { ok: false; reason: "cooldown" | "ip_limit"; retryMs: number };

export async function placePixel(
  x: number, y: number, c: number, userId: string, ipBucket: string,
): Promise<PlaceResult> {
  const [ok, ms, reason] = await redis.placePixel(
    keys.board, keys.cooldown(userId), keys.ip(ipBucket), keys.log,
    y * config.width + x, c, config.cooldownSeconds * 1000, config.ipMaxPerCooldown,
    x, y, userId, keys.channel, config.logMaxEntries,
  );
  if (ok === 1) return { ok: true, cooldownMs: ms };
  return { ok: false, reason: reason === "ip_limit" ? "ip_limit" : "cooldown", retryMs: Math.max(ms, 0) };
}

export async function cooldownRemaining(userId: string): Promise<number> {
  return Math.max(await redis.pttl(keys.cooldown(userId)), 0);
}

export async function readBoardInto(target: Uint8Array): Promise<void> {
  const stored = await redis.getBuffer(keys.board);
  if (stored) target.set(stored.subarray(0, target.length));
}
