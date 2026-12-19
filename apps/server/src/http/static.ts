import path from "node:path";
import { config } from "../config/env";

export async function serveStatic(pathname: string): Promise<Response> {
  let rel: string;
  try {
    rel = pathname === "/" ? "index.html" : decodeURIComponent(pathname).replace(/^\/+/, "");
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const full = path.resolve(config.webDist, rel);
  if (!full.startsWith(config.webDist + path.sep)) return new Response("Not found", { status: 404 });

  const file = Bun.file(full);
  if (!(await file.exists())) {
    const hint = rel === "index.html" ? " (run `bun run build`, or use `bun run dev`)" : "";
    return new Response(`Not found${hint}`, { status: 404 });
  }
  const cacheControl = rel.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache";
  return new Response(file, { headers: { "Cache-Control": cacheControl } });
}
