import type { Pixel } from "@grid/shared";
import { config } from "../config/env";
import { PALETTE } from "../config/palette";

function isIndex(v: unknown, size: number): v is number {
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) < size;
}

export function toPixel(x: unknown, y: unknown, c: unknown): Pixel | null {
  if (isIndex(x, config.width) && isIndex(y, config.height) && isIndex(c, PALETTE.length)) {
    return { x, y, c };
  }
  return null;
}
