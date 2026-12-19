import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { decodeHistory, type PixelInfo } from "@grid/shared";
import { randomUserId, startTestServer, TestClient, type TestServer } from "./helpers";

const WIDTH = 1000;
const COOLDOWN_MS = 1000;
const IP_MAX = 3;

let server: TestServer;
const clients: TestClient[] = [];

async function connect(options?: Parameters<typeof TestClient.connect>[1]) {
  const client = await TestClient.connect(server, options);
  clients.push(client);
  return client;
}

function randomCoord() {
  return 1 + Math.floor(Math.random() * (WIDTH - 2));
}

beforeAll(async () => {
  server = await startTestServer({
    COOLDOWN_SECONDS: String(COOLDOWN_MS / 1000),
    IP_MAX_PER_COOLDOWN: String(IP_MAX),
  });
});

afterAll(async () => {
  for (const client of clients) client.close();
  await server?.stop();
});

describe("connecting", () => {
  test("sends the config, the board, the online count and the remaining cooldown", async () => {
    const client = await connect();
    const hello = await client.next("hello");
    expect(hello.width).toBe(WIDTH);
    expect(hello.height).toBe(1000);
    expect(hello.palette).toHaveLength(32);
    expect(hello.cooldownSeconds).toBe(COOLDOWN_MS / 1000);
    expect(await client.nextSnapshot()).toHaveLength(WIDTH * 1000);
    expect((await client.next("online")).count).toBeGreaterThanOrEqual(1);
    expect((await client.next("cooldown")).remainingMs).toBe(0);
  });

  test("refuses sockets opened from another site", async () => {
    await expect(connect({ origin: "http://evil.example" })).rejects.toThrow();
  });
});

describe("placing", () => {
  test("broadcasts a pixel to everyone and starts the cooldown", async () => {
    const [a, b] = await Promise.all([connect(), connect()]);
    const x = randomCoord();
    const y = randomCoord();
    expect(await a.place(x, y, 6)).toEqual({ t: "placed", cooldownMs: COOLDOWN_MS });
    await b.waitForPixel(x, y, 6);
  });

  test("rejects a second pixel during the cooldown, even after reconnecting", async () => {
    const userId = randomUserId();
    const first = await connect({ userId });
    expect((await first.place(randomCoord(), randomCoord(), 7)).t).toBe("placed");

    const retry = await first.place(randomCoord(), randomCoord(), 7);
    expect(retry.t).toBe("rejected");
    if (retry.t !== "rejected") return;
    expect(retry.reason).toBe("cooldown");
    expect(retry.retryMs).toBeGreaterThan(0);
    expect(retry.retryMs).toBeLessThanOrEqual(COOLDOWN_MS);

    const again = await connect({ userId });
    expect((await again.next("cooldown")).remainingMs).toBeGreaterThan(0);
  });

  test("allows the next pixel once the cooldown ends", async () => {
    const client = await connect();
    expect((await client.place(randomCoord(), randomCoord(), 3)).t).toBe("placed");
    await Bun.sleep(COOLDOWN_MS + 50);
    expect((await client.place(randomCoord(), randomCoord(), 4)).t).toBe("placed");
  });

  test("includes earlier pixels in a new client's snapshot", async () => {
    const x = randomCoord();
    const y = randomCoord();
    const painter = await connect();
    await painter.place(x, y, 12);
    await Bun.sleep(200);

    const newcomer = await connect();
    const snapshot = await newcomer.nextSnapshot();
    expect(snapshot[y * WIDTH + x]).toBe(12);
  });

  test("rejects pixels outside the board or the palette, and malformed messages", async () => {
    const client = await connect();
    const bad = [
      { t: "place", x: WIDTH, y: 0, c: 1 },
      { t: "place", x: 0, y: -1, c: 1 },
      { t: "place", x: 1.5, y: 0, c: 1 },
      { t: "place", x: 0, y: 0, c: 32 },
      { t: "paint", x: 0, y: 0, c: 1 },
    ];
    for (const message of bad) {
      await client.sendRaw(JSON.stringify(message));
      expect(await client.next("rejected")).toEqual({ t: "rejected", reason: "invalid", retryMs: 0 });
    }
    await client.sendRaw("not json");
    expect((await client.next("rejected")).reason).toBe("invalid");
  });

  test("throttles messages sent too quickly", async () => {
    const client = await connect();
    const message = JSON.stringify({ t: "place", x: randomCoord(), y: randomCoord(), c: 1 });
    await client.sendRaw(message);
    client.sendNow(message);
    expect((await client.next("rejected")).reason).toBe("too_fast");
    expect((await client.next("placed")).cooldownMs).toBe(COOLDOWN_MS);
  });
});

describe("per-IP limit", () => {
  test("caps placements from one IP even with fresh identities", async () => {
    const ip = "10.250.250.250";
    const results: string[] = [];
    for (let i = 0; i <= IP_MAX; i++) {
      const client = await connect({ ip, userId: randomUserId() });
      const reply = await client.place(randomCoord(), randomCoord(), 2);
      results.push(reply.t === "placed" ? "placed" : reply.reason);
    }
    expect(results).toEqual([...Array(IP_MAX).fill("placed"), "ip_limit"]);
  });
});

describe("pixel history", () => {
  async function info(x: number, y: number): Promise<PixelInfo> {
    const res = await fetch(`${server.url}/api/pixel?x=${x}&y=${y}`);
    expect(res.status).toBe(200);
    return (await res.json()) as PixelInfo;
  }

  test("reports when a pixel was last placed and how many times", async () => {
    const x = randomCoord();
    const y = randomCoord();
    expect(await info(x, y)).toEqual({ placedAt: null, changes: 0 });

    const [a, b] = await Promise.all([connect(), connect()]);
    expect((await a.place(x, y, 9)).t).toBe("placed");
    expect((await b.place(x, y, 10)).t).toBe("placed");

    const after = await info(x, y);
    expect(after.changes).toBe(2);
    expect(Math.abs(after.placedAt! - Date.now())).toBeLessThan(5000);
  });

  test("rejects pixel queries that are not a pixel on the board", async () => {
    for (const query of [`x=${WIDTH}&y=0`, "x=-1&y=0", "x=1.5&y=2", "x=a&y=1", "y=1", ""]) {
      expect((await fetch(`${server.url}/api/pixel?${query}`)).status).toBe(400);
    }
  });

  test("serves every placement in order for timelapses", async () => {
    const first = { x: randomCoord(), y: randomCoord(), c: 13 };
    const second = { x: randomCoord(), y: randomCoord(), c: 14 };
    const [a, b] = await Promise.all([connect(), connect()]);
    expect((await a.place(first.x, first.y, first.c)).t).toBe("placed");
    expect((await b.place(second.x, second.y, second.c)).t).toBe("placed");

    const res = await fetch(`${server.url}/api/history`);
    expect(res.status).toBe(200);
    const history = decodeHistory(Bun.gunzipSync(new Uint8Array(await res.arrayBuffer())));
    const indexOf = (p: typeof first) =>
      Array.from({ length: history.count }, (_, i) => i).find(
        (i) => history.xs[i] === p.x && history.ys[i] === p.y && history.cs[i] === p.c,
      ) ?? -1;
    expect(indexOf(first)).toBeGreaterThanOrEqual(0);
    expect(indexOf(second)).toBeGreaterThan(indexOf(first));
    const nowSeconds = Date.now() / 1000;
    expect(Math.abs(history.ts[indexOf(second)]! - nowSeconds)).toBeLessThan(5);
  });
});

describe("http", () => {
  test("answers health checks", async () => {
    const res = await fetch(`${server.url}/healthz`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");
  });

  test("does not serve files outside the web build", async () => {
    for (const path of ["/%2e%2e/package.json", "/..%2f..%2fpackage.json"]) {
      expect((await fetch(`${server.url}${path}`)).status).toBe(404);
    }
  });
});
