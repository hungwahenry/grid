import Redis from "ioredis";
import { config } from "../config/env";

const prefix = config.redisPrefix;

export const keys = {
  board: `${prefix}:board:${config.width}x${config.height}`,
  times: `${prefix}:times:${config.width}x${config.height}`,
  changes: `${prefix}:changes:${config.width}x${config.height}`,
  log: `${prefix}:log`,
  channel: `${prefix}:pixels`,
  cooldown: (userId: string) => `${prefix}:cd:${userId}`,
  ip: (bucket: string) => `${prefix}:ip:${bucket}`,
  human: (userId: string) => `${prefix}:human:${userId}`,
};

export const redis = new Redis(config.redisUrl);
export const subscriber = new Redis(config.redisUrl);

for (const [name, connection] of [["redis", redis], ["subscriber", subscriber]] as const) {
  connection.on("error", (err) => console.error(`[${name}]`, err.message));
}
