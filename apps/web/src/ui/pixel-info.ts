import type { PixelInfo } from "@grid/shared";
import type { Point } from "../canvas/view";
import { fetchPixelInfo } from "../net/api";
import { describePixel } from "./format";
import * as hud from "./hud";

const REFRESH_MS = 10_000;

export class PixelInfoPanel {
  private target: Point | null = null;
  private info: PixelInfo | null = null;
  private request: AbortController | null = null;

  constructor(private readonly isPainted: (p: Point) => boolean) {
    setInterval(() => this.render(), REFRESH_MS);
  }

  show(target: Point | null) {
    this.request?.abort();
    this.request = null;
    this.target = target;
    this.info = null;
    this.render();
    if (!target) return;

    const request = new AbortController();
    this.request = request;
    fetchPixelInfo(target.x, target.y, request.signal).then(
      (info) => {
        if (this.request !== request) return;
        this.info = info;
        this.render();
      },
      () => {},
    );
  }

  notePainted(x: number, y: number) {
    const target = this.target;
    if (!target || target.x !== x || target.y !== y || !this.info) return;
    this.info = { placedAt: Date.now(), changes: this.info.changes + 1 };
    this.render();
  }

  private render() {
    const target = this.target;
    hud.setPixelInfo(target ? describePixel(target.x, target.y, this.info, this.isPainted(target)) : null);
  }
}
