import { encodeHistory } from "@grid/shared";
import { readHistory } from "../redis/store";

const CACHE_MS = 15_000;

let cached: { builtAt: number; body: Uint8Array<ArrayBuffer> } | null = null;
let building: Promise<Uint8Array<ArrayBuffer>> | null = null;

export function historySnapshot(): Promise<Uint8Array<ArrayBuffer>> {
  if (cached && Date.now() - cached.builtAt < CACHE_MS) return Promise.resolve(cached.body);
  building ??= build()
    .then((body) => {
      cached = { builtAt: Date.now(), body };
      return body;
    })
    .finally(() => {
      building = null;
    });
  return building;
}

async function build(): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const page of readHistory()) {
    const chunk = encodeHistory(page);
    chunks.push(chunk);
    size += chunk.byteLength;
  }
  const raw = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    raw.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return Bun.gzipSync(raw);
}
