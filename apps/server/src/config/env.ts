import path from "node:path";

function int(name: string, fallback: number, max = Number.MAX_SAFE_INTEGER): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0 || n > max) {
    throw new Error(`${name} must be an integer between 1 and ${max}, got "${raw}"`);
  }
  return n;
}

function list(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function turnstile() {
  const siteKey = process.env.TURNSTILE_SITE_KEY?.trim();
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!siteKey && !secretKey) return null;
  if (!siteKey || !secretKey) {
    throw new Error("set both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY, or neither");
  }
  return {
    siteKey,
    secretKey,
    passSeconds: int("TURNSTILE_PASS_SECONDS", 3600),
    verifyUrl:
      process.env.TURNSTILE_VERIFY_URL || "https://challenges.cloudflare.com/turnstile/v0/siteverify",
  };
}

export const config = {
  port: int("PORT", 3000, 65535),
  redisUrl: process.env.REDIS_URL || "redis://127.0.0.1:6379",
  redisPrefix: process.env.REDIS_PREFIX || "grid",
  webDist: process.env.WEB_DIST || path.resolve(import.meta.dir, "../../../web/dist"),

  width: int("CANVAS_WIDTH", 1000, 65535),
  height: int("CANVAS_HEIGHT", 1000, 65535),
  cooldownSeconds: int("COOLDOWN_SECONDS", 5),
  ipMaxPerCooldown: int("IP_MAX_PER_COOLDOWN", 10),
  logMaxEntries: int("LOG_MAX_ENTRIES", 1_000_000),

  ipHeader: process.env.IP_HEADER?.trim().toLowerCase() || null,
  allowedOrigins: list("ALLOWED_ORIGINS"),
  turnstile: turnstile(),

  broadcastIntervalMs: 100,
  onlineIntervalMs: 5000,
};
