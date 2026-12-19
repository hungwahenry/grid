import type { Result } from "ioredis";
import { config } from "../config/env";
import { keys, redis } from "./client";

type PlaceReply = [ok: 0 | 1, ms: number, reason: string];

declare module "ioredis" {
  interface RedisCommander<Context> {
    placePixel(
      board: string, cooldown: string, ip: string, log: string, human: string,
      offset: number, color: number, cooldownMs: number, ipMax: number,
      x: number, y: number, userId: string, channel: string, logMax: number, requireHuman: 0 | 1,
    ): Result<PlaceReply, Context>;
  }
}

redis.defineCommand("placePixel", {
  numberOfKeys: 5,
  lua: await Bun.file(`${import.meta.dir}/place.lua`).text(),
});

type PlaceRejection = "unverified" | "cooldown" | "ip_limit";

export type PlaceResult =
  | { ok: true; cooldownMs: number }
  | { ok: false; reason: PlaceRejection; retryMs: number };

function isPlaceRejection(reason: string): reason is PlaceRejection {
  return reason === "unverified" || reason === "cooldown" || reason === "ip_limit";
}

export async function placePixel(
  x: number, y: number, c: number, userId: string, ipBucket: string,
): Promise<PlaceResult> {
  const [ok, ms, reason] = await redis.placePixel(
    keys.board, keys.cooldown(userId), keys.ip(ipBucket), keys.log, keys.human(userId),
    y * config.width + x, c, config.cooldownSeconds * 1000, config.ipMaxPerCooldown,
    x, y, userId, keys.channel, config.logMaxEntries, config.turnstile ? 1 : 0,
  );
  if (ok === 1) return { ok: true, cooldownMs: ms };
  return { ok: false, reason: isPlaceRejection(reason) ? reason : "cooldown", retryMs: Math.max(ms, 0) };
}

export async function cooldownRemaining(userId: string): Promise<number> {
  return Math.max(await redis.pttl(keys.cooldown(userId)), 0);
}

export async function hasHumanPass(userId: string): Promise<boolean> {
  return (await redis.exists(keys.human(userId))) === 1;
}

export async function grantHumanPass(userId: string, seconds: number): Promise<void> {
  await redis.set(keys.human(userId), "1", "EX", seconds);
}

export async function readBoardInto(target: Uint8Array): Promise<void> {
  const stored = await redis.getBuffer(keys.board);
  if (stored) target.set(stored.subarray(0, target.length));
}
