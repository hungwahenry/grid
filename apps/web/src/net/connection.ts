import {
  decodePixels, FRAME_PIXELS, FRAME_SNAPSHOT,
  type ClientMessage, type Pixel, type ServerMessage,
} from "@grid/shared";

export interface ConnectionHandlers {
  onOpen(): void;
  onClose(): void;
  onMessage(msg: ServerMessage): void;
  onSnapshot(indices: Uint8Array): void;
  onPixels(pixels: Pixel[]): void;
}

const MAX_RETRY_DELAY_MS = 15_000;

export class Connection {
  private ws: WebSocket | null = null;
  private queue: Promise<void> = Promise.resolve();
  private failures = 0;

  constructor(private readonly handlers: ConnectionHandlers) {}

  connect() {
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${scheme}://${location.host}/ws`);
    ws.binaryType = "arraybuffer";
    this.ws = ws;

    ws.onopen = () => {
      this.failures = 0;
      this.handlers.onOpen();
    };
    ws.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
      const data = event.data;
      this.queue = this.queue.then(() => this.handle(data)).catch((err) => console.error("bad frame:", err));
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.handlers.onClose();
      const delay = Math.min(1000 * 2 ** this.failures, MAX_RETRY_DELAY_MS) * (0.5 + Math.random() / 2);
      this.failures++;
      setTimeout(() => this.connect(), delay);
    };
  }

  send(msg: ClientMessage): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  private async handle(data: string | ArrayBuffer) {
    if (typeof data === "string") {
      this.handlers.onMessage(JSON.parse(data) as ServerMessage);
      return;
    }
    const frame = new Uint8Array(data);
    if (frame[0] === FRAME_SNAPSHOT) this.handlers.onSnapshot(await gunzip(frame.subarray(1)));
    else if (frame[0] === FRAME_PIXELS) this.handlers.onPixels(decodePixels(frame));
  }
}

async function gunzip(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
