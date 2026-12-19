import type { Server } from "bun";
import type { Session } from "../ws/handlers";
import { handleApi } from "./api";
import { identify, ipBucket, originAllowed } from "./identity";
import { serveStatic } from "./static";

export async function handleRequest(req: Request, server: Server<Session>): Promise<Response | undefined> {
  const url = new URL(req.url);
  if (url.pathname === "/ws") return upgrade(req, server);
  if (url.pathname === "/healthz") return new Response("ok");
  if (url.pathname.startsWith("/api/")) return handleApi(url);
  return serveStatic(url.pathname);
}

function upgrade(req: Request, server: Server<Session>): Response | undefined {
  if (!originAllowed(req)) return new Response("Origin not allowed", { status: 403 });
  const { userId, setCookie } = identify(req);
  const data: Session = { userId, ip: ipBucket(req, server), lastMessageAt: Number.NEGATIVE_INFINITY };
  const upgraded = server.upgrade(req, {
    data,
    headers: setCookie ? { "Set-Cookie": setCookie } : undefined,
  });
  return upgraded ? undefined : new Response("Expected a WebSocket upgrade", { status: 426 });
}
