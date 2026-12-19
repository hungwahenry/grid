import type { Server } from "bun";
import { config } from "../config/env";

const COOKIE_NAME = "grid_uid";
const ID_PATTERN = /^[A-Za-z0-9-]{16,64}$/;
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export function identify(req: Request): { userId: string; setCookie: string | null } {
  const existing = readCookie(req.headers.get("cookie"), COOKIE_NAME);
  if (existing && ID_PATTERN.test(existing)) return { userId: existing, setCookie: null };

  const userId = crypto.randomUUID();
  const secure = new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  const setCookie =
    `${COOKIE_NAME}=${userId}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; HttpOnly; SameSite=Lax` +
    (secure ? "; Secure" : "");
  return { userId, setCookie };
}

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq !== -1 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

export function ipBucket(req: Request, server: Server<unknown>): string {
  const raw = config.ipHeader
    ? req.headers.get(config.ipHeader)?.split(",")[0]?.trim()
    : server.requestIP(req)?.address;
  return raw ? bucketFor(raw) : "unknown";
}

export function bucketFor(address: string): string {
  const addr = address.replace(/%.*$/, "");
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(addr);
  if (mapped) return mapped[1]!;
  if (!addr.includes(":")) return addr;

  const [head = "", tail] = addr.split("::");
  const headGroups = head ? head.split(":") : [];
  const tailGroups = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? [] : Array(Math.max(8 - headGroups.length - tailGroups.length, 0)).fill("0");
  const groups = [...headGroups, ...zeros, ...tailGroups];
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":") + "::/64";
}

export function originAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  if (config.allowedOrigins.includes(origin)) return true;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}
