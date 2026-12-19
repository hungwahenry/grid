export class Board {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly rgba: Uint32Array;
  private readonly indices: Uint8Array;
  private readonly colors: Uint32Array;
  private dirty: { x0: number; y0: number; x1: number; y1: number } | null = null;

  constructor(
    readonly width: number,
    readonly height: number,
    readonly palette: string[],
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext("2d")!;
    this.image = this.ctx.createImageData(width, height);
    this.rgba = new Uint32Array(this.image.data.buffer);
    this.indices = new Uint8Array(width * height);
    this.colors = Uint32Array.from(palette, packRgbaLittleEndian);
    this.load(this.indices);
  }

  load(indices: Uint8Array) {
    if (indices.length !== this.indices.length) {
      throw new Error(`snapshot has ${indices.length} pixels, expected ${this.indices.length}`);
    }
    this.indices.set(indices);
    for (let i = 0; i < indices.length; i++) this.rgba[i] = this.colorOf(indices[i]!);
    this.dirty = { x0: 0, y0: 0, x1: this.width - 1, y1: this.height - 1 };
  }

  get(x: number, y: number): number {
    return this.indices[y * this.width + x]!;
  }

  set(x: number, y: number, c: number) {
    if (!(x >= 0 && x < this.width && y >= 0 && y < this.height)) return;
    const i = y * this.width + x;
    this.indices[i] = c;
    this.rgba[i] = this.colorOf(c);
    const d = this.dirty;
    if (d) {
      d.x0 = Math.min(d.x0, x);
      d.y0 = Math.min(d.y0, y);
      d.x1 = Math.max(d.x1, x);
      d.y1 = Math.max(d.y1, y);
    } else {
      this.dirty = { x0: x, y0: y, x1: x, y1: y };
    }
  }

  flush(): boolean {
    const d = this.dirty;
    if (!d) return false;
    this.ctx.putImageData(this.image, 0, 0, d.x0, d.y0, d.x1 - d.x0 + 1, d.y1 - d.y0 + 1);
    this.dirty = null;
    return true;
  }

  private colorOf(c: number): number {
    return this.colors[c] ?? this.colors[0]!;
  }
}

function packRgbaLittleEndian(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  return ((0xff << 24) | (b << 16) | (g << 8) | r) >>> 0;
}
