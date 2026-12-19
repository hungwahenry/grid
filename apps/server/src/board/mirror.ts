import { encodePixels, FRAME_SNAPSHOT, type Pixel } from "@grid/shared";
import { config } from "../config/env";
import { keys, subscriber } from "../redis/client";
import { readBoardInto } from "../redis/store";
import { toPixel } from "./pixel";

export class BoardMirror {
  private readonly board = new Uint8Array(config.width * config.height);
  private pending: Pixel[] = [];
  private version = 0;
  private snapshot: { version: number; frame: Uint8Array } | null = null;

  async start() {
    subscriber.on("message", (_channel, message: string) => this.receive(message));
    // Subscribe before reading so a placement made during the read is replayed, not lost.
    await subscriber.subscribe(keys.channel);
    await readBoardInto(this.board);
  }

  flush(): Uint8Array | null {
    if (this.pending.length === 0) return null;
    const batch = this.pending;
    this.pending = [];
    for (const { x, y, c } of batch) this.board[y * config.width + x] = c;
    this.version++;
    return encodePixels(batch);
  }

  snapshotFrame(): Uint8Array {
    if (this.snapshot?.version !== this.version) {
      const gz = Bun.gzipSync(this.board);
      const frame = new Uint8Array(1 + gz.length);
      frame[0] = FRAME_SNAPSHOT;
      frame.set(gz, 1);
      this.snapshot = { version: this.version, frame };
    }
    return this.snapshot.frame;
  }

  private receive(message: string) {
    const [x, y, c] = message.split(",").map(Number);
    const pixel = toPixel(x, y, c);
    if (pixel) this.pending.push(pixel);
  }
}
