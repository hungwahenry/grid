import { decodeHistory, type HistoryColumns, type PixelInfo } from "@grid/shared";
import { gunzip } from "./gzip";

export async function fetchPixelInfo(x: number, y: number, signal: AbortSignal): Promise<PixelInfo> {
  const res = await fetch(`/api/pixel?x=${x}&y=${y}`, { signal });
  if (!res.ok) throw new Error(`pixel info request failed: ${res.status}`);
  return (await res.json()) as PixelInfo;
}

export async function fetchHistory(onProgress: (fraction: number) => void): Promise<HistoryColumns> {
  const res = await fetch("/api/history");
  if (!res.ok || !res.body) throw new Error(`history request failed: ${res.status}`);
  const total = Number(res.headers.get("Content-Length")) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    if (total > 0) onProgress(Math.min(received / total, 1));
  }
  const gz = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    gz.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return decodeHistory(await gunzip(gz));
}
