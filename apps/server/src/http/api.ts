import { historySnapshot } from "../board/history";
import { toPixel } from "../board/pixel";
import { pixelInfo } from "../redis/store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function handleApi(url: URL): Promise<Response> {
  try {
    if (url.pathname === "/api/pixel") return await pixelInfoResponse(url);
    if (url.pathname === "/api/history") return await historyResponse();
    return Response.json({ error: "not found" }, { status: 404 });
  } catch (err) {
    console.error(`${url.pathname} failed:`, err);
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
}

async function pixelInfoResponse(url: URL): Promise<Response> {
  const pixel = toPixel(parseIndex(url.searchParams.get("x")), parseIndex(url.searchParams.get("y")), 0);
  if (!pixel) return Response.json({ error: "x and y must be a pixel on the board" }, { status: 400 });
  return Response.json(await pixelInfo(pixel.x, pixel.y), { headers: NO_STORE });
}

async function historyResponse(): Promise<Response> {
  return new Response(await historySnapshot(), {
    headers: { ...NO_STORE, "Content-Type": "application/octet-stream" },
  });
}

function parseIndex(value: string | null): number {
  return value !== null && /^\d+$/.test(value) ? Number(value) : Number.NaN;
}
