import { describe, expect, test } from "bun:test";
import { decodePixels, encodePixels, FRAME_PIXELS, PIXEL_RECORD_BYTES } from "../src";

describe("pixel frames", () => {
  test("round-trip pixels, including the largest coordinates", () => {
    const pixels = [
      { x: 0, y: 0, c: 0 },
      { x: 12, y: 345, c: 31 },
      { x: 65535, y: 65535, c: 255 },
    ];
    const frame = encodePixels(pixels);
    expect(frame[0]).toBe(FRAME_PIXELS);
    expect(frame.byteLength).toBe(1 + pixels.length * PIXEL_RECORD_BYTES);
    expect(decodePixels(frame)).toEqual(pixels);
  });

  test("decode a frame that is a view into a larger buffer", () => {
    const frame = encodePixels([{ x: 7, y: 8, c: 9 }]);
    const padded = new Uint8Array(frame.byteLength + 6);
    padded.set(frame, 3);
    expect(decodePixels(padded.subarray(3, 3 + frame.byteLength))).toEqual([{ x: 7, y: 8, c: 9 }]);
  });

  test("encode an empty batch as just the frame type", () => {
    expect([...encodePixels([])]).toEqual([FRAME_PIXELS]);
  });
});
