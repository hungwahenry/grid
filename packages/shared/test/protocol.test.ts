import { describe, expect, test } from "bun:test";
import {
  decodeHistory, decodePixels, encodeHistory, encodePixels,
  FRAME_PIXELS, HISTORY_RECORD_BYTES, PIXEL_RECORD_BYTES,
} from "../src";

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

describe("history records", () => {
  test("round-trip into columns, including the largest values", () => {
    const entries = [
      { x: 1, y: 2, c: 3, t: 1_700_000_000 },
      { x: 65535, y: 65535, c: 255, t: 4_294_967_295 },
    ];
    const bytes = encodeHistory(entries);
    expect(bytes.byteLength).toBe(entries.length * HISTORY_RECORD_BYTES);
    const columns = decodeHistory(bytes);
    expect(columns.count).toBe(2);
    expect([...columns.xs]).toEqual([1, 65535]);
    expect([...columns.ys]).toEqual([2, 65535]);
    expect([...columns.cs]).toEqual([3, 255]);
    expect([...columns.ts]).toEqual([1_700_000_000, 4_294_967_295]);
  });

  test("ignore a trailing partial record", () => {
    const bytes = encodeHistory([{ x: 1, y: 2, c: 3, t: 4 }]);
    const padded = new Uint8Array(bytes.byteLength + 4);
    padded.set(bytes);
    expect(decodeHistory(padded).count).toBe(1);
  });
});
