import type { Board } from "./board";

export interface Point {
  x: number;
  y: number;
}

export interface Camera {
  x: number;
  y: number;
  scale: number;
}

export interface ViewEvents {
  onSelect(p: Point | null): void;
  onHover(p: Point | null): void;
  onCameraChange(camera: Camera): void;
}

const MAX_SCALE = 64;
const EDIT_MIN_SCALE = 4;
const EDIT_SCALE = 16;
const ZOOM_ANIMATION_MS = 220;
const DRAG_THRESHOLD_PX = 5;
const GRID_LINES_MIN_SCALE = 12;
const MIN_RETICLE_SIZE_PX = 12;
const WHEEL_ZOOM_SPEED = 0.0015;
const PINCH_ZOOM_SPEED = 0.01;
const WHEEL_LINE_HEIGHT_PX = 33;
const BACKGROUND = "#26262b";

export class View {
  private readonly ctx: CanvasRenderingContext2D;
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private cssW = 0;
  private cssH = 0;
  private minScale = 0.1;
  private frame = 0;
  private zoomAnimation = 0;
  private lastCamera = "";
  private selectable = true;

  private selected: Point | null = null;
  private preview: string | null = null;

  private readonly pointers = new Map<number, Point>();
  private press: { start: Point; moved: boolean } | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private board: Board,
    private readonly events: ViewEvents,
    private readonly initialCamera: Camera | null = null,
  ) {
    this.ctx = canvas.getContext("2d")!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("pointerleave", () => this.events.onHover(null));
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
  }

  invalidate() {
    if (!this.frame) this.frame = requestAnimationFrame(() => this.render());
  }

  select(p: Point | null) {
    this.selected = p;
    this.events.onSelect(p);
    this.invalidate();
  }

  getSelected(): Point | null {
    return this.selected;
  }

  moveSelection(dx: number, dy: number) {
    const s = this.selected;
    if (!s) return;
    const x = clamp(s.x + dx, 0, this.board.width - 1);
    const y = clamp(s.y + dy, 0, this.board.height - 1);
    const sx = this.ox + (x + 0.5) * this.scale;
    const sy = this.oy + (y + 0.5) * this.scale;
    if (sx < 0 || sy < 0 || sx > this.cssW || sy > this.cssH) this.centerOn(x + 0.5, y + 0.5);
    this.zoomInToEdit(this.ox + (x + 0.5) * this.scale, this.oy + (y + 0.5) * this.scale);
    this.select({ x, y });
  }

  setPreview(color: string | null) {
    this.preview = color;
    this.invalidate();
  }

  zoomBy(factor: number) {
    this.zoomAt(this.cssW / 2, this.cssH / 2, factor);
  }

  getCamera(): Camera {
    const center = this.screenToBoard(this.cssW / 2, this.cssH / 2);
    return { x: center.x, y: center.y, scale: this.scale };
  }

  setCamera(camera: Camera) {
    this.stopZoomAnimation();
    this.scale = clamp(camera.scale, this.minScale, MAX_SCALE);
    this.centerOn(camera.x, camera.y);
  }

  setBoard(board: Board) {
    this.board = board;
    this.invalidate();
  }

  setSelectable(selectable: boolean) {
    this.selectable = selectable;
    if (!selectable) this.select(null);
  }

  private resize() {
    const first = this.cssW === 0;
    const center = first ? null : this.screenToBoard(this.cssW / 2, this.cssH / 2);
    this.cssW = this.canvas.clientWidth;
    this.cssH = this.canvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.cssW * dpr);
    this.canvas.height = Math.round(this.cssH * dpr);

    const fit = Math.min(this.cssW / this.board.width, this.cssH / this.board.height);
    this.minScale = Math.min(fit * 0.5, 1);
    if (center) {
      this.centerOn(center.x, center.y);
    } else if (this.initialCamera) {
      this.setCamera(this.initialCamera);
    } else {
      this.scale = clamp(fit * 0.9, this.minScale, MAX_SCALE);
      this.centerOn(this.board.width / 2, this.board.height / 2);
    }
    this.render();
  }

  private centerOn(bx: number, by: number) {
    this.ox = this.cssW / 2 - bx * this.scale;
    this.oy = this.cssH / 2 - by * this.scale;
    this.clampOffset();
    this.invalidate();
  }

  private zoomAt(sx: number, sy: number, factor: number) {
    const next = clamp(this.scale * factor, this.minScale, MAX_SCALE);
    const bx = (sx - this.ox) / this.scale;
    const by = (sy - this.oy) / this.scale;
    this.scale = next;
    this.ox = sx - bx * next;
    this.oy = sy - by * next;
    this.clampOffset();
    this.invalidate();
  }

  private zoomInToEdit(sx: number, sy: number) {
    if (this.scale < EDIT_MIN_SCALE) this.animateZoomAt(sx, sy, EDIT_SCALE);
  }

  private animateZoomAt(sx: number, sy: number, target: number) {
    this.stopZoomAnimation();
    const from = this.scale;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min((now - start) / ZOOM_ANIMATION_MS, 1);
      const eased = 1 - (1 - t) ** 3;
      this.zoomAt(sx, sy, (from * (target / from) ** eased) / this.scale);
      this.zoomAnimation = t < 1 ? requestAnimationFrame(step) : 0;
    };
    this.zoomAnimation = requestAnimationFrame(step);
  }

  private stopZoomAnimation() {
    cancelAnimationFrame(this.zoomAnimation);
    this.zoomAnimation = 0;
  }

  private clampOffset() {
    this.ox = clamp(this.ox, this.cssW / 2 - this.board.width * this.scale, this.cssW / 2);
    this.oy = clamp(this.oy, this.cssH / 2 - this.board.height * this.scale, this.cssH / 2);
  }

  private screenToBoard(sx: number, sy: number): Point {
    return { x: (sx - this.ox) / this.scale, y: (sy - this.oy) / this.scale };
  }

  private screenToPixel(sx: number, sy: number): Point | null {
    const p = this.screenToBoard(sx, sy);
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= this.board.width || y >= this.board.height) return null;
    return { x, y };
  }

  private render() {
    this.frame = 0;
    this.board.flush();
    const { ctx, scale, ox, oy, board } = this;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    this.emitCameraChange();

    const x0 = Math.max(0, Math.floor(-ox / scale));
    const y0 = Math.max(0, Math.floor(-oy / scale));
    const x1 = Math.min(board.width, Math.ceil((this.cssW - ox) / scale));
    const y1 = Math.min(board.height, Math.ceil((this.cssH - oy) / scale));
    if (x1 <= x0 || y1 <= y0) return;

    const shrinking = scale * dpr < 1;
    ctx.imageSmoothingEnabled = shrinking;
    if (shrinking) ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      board.canvas,
      x0, y0, x1 - x0, y1 - y0,
      ox + x0 * scale, oy + y0 * scale, (x1 - x0) * scale, (y1 - y0) * scale,
    );

    if (scale >= GRID_LINES_MIN_SCALE) this.drawGrid(x0, y0, x1, y1);
    this.drawReticle();
  }

  private emitCameraChange() {
    const key = `${this.scale}|${this.ox}|${this.oy}|${this.cssW}|${this.cssH}`;
    if (key === this.lastCamera) return;
    this.lastCamera = key;
    this.events.onCameraChange(this.getCamera());
  }

  private drawGrid(x0: number, y0: number, x1: number, y1: number) {
    const { ctx, scale, ox, oy } = this;
    ctx.beginPath();
    for (let x = x0; x <= x1; x++) {
      const sx = Math.round(ox + x * scale) + 0.5;
      ctx.moveTo(sx, oy + y0 * scale);
      ctx.lineTo(sx, oy + y1 * scale);
    }
    for (let y = y0; y <= y1; y++) {
      const sy = Math.round(oy + y * scale) + 0.5;
      ctx.moveTo(ox + x0 * scale, sy);
      ctx.lineTo(ox + x1 * scale, sy);
    }
    ctx.strokeStyle = "rgba(0, 0, 0, 0.08)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private drawReticle() {
    const s = this.selected;
    if (!s) return;
    const { ctx, scale } = this;
    const px = this.ox + s.x * scale;
    const py = this.oy + s.y * scale;
    if (this.preview) {
      ctx.fillStyle = this.preview;
      ctx.fillRect(px, py, scale, scale);
    }
    const size = Math.max(scale, MIN_RETICLE_SIZE_PX);
    const rx = px + scale / 2 - size / 2 - 1.5;
    const ry = py + scale / 2 - size / 2 - 1.5;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#000";
    ctx.strokeRect(rx, ry, size + 3, size + 3);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#fff";
    ctx.strokeRect(rx, ry, size + 3, size + 3);
  }

  private local(e: PointerEvent | WheelEvent): Point {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.stopZoomAnimation();
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 1) this.press = { start: p, moved: false };
    else if (this.press) this.press.moved = true;
  };

  private onPointerMove = (e: PointerEvent) => {
    const p = this.local(e);
    const prev = this.pointers.get(e.pointerId);
    if (!prev) {
      this.events.onHover(this.screenToPixel(p.x, p.y));
      return;
    }

    if (this.pointers.size === 1) {
      this.ox += p.x - prev.x;
      this.oy += p.y - prev.y;
      if (this.press && Math.hypot(p.x - this.press.start.x, p.y - this.press.start.y) > DRAG_THRESHOLD_PX) {
        this.press.moved = true;
      }
      this.pointers.set(e.pointerId, p);
      this.clampOffset();
      this.invalidate();
      return;
    }

    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()] as [Point, Point];
      const before = { mid: midpoint(a, b), dist: Math.hypot(a.x - b.x, a.y - b.y) };
      this.pointers.set(e.pointerId, p);
      const [c, d] = [...this.pointers.values()] as [Point, Point];
      const mid = midpoint(c, d);
      this.ox += mid.x - before.mid.x;
      this.oy += mid.y - before.mid.y;
      if (before.dist > 0) this.zoomAt(mid.x, mid.y, Math.hypot(c.x - d.x, c.y - d.y) / before.dist);
      else this.invalidate();
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return;
    const wasTap = e.type === "pointerup" && this.pointers.size === 1 && this.press?.moved === false;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 0) {
      this.press = null;
      if (wasTap && this.selectable) {
        const p = this.local(e);
        const pixel = this.screenToPixel(p.x, p.y);
        if (pixel) this.zoomInToEdit(p.x, p.y);
        this.select(pixel);
      }
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.stopZoomAnimation();
    const delta = e.deltaY * (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? WHEEL_LINE_HEIGHT_PX : 1);
    const speed = e.ctrlKey ? PINCH_ZOOM_SPEED : WHEEL_ZOOM_SPEED;
    const p = this.local(e);
    this.zoomAt(p.x, p.y, Math.exp(-delta * speed));
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
