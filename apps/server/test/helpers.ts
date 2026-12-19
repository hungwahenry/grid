import path from "node:path";
import Redis from "ioredis";
import {
  decodePixels, FRAME_PIXELS, FRAME_SNAPSHOT,
  type Pixel, type ServerMessage,
} from "@grid/shared";

export const TEST_IP_HEADER = "x-test-ip";
const SERVER_DIR = path.resolve(import.meta.dir, "..");
const MESSAGE_GAP_MS = 260;
const WAIT_TIMEOUT_MS = 2000;

export interface TestServer {
  url: string;
  wsUrl: string;
  origin: string;
  stop(): Promise<void>;
}

export async function startTestServer(env: Record<string, string>): Promise<TestServer> {
  const redisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";
  const redis = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 0, retryStrategy: () => null });
  try {
    await redis.connect();
  } catch {
    throw new Error(`the server tests need a running Redis at ${redisUrl}`);
  }

  const prefix = `gridtest-${crypto.randomUUID().slice(0, 8)}`;
  const port = freePort();
  const proc = Bun.spawn([process.execPath, "src/index.ts"], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      PORT: String(port),
      REDIS_URL: redisUrl,
      REDIS_PREFIX: prefix,
      IP_HEADER: TEST_IP_HEADER,
      CANVAS_WIDTH: "1000",
      CANVAS_HEIGHT: "1000",
      ALLOWED_ORIGINS: "",
      TURNSTILE_SITE_KEY: "",
      TURNSTILE_SECRET_KEY: "",
      ...env,
    },
    stdout: "ignore",
    stderr: "pipe",
  });

  const url = `http://localhost:${port}`;
  const deadline = Date.now() + 5000;
  while (true) {
    if (proc.exitCode !== null) {
      throw new Error(`test server exited early:\n${await new Response(proc.stderr).text()}`);
    }
    if (Date.now() > deadline) {
      proc.kill();
      throw new Error("test server did not start within 5s");
    }
    try {
      if ((await fetch(`${url}/healthz`)).ok) break;
    } catch {}
    await Bun.sleep(50);
  }

  return {
    url,
    wsUrl: `ws://localhost:${port}/ws`,
    origin: url,
    async stop() {
      proc.kill();
      await proc.exited;
      await deleteKeys(redis, `${prefix}:*`);
      await redis.quit();
    },
  };
}

export interface FakeSiteverify {
  url: string;
  calls: number;
  stop(): void;
}

export function startFakeSiteverify(secret: string, validToken: string): FakeSiteverify {
  const fake: FakeSiteverify = { url: "", calls: 0, stop: () => server.stop(true) };
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      fake.calls++;
      const body = (await req.json()) as { secret?: string; response?: string };
      const success = body.secret === secret && body.response === validToken;
      return Response.json({ success, "error-codes": success ? [] : ["invalid-input-response"] });
    },
  });
  fake.url = `http://localhost:${server.port}/siteverify`;
  return fake;
}

function freePort(): number {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const port = probe.port!;
  probe.stop(true);
  return port;
}

async function deleteKeys(redis: Redis, pattern: string) {
  let cursor = "0";
  do {
    const [next, found] = await redis.scan(cursor, "MATCH", pattern, "COUNT", 500);
    if (found.length > 0) await redis.del(...found);
    cursor = next;
  } while (cursor !== "0");
}

export function randomUserId(): string {
  return `test-${crypto.randomUUID()}`;
}

function randomIp(): string {
  const octet = () => Math.floor(Math.random() * 256);
  return `10.${octet()}.${octet()}.${octet()}`;
}

type Message<T extends ServerMessage["t"]> = Extract<ServerMessage, { t: T }>;

export interface ClientOptions {
  userId?: string;
  ip?: string;
  origin?: string;
}

export class TestClient {
  readonly messages: ServerMessage[] = [];
  readonly pixels: Pixel[] = [];
  snapshot: Uint8Array | null = null;
  private readonly ws: WebSocket;
  private lastSentAt = 0;

  private constructor(server: TestServer, options: ClientOptions) {
    const headers: Record<string, string> = {
      Origin: options.origin ?? server.origin,
      [TEST_IP_HEADER]: options.ip ?? randomIp(),
    };
    if (options.userId) headers.Cookie = `grid_uid=${options.userId}`;
    this.ws = new WebSocket(server.wsUrl, { headers });
    this.ws.binaryType = "arraybuffer";
    this.ws.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
      if (typeof event.data === "string") {
        this.messages.push(JSON.parse(event.data) as ServerMessage);
        return;
      }
      const frame = new Uint8Array(event.data);
      if (frame[0] === FRAME_SNAPSHOT) this.snapshot = Bun.gunzipSync(frame.subarray(1));
      else if (frame[0] === FRAME_PIXELS) this.pixels.push(...decodePixels(frame));
    };
  }

  static connect(server: TestServer, options: ClientOptions = {}): Promise<TestClient> {
    const client = new TestClient(server, options);
    return new Promise((resolve, reject) => {
      client.ws.onopen = () => resolve(client);
      client.ws.onerror = () => reject(new Error("socket failed to open"));
    });
  }

  async sendRaw(data: string) {
    const wait = this.lastSentAt + MESSAGE_GAP_MS - Date.now();
    if (wait > 0) await Bun.sleep(wait);
    this.sendNow(data);
  }

  sendNow(data: string) {
    this.lastSentAt = Date.now();
    this.ws.send(data);
  }

  async place(x: number, y: number, c: number): Promise<Message<"placed" | "rejected">> {
    await this.sendRaw(JSON.stringify({ t: "place", x, y, c }));
    return this.next("placed", "rejected");
  }

  async verify(token: string): Promise<boolean> {
    await this.sendRaw(JSON.stringify({ t: "verify", token }));
    return (await this.next("verify_result")).ok;
  }

  async next<T extends ServerMessage["t"]>(...types: T[]): Promise<Message<T>> {
    return waitFor(`a ${types.join("/")} message`, () => {
      const i = this.messages.findIndex((m) => (types as string[]).includes(m.t));
      return i === -1 ? undefined : (this.messages.splice(i, 1)[0] as Message<T>);
    });
  }

  async nextSnapshot(): Promise<Uint8Array> {
    return waitFor("the board snapshot", () => this.snapshot ?? undefined);
  }

  async waitForPixel(x: number, y: number, c: number): Promise<void> {
    await waitFor(`pixel ${x},${y} = ${c}`, () =>
      this.pixels.some((p) => p.x === x && p.y === y && p.c === c) || undefined,
    );
  }

  close() {
    this.ws.close();
  }
}

async function waitFor<T>(what: string, poll: () => T | undefined): Promise<T> {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const value = poll();
    if (value !== undefined) return value;
    await Bun.sleep(10);
  }
  throw new Error(`timed out waiting for ${what}`);
}
