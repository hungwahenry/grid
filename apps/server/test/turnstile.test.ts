import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  randomUserId, startFakeSiteverify, startTestServer, TestClient,
  type FakeSiteverify, type TestServer,
} from "./helpers";

const SITE_KEY = "test-site-key";
const SECRET_KEY = "test-secret-key";
const GOOD_TOKEN = "good-token";

let siteverify: FakeSiteverify;
let server: TestServer;
const clients: TestClient[] = [];

async function connect(userId = randomUserId()) {
  const client = await TestClient.connect(server, { userId });
  clients.push(client);
  return client;
}

function randomCoord() {
  return 1 + Math.floor(Math.random() * 998);
}

beforeAll(async () => {
  siteverify = startFakeSiteverify(SECRET_KEY, GOOD_TOKEN);
  server = await startTestServer({
    COOLDOWN_SECONDS: "1",
    TURNSTILE_SITE_KEY: SITE_KEY,
    TURNSTILE_SECRET_KEY: SECRET_KEY,
    TURNSTILE_VERIFY_URL: siteverify.url,
  });
});

afterAll(async () => {
  for (const client of clients) client.close();
  await server?.stop();
  siteverify?.stop();
});

describe("turnstile", () => {
  test("sends the site key but never the secret, and new users start unverified", async () => {
    const client = await connect();
    const hello = await client.next("hello");
    expect(hello.turnstileSiteKey).toBe(SITE_KEY);
    expect(JSON.stringify(hello)).not.toContain(SECRET_KEY);
    expect(await client.next("human")).toEqual({ t: "human", verified: false });
  });

  test("rejects pixels from unverified users", async () => {
    const client = await connect();
    expect(await client.place(randomCoord(), randomCoord(), 5)).toEqual({
      t: "rejected",
      reason: "unverified",
      retryMs: 0,
    });
  });

  test("refuses a bad token", async () => {
    const client = await connect();
    expect(await client.verify("forged-token")).toBe(false);
    expect((await client.place(randomCoord(), randomCoord(), 5)).t).toBe("rejected");
  });

  test("a good token unlocks placing, and the pass survives reconnecting", async () => {
    const userId = randomUserId();
    const client = await connect(userId);
    expect(await client.verify(GOOD_TOKEN)).toBe(true);
    expect((await client.place(randomCoord(), randomCoord(), 5)).t).toBe("placed");

    const again = await connect(userId);
    expect(await again.next("human")).toEqual({ t: "human", verified: true });
  });

  test("does not call Cloudflare again for a user who already has a pass", async () => {
    const client = await connect();
    expect(await client.verify(GOOD_TOKEN)).toBe(true);
    const callsAfterFirst = siteverify.calls;
    expect(await client.verify("anything")).toBe(true);
    expect(siteverify.calls).toBe(callsAfterFirst);
  });

  test("rejects verify messages without a usable token", async () => {
    const client = await connect();
    for (const token of ["", "x".repeat(2049), 42]) {
      await client.sendRaw(JSON.stringify({ t: "verify", token }));
      expect((await client.next("rejected")).reason).toBe("invalid");
    }
  });
});
