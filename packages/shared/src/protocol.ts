// Binary frames are [type byte][payload]. Pixel records are x:u16, y:u16, c:u8, little-endian.
export const FRAME_SNAPSHOT = 1;
export const FRAME_PIXELS = 2;
export const PIXEL_RECORD_BYTES = 5;

export interface Pixel {
  x: number;
  y: number;
  c: number;
}

export type RejectReason = "unverified" | "cooldown" | "ip_limit" | "too_fast" | "invalid" | "error";

export type ServerMessage =
  | {
      t: "hello";
      width: number;
      height: number;
      palette: string[];
      cooldownSeconds: number;
      turnstileSiteKey: string | null;
    }
  | { t: "cooldown"; remainingMs: number }
  | { t: "human"; verified: boolean }
  | { t: "verify_result"; ok: boolean }
  | { t: "placed"; cooldownMs: number }
  | { t: "rejected"; reason: RejectReason; retryMs: number }
  | { t: "online"; count: number };

export type ClientMessage =
  | { t: "place"; x: number; y: number; c: number }
  | { t: "verify"; token: string };

export function encodePixels(pixels: Pixel[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(1 + pixels.length * PIXEL_RECORD_BYTES);
  const view = new DataView(out.buffer);
  out[0] = FRAME_PIXELS;
  let o = 1;
  for (const p of pixels) {
    view.setUint16(o, p.x, true);
    view.setUint16(o + 2, p.y, true);
    view.setUint8(o + 4, p.c);
    o += PIXEL_RECORD_BYTES;
  }
  return out;
}

export function decodePixels(frame: Uint8Array): Pixel[] {
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  const pixels: Pixel[] = [];
  for (let o = 1; o + PIXEL_RECORD_BYTES <= frame.byteLength; o += PIXEL_RECORD_BYTES) {
    pixels.push({ x: view.getUint16(o, true), y: view.getUint16(o + 2, true), c: view.getUint8(o + 4) });
  }
  return pixels;
}
