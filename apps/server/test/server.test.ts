import { afterAll, beforeAll, describe, expect, test } from "bun:test";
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
